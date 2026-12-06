import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getRedirectResult,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  extractReadableFirestoreError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  ACADEMIC_YEARS,
  ROOT_ADMIN_EMAIL,
  VALIDATION_RULES,
  type AcademicYear,
  type AccountVerificationStatus,
  type EnrollmentStatus,
  type StudentAccount,
} from '../types/verification';

export interface AuthResult {
  user: User;
  isAdmin: boolean;
  isStudentRegistered: boolean;
  studentAccount: StudentAccount | null;
}

interface ServerVerifyResponse {
  authenticated: boolean;
  uid: string;
  email: string;
  emailVerified: boolean;
  isGoogleSignIn?: boolean;
  isAdmin: boolean;
  adminRole: 'super_admin' | 'registrar' | null;
  isStudentRegistered: boolean;
  rollNumber?: string;
  fullName?: string;
  department?: string;
  academicYear?: string;
  enrollmentStatus?: EnrollmentStatus;
  verificationStatus?: AccountVerificationStatus;
  allowedCollegeDomain: string;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  checkingAdmin: boolean;
  studentAccount: StudentAccount | null;
  checkingStudent: boolean;
  dbConnected: boolean;
  allowedCollegeDomain: string;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<AuthResult>;
  signInWithGoogleRedirect: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signInWithStudentId: (rollNumber: string, password: string) => Promise<AuthResult>;
  signUpStudentWithEmail: (
    rollNumber: string,
    fullName: string,
    department: string,
    academicYear: AcademicYear,
    email: string,
    password: string,
  ) => Promise<User>;
  registerCurrentGoogleStudent: (
    rollNumber: string,
    fullName: string,
    department: string,
    academicYear: AcademicYear,
  ) => Promise<StudentAccount>;
  linkStudentPassword: (newPassword: string) => Promise<void>;
  bindStudentRollNumber: (rollNumber: string) => Promise<StudentAccount>;
  updateStudentCardProfile: (updates: {
    profilePhotoUrl?: string;
    batchPeriod?: string;
    department?: string;
    academicYear?: AcademicYear;
  }) => Promise<StudentAccount>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadCurrentUser: () => Promise<AuthResult | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ENV_ALLOWED_DOMAIN = (import.meta.env.VITE_ALLOWED_COLLEGE_DOMAIN || '')
  .trim()
  .toLowerCase()
  .replace(/^@/, '');

export function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^@/, '');
}

export function normalizeRollNumber(roll: string): string {
  return roll.trim().toUpperCase();
}

export function isValidRollNumberFormat(roll: string): boolean {
  const normalized = normalizeRollNumber(roll);
  return (
    normalized.length >= VALIDATION_RULES.rollNumber.minLength &&
    normalized.length <= VALIDATION_RULES.rollNumber.maxLength &&
    VALIDATION_RULES.rollNumber.pattern.test(normalized)
  );
}

export function isEmailPermittedForDomain(
  email: string | null | undefined,
  _domain: string,
  _userIsAdmin: boolean,
): boolean {
  return Boolean(email && email.includes('@'));
}

export function isGoogleAuthenticatedUser(
  firebaseUser: User | null | undefined,
): boolean {
  return Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'google.com'),
  );
}

export function isPortalSessionVerified(
  firebaseUser: User | null | undefined,
): boolean {
  return Boolean(
    firebaseUser &&
      (firebaseUser.emailVerified || isGoogleAuthenticatedUser(firebaseUser)),
  );
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

export function formatFirebaseAuthError(error: unknown): string {
  const firestoreMsg = extractReadableFirestoreError(error);
  if (firestoreMsg) {
    return firestoreMsg;
  }

  const code = extractFirebaseErrorCode(error);
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message)
        : String(error || 'Authentication failed.');

  const currentHost =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return `Firebase Error (${code}): ${rawMessage} — Ensure this sign-in provider is enabled in Firebase Console -> Authentication -> Sign-in method.`;
    case 'auth/unauthorized-domain':
      return `Firebase Error (${code}): ${rawMessage} — Add "${currentHost}" under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/user-disabled':
      return `Firebase Error (${code}): ${rawMessage} — This account has been disabled by the VVITU Registrar administrator.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return `Firebase Error (${code}): Invalid credentials or password. Please verify your details and try again. (${rawMessage})`;
    case 'auth/invalid-email':
      return `Firebase Error (${code}): ${rawMessage}`;
    case 'auth/email-already-in-use':
      return `Firebase Error (${code}): An account with this email address already exists. Please sign in instead.`;
    case 'auth/provider-already-linked':
      return `Firebase Error (${code}): A password is already linked to this account.`;
    case 'auth/requires-recent-login':
      return `Firebase Error (${code}): For your security, please sign out and sign in again before linking a password.`;
    case 'auth/weak-password':
      return `Firebase Error (${code}): Password must be at least 6 characters long (8+ characters recommended).`;
    case 'auth/too-many-requests':
      return `Firebase Error (${code}): Too many attempts. Please wait a few minutes and try again.`;
    case 'auth/popup-closed-by-user':
      return `Firebase Error (${code}): Google sign-in popup was closed before completing authentication. (${rawMessage})`;
    case 'auth/cancelled-popup-request':
      return `Firebase Error (${code}): Previous sign-in popup request was cancelled. Please click Continue with Google once and complete the popup.`;
    case 'auth/popup-blocked':
      return `Firebase Error (${code}): Browser blocked the Google sign-in popup. Allow popups for "${currentHost}" or use the Google Redirect Sign-In option below.`;
    case 'auth/account-exists-with-different-credential':
      return `Firebase Error (${code}): An account already exists with the same email using another sign-in method. (${rawMessage})`;
    case 'auth/network-request-failed':
      return `Firebase Error (${code}): Network error while contacting Firebase Authentication. (${rawMessage})`;
    default:
      if (code) {
        return `Firebase Error (${code}): ${rawMessage}`;
      }
      return rawMessage || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [studentAccount, setStudentAccount] = useState<StudentAccount | null>(null);
  const [checkingStudent, setCheckingStudent] = useState(false);
  const [dbConnected, setDbConnected] = useState(true);
  const [firestoreDomain, setFirestoreDomain] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const processingAuthRef = useRef(false);
  // Both official college and personal Gmail/email accounts are permitted for students
  const allowedCollegeDomain = '';
  void ENV_ALLOWED_DOMAIN;
  void firestoreDomain;

  const clearAuthError = () => setAuthError(null);

  async function fetchLatestAllowedDomain(): Promise<string> {
    return '';
  }

  async function verifySessionWithServer(
    firebaseUser: User,
  ): Promise<ServerVerifyResponse> {
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    const rawText = await resp.text();
    let data: Partial<ServerVerifyResponse> = {};
    try {
      data = rawText ? (JSON.parse(rawText) as ServerVerifyResponse) : {};
    } catch {
      throw new Error(
        `Server identity check returned an invalid response (HTTP ${resp.status}).`,
      );
    }

    if (!resp.ok) {
      throw new Error(
        data.error || `Server identity verification failed (HTTP ${resp.status}).`,
      );
    }
    return data as ServerVerifyResponse;
  }

  async function syncStudentDirectoryOnServer(
    firebaseUser: User,
    rollNumber: string,
    fullName: string | undefined,
    authProvider: 'google' | 'password',
    department?: string,
    academicYear?: string,
  ): Promise<{ rollNumber: string; enrollmentStatus: EnrollmentStatus }> {
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch('/api/auth/sync-student-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        rollNumber: normalizeRollNumber(rollNumber),
        fullName,
        department,
        academicYear,
        authProvider,
      }),
    });

    const data = (await resp.json()) as {
      ok?: boolean;
      rollNumber?: string;
      enrollmentStatus?: EnrollmentStatus;
      error?: string;
    };

    if (!resp.ok || !data.ok) {
      throw new Error(
        data.error || 'Unable to register Student ID in campus directory.',
      );
    }

    return {
      rollNumber: data.rollNumber || normalizeRollNumber(rollNumber),
      enrollmentStatus: data.enrollmentStatus || 'Active',
    };
  }

  async function ensureRootAdminDoc(firebaseUser: User): Promise<void> {
    if (
      !firebaseUser.emailVerified ||
      firebaseUser.email?.toLowerCase() !== ROOT_ADMIN_EMAIL.toLowerCase()
    ) {
      return;
    }
    try {
      const adminRef = doc(db, 'admins', firebaseUser.uid);
      const snap = await getDoc(adminRef);
      if (!snap.exists()) {
        await setDoc(adminRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName || 'VVITU Registrar',
          role: 'super_admin',
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Root admin is still verified server-side via ROOT_ADMIN_EMAIL
    }
  }

  async function resolveAdminStatus(
    firebaseUser: User,
    serverVerification?: ServerVerifyResponse | null,
  ): Promise<boolean> {
    if (!firebaseUser.emailVerified) {
      return false;
    }

    await ensureRootAdminDoc(firebaseUser);

    if (serverVerification) {
      return Boolean(serverVerification.isAdmin);
    }

    const isRoot =
      firebaseUser.email?.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();
    if (isRoot) return true;

    try {
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      return adminSnap.exists();
    } catch {
      return false;
    }
  }

  async function assertRollAvailableInFirestore(
    normalizedRoll: string,
    uid: string,
  ): Promise<boolean> {
    try {
      const lockRef = doc(db, 'registeredRollNumbers', normalizedRoll);
      const lockSnap = await getDoc(lockRef);
      if (lockSnap.exists()) {
        const data = lockSnap.data() as { uid?: string };
        if (data.uid && data.uid !== uid) {
          throw new Error(
            `Student ID ${normalizedRoll} is already registered to another student account.`,
          );
        }
        return false; // Already claimed by this same UID
      }
      return true; // Available to claim
    } catch (err) {
      if (err instanceof Error && err.message.includes('already registered')) {
        throw err;
      }
      return true;
    }
  }

  async function createStudentAccountRecord(
    firebaseUser: User,
    provider: 'google' | 'password',
    rollNumber?: string,
    fullNameOverride?: string,
    departmentOverride?: string,
    academicYearOverride?: AcademicYear,
  ): Promise<StudentAccount> {
    if (!firebaseUser.email || !isPortalSessionVerified(firebaseUser)) {
      throw new Error(
        'A signed-in Google account or verified email address is required to register.',
      );
    }

    const fallbackName = firebaseUser.email.split('@')[0] || 'VVITU Student';
    const rawName = (
      fullNameOverride ||
      firebaseUser.displayName ||
      fallbackName
    ).trim();
    const safeName = rawName.length >= 2 ? rawName.slice(0, 100) : 'VVITU Student';
    const normalizedRoll = rollNumber ? normalizeRollNumber(rollNumber) : '';
    const trimmedDept = departmentOverride?.trim().slice(0, 100) || '';
    const validYear =
      academicYearOverride && ACADEMIC_YEARS.includes(academicYearOverride)
        ? academicYearOverride
        : undefined;

    const shouldClaimRoll = Boolean(
      normalizedRoll && isValidRollNumberFormat(normalizedRoll),
    );
    const needsRollLockCreate = shouldClaimRoll
      ? await assertRollAvailableInFirestore(normalizedRoll, firebaseUser.uid)
      : false;

    const ref = doc(db, 'studentAccounts', firebaseUser.uid);
    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      fullName: safeName,
      role: 'student',
      authProvider: provider,
      enrollmentStatus: 'Active',
      verificationStatus: 'Pending Admin Verification',
      registeredAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (shouldClaimRoll) {
      payload.rollNumber = normalizedRoll;
    }
    if (trimmedDept.length >= 2) {
      payload.department = trimmedDept;
    }
    if (validYear) {
      payload.academicYear = validYear;
    }

    try {
      const batch = writeBatch(db);
      batch.set(ref, payload);
      if (shouldClaimRoll && needsRollLockCreate) {
        batch.set(doc(db, 'registeredRollNumbers', normalizedRoll), {
          rollNumber: normalizedRoll,
          uid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      }
      const regRecordRef = doc(db, 'verificationRecords', crypto.randomUUID());
      batch.set(regRecordRef, {
        submissionId: `ACCOUNT_${firebaseUser.uid}`,
        studentUid: firebaseUser.uid,
        rollNumber: shouldClaimRoll ? normalizedRoll : 'UNLINKED',
        studentName: safeName,
        previousStatus: 'None',
        newStatus: 'Pending Admin Verification',
        remarks:
          provider === 'google'
            ? 'Student registered with Google account (Pending Admin Verification).'
            : 'Student registered with Student ID and Email (Pending Admin Verification).',
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email,
        actorRole: 'student',
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      const createdSnap = await getDoc(ref);
      if (createdSnap.exists()) {
        return createdSnap.data() as StudentAccount;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `studentAccounts/${firebaseUser.uid}`);
    }

    return {
      uid: firebaseUser.uid,
      ...(shouldClaimRoll ? { rollNumber: normalizedRoll } : {}),
      email: firebaseUser.email,
      fullName: safeName,
      ...(trimmedDept.length >= 2 ? { department: trimmedDept } : {}),
      ...(validYear ? { academicYear: validYear } : {}),
      role: 'student',
      authProvider: provider,
      enrollmentStatus: 'Active',
      verificationStatus: 'Pending Admin Verification',
    };
  }

  async function resolveStudentAccount(
    firebaseUser: User,
    serverCheck?: ServerVerifyResponse | null,
  ): Promise<StudentAccount | null> {
    if (!isPortalSessionVerified(firebaseUser) || !firebaseUser.email) {
      return null;
    }

    const accountRef = doc(db, 'studentAccounts', firebaseUser.uid);
    let existingDoc: StudentAccount | null = null;
    try {
      const snap = await getDoc(accountRef);
      if (snap.exists()) {
        existingDoc = snap.data() as StudentAccount;
      }
    } catch (err) {
      console.error('Failed to read studentAccounts document:', err);
      throw err;
    }

    const effectiveStatus: EnrollmentStatus =
      serverCheck?.enrollmentStatus || existingDoc?.enrollmentStatus || 'Active';
    const effectiveRoll =
      existingDoc?.rollNumber || serverCheck?.rollNumber || '';

    if (effectiveStatus !== 'Active' && !serverCheck?.isAdmin) {
      await signOut(auth);
      throw new Error(
        `Your Student ID${effectiveRoll ? ` (${effectiveRoll})` : ''} is currently ${effectiveStatus} and cannot access the VVITU Student Portal.`,
      );
    }

    if (existingDoc) {
      if (existingDoc.rollNumber && !serverCheck?.rollNumber) {
        syncStudentDirectoryOnServer(
          firebaseUser,
          existingDoc.rollNumber,
          existingDoc.fullName,
          existingDoc.authProvider,
          existingDoc.department,
          existingDoc.academicYear,
        ).catch(() => {});
      }
      if (existingDoc.rollNumber && isValidRollNumberFormat(existingDoc.rollNumber)) {
        const lockRef = doc(db, 'registeredRollNumbers', existingDoc.rollNumber);
        getDoc(lockRef)
          .then((lockSnap) => {
            if (!lockSnap.exists()) {
              setDoc(lockRef, {
                rollNumber: existingDoc!.rollNumber!,
                uid: firebaseUser.uid,
                createdAt: serverTimestamp(),
              }).catch(() => {});
            }
          })
          .catch(() => {});
      }
      return {
        ...existingDoc,
        ...(effectiveRoll ? { rollNumber: effectiveRoll } : {}),
        enrollmentStatus: effectiveStatus,
        verificationStatus:
          existingDoc.verificationStatus ||
          serverCheck?.verificationStatus ||
          'Pending Admin Verification',
      };
    }

    // Students who completed registration (either via password signup or server-synced UID)
    // get their Firestore student account provisioned once email_verified is true.
    const usedPasswordProvider = firebaseUser.providerData.some(
      (p) => p.providerId === 'password',
    );
    if (usedPasswordProvider || serverCheck?.rollNumber) {
      const providerType: 'google' | 'password' = usedPasswordProvider
        ? 'password'
        : 'google';
      const safeYear = ACADEMIC_YEARS.includes(serverCheck?.academicYear as AcademicYear)
        ? (serverCheck?.academicYear as AcademicYear)
        : undefined;
      const created = await createStudentAccountRecord(
        firebaseUser,
        providerType,
        serverCheck?.rollNumber || undefined,
        serverCheck?.fullName || undefined,
        serverCheck?.department || undefined,
        safeYear,
      );
      if (created.rollNumber) {
        syncStudentDirectoryOnServer(
          firebaseUser,
          created.rollNumber,
          created.fullName,
          providerType,
          created.department,
          created.academicYear,
        ).catch(() => {});
      }
      return created;
    }

    // Backward compatibility: if the student already submitted IDs previously, register them
    try {
      const existingSubSnap = await getDocs(
        query(
          collection(db, 'idSubmissions'),
          where('studentUid', '==', firebaseUser.uid),
          limit(1),
        ),
      );
      if (!existingSubSnap.empty) {
        const subData = existingSubSnap.docs[0].data() as {
          rollNumber?: string;
          studentName?: string;
          department?: string;
          academicYear?: AcademicYear;
        };
        const fallbackRoll = subData.rollNumber || serverCheck?.rollNumber || '';
        const created = await createStudentAccountRecord(
          firebaseUser,
          'google',
          fallbackRoll || undefined,
          subData.studentName,
          subData.department,
          subData.academicYear,
        );
        if (created.rollNumber) {
          syncStudentDirectoryOnServer(
            firebaseUser,
            created.rollNumber,
            created.fullName,
            'google',
            created.department,
            created.academicYear,
          ).catch(() => {});
        }
        return created;
      }
    } catch {
      // Ignore legacy query errors
    }

    return null;
  }

  async function completeAuthenticatedSession(
    firebaseUser: User,
  ): Promise<AuthResult> {
    if (!isPortalSessionVerified(firebaseUser)) {
      setIsAdmin(false);
      setStudentAccount(null);
      return {
        user: firebaseUser,
        isAdmin: false,
        isStudentRegistered: false,
        studentAccount: null,
      };
    }

    const serverCheck = await verifySessionWithServer(firebaseUser);
    const adminStatus = await resolveAdminStatus(firebaseUser, serverCheck);

    const account = await resolveStudentAccount(firebaseUser, serverCheck);
    setUser(firebaseUser);
    setIsAdmin(adminStatus);
    setStudentAccount(account);
    setAuthError(null);

    return {
      user: firebaseUser,
      isAdmin: adminStatus,
      isStudentRegistered: Boolean(account),
      studentAccount: account,
    };
  }

  useEffect(() => {
    testConnection().then((ok) => setDbConnected(ok));

    const settingsRef = doc(db, 'settings', 'campusAuth');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { allowedCollegeDomain?: string };
          setFirestoreDomain(normalizeDomain(data.allowedCollegeDomain || ''));
        } else {
          setFirestoreDomain('');
        }
      },
      () => {
        // Ignore if settings doc does not exist yet
      },
    );

    // Handle redirect-based Google sign-in result (if redirect fallback was used)
    getRedirectResult(auth)
      .then(async (redirectResult) => {
        if (redirectResult?.user) {
          processingAuthRef.current = true;
          setCheckingAdmin(true);
          setCheckingStudent(true);
          try {
            await completeAuthenticatedSession(redirectResult.user);
          } catch (err) {
            const msg = formatFirebaseAuthError(err);
            console.error('Google redirect session error:', err);
            setAuthError(msg);
          } finally {
            processingAuthRef.current = false;
            setCheckingAdmin(false);
            setCheckingStudent(false);
          }
        }
      })
      .catch((err) => {
        const msg = formatFirebaseAuthError(err);
        console.error('Google redirect auth error:', err);
        setAuthError(msg);
      });

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      // Explicit sign-in handlers manage their own verification pipeline
      // so onAuthStateChanged never races or calls signOut mid-flight.
      if (processingAuthRef.current) {
        return;
      }

      if (!firebaseUser || !isPortalSessionVerified(firebaseUser)) {
        setIsAdmin(false);
        setStudentAccount(null);
        setCheckingAdmin(false);
        setCheckingStudent(false);
        return;
      }

      setCheckingAdmin(true);
      setCheckingStudent(true);
      try {
        await completeAuthenticatedSession(firebaseUser);
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        console.error('Auth state verification error:', err);
        setAuthError(msg);
        setIsAdmin(false);
        setStudentAccount(null);
      } finally {
        setCheckingAdmin(false);
        setCheckingStudent(false);
      }
    });

    return () => {
      unsubSettings();
      unsubAuth();
    };
  }, []);

  // Keep studentAccount verification status synced in real time when Admin updates a decision
  const userSessionVerified = isPortalSessionVerified(user);
  useEffect(() => {
    if (!authReady || !user || !userSessionVerified || !studentAccount?.uid) {
      return;
    }

    const accountRef = doc(db, 'studentAccounts', user.uid);
    const unsubStudentDoc = onSnapshot(
      accountRef,
      (snap) => {
        if (snap.exists()) {
          const next = snap.data() as StudentAccount;
          setStudentAccount((prev) =>
            prev
              ? {
                  ...prev,
                  ...next,
                  verificationStatus:
                    next.verificationStatus ||
                    prev.verificationStatus ||
                    'Pending Admin Verification',
                }
              : next,
          );
        }
      },
      () => {
        // Ignore transient permission errors during sign-out
      },
    );

    return () => {
      unsubStudentDoc();
    };
  }, [authReady, user?.uid, userSessionVerified, studentAccount?.uid]);

  const signInWithGoogle = async (): Promise<AuthResult> => {
    setAuthError(null);
    processingAuthRef.current = true;
    setCheckingAdmin(true);
    setCheckingStudent(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const firebaseUser = result.user;

      return await completeAuthenticatedSession(firebaseUser);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      console.error('Google Sign-In failed:', err);
      setAuthError(formatted);
      throw err;
    } finally {
      processingAuthRef.current = false;
      setCheckingAdmin(false);
      setCheckingStudent(false);
    }
  };

  const signInWithGoogleRedirect = async (): Promise<void> => {
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      console.error('Google Redirect Sign-In failed:', err);
      setAuthError(formatted);
      throw err;
    }
  };

  const signInWithEmail = async (
    email: string,
    password: string,
  ): Promise<AuthResult> => {
    setAuthError(null);
    processingAuthRef.current = true;
    setCheckingAdmin(true);
    setCheckingStudent(true);

    try {
      const result = await signInWithEmailAndPassword(auth, email.trim(), password);
      return await completeAuthenticatedSession(result.user);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      console.error('Email Sign-In failed:', err);
      setAuthError(formatted);
      throw err;
    } finally {
      processingAuthRef.current = false;
      setCheckingAdmin(false);
      setCheckingStudent(false);
    }
  };

  const signInWithStudentId = async (
    rollNumber: string,
    password: string,
  ): Promise<AuthResult> => {
    setAuthError(null);
    const normalizedRoll = normalizeRollNumber(rollNumber);
    if (!isValidRollNumberFormat(normalizedRoll)) {
      const err = new Error(
        'Invalid Student ID / Roll Number. Use 3–20 uppercase letters, numbers, or hyphens (e.g. CS2024-001).',
      );
      setAuthError(err.message);
      throw err;
    }

    if (!password) {
      const err = new Error('Please enter your password.');
      setAuthError(err.message);
      throw err;
    }

    processingAuthRef.current = true;
    setCheckingAdmin(true);
    setCheckingStudent(true);

    try {
      const resp = await fetch('/api/auth/student-id-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rollNumber: normalizedRoll, password }),
      });

      const data = (await resp.json()) as {
        email?: string;
        rollNumber?: string;
        emailVerified?: boolean;
        error?: string;
      };

      if (!resp.ok || !data.email) {
        throw new Error(
          data.error ||
            `Unable to authenticate Student ID ${normalizedRoll}. Please check your credentials.`,
        );
      }

      const cred = await signInWithEmailAndPassword(auth, data.email, password);
      return await completeAuthenticatedSession(cred.user);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      console.error('Student ID Sign-In failed:', err);
      setAuthError(formatted);
      throw err;
    } finally {
      processingAuthRef.current = false;
      setCheckingAdmin(false);
      setCheckingStudent(false);
    }
  };

  const signUpStudentWithEmail = async (
    rollNumber: string,
    fullName: string,
    department: string,
    academicYear: AcademicYear,
    email: string,
    password: string,
  ): Promise<User> => {
    setAuthError(null);
    const normalizedRoll = normalizeRollNumber(rollNumber);
    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    const trimmedDept = department.trim();

    if (!isValidRollNumberFormat(normalizedRoll)) {
      throw new Error(
        'Student ID / Roll Number must be 3–20 characters using uppercase letters, numbers, or hyphens (e.g. CS2024-001).',
      );
    }

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      throw new Error('Full Name must be between 2 and 100 characters.');
    }

    if (trimmedDept.length < 2 || trimmedDept.length > 100) {
      throw new Error('Please select or enter a valid department.');
    }

    if (!ACADEMIC_YEARS.includes(academicYear)) {
      throw new Error('Please select a valid academic year.');
    }

    if (!trimmedEmail || !trimmedEmail.includes('@') || trimmedEmail.length < 5) {
      throw new Error('Please enter a valid college or personal email address.');
    }

    // Verify Student ID is active and not already registered to another account
    const preCheckResp = await fetch('/api/auth/check-roll-for-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rollNumber: normalizedRoll }),
    });
    const preCheckData = (await preCheckResp.json()) as {
      allowed?: boolean;
      error?: string;
    };
    if (!preCheckResp.ok || !preCheckData.allowed) {
      throw new Error(
        preCheckData.error ||
          `Student ID ${normalizedRoll} is not eligible for registration.`,
      );
    }

    const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
    try {
      await updateProfile(cred.user, { displayName: trimmedName });
      await syncStudentDirectoryOnServer(
        cred.user,
        normalizedRoll,
        trimmedName,
        'password',
        trimmedDept,
        academicYear,
      );
    } catch (err) {
      await cred.user.delete().catch(() => {});
      throw err;
    }

    await sendEmailVerification(cred.user);
    return cred.user;
  };

  const registerCurrentGoogleStudent = async (
    rollNumber: string,
    fullName: string,
    department: string,
    academicYear: AcademicYear,
  ): Promise<StudentAccount> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current || !isPortalSessionVerified(current)) {
      throw new Error('Please sign in with your Google account first.');
    }

    const normalizedRoll = normalizeRollNumber(rollNumber);
    const trimmedName = fullName.trim();
    const trimmedDept = department.trim();

    if (!isValidRollNumberFormat(normalizedRoll)) {
      throw new Error(
        'Student ID / Roll Number must be 3–20 characters using uppercase letters, numbers, or hyphens.',
      );
    }
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      throw new Error('Full Name must be between 2 and 100 characters.');
    }
    if (trimmedDept.length < 2 || trimmedDept.length > 100) {
      throw new Error('Please select or enter a valid academic department.');
    }
    if (!ACADEMIC_YEARS.includes(academicYear)) {
      throw new Error('Please select a valid academic year.');
    }

    await assertRollAvailableInFirestore(normalizedRoll, current.uid);
    await verifySessionWithServer(current);

    await syncStudentDirectoryOnServer(
      current,
      normalizedRoll,
      trimmedName,
      'google',
      trimmedDept,
      academicYear,
    );

    const created = await createStudentAccountRecord(
      current,
      'google',
      normalizedRoll,
      trimmedName,
      trimmedDept,
      academicYear,
    );
    setStudentAccount(created);
    return created;
  };

  const linkStudentPassword = async (newPassword: string): Promise<void> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current || !current.email || !isPortalSessionVerified(current)) {
      throw new Error('An active signed-in session is required to set a password.');
    }
    if (newPassword.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }

    const credential = EmailAuthProvider.credential(current.email, newPassword);
    const linked = await linkWithCredential(current, credential);
    await linked.user.getIdToken(true);
    setUser(auth.currentUser);
  };

  const bindStudentRollNumber = async (
    rollNumber: string,
  ): Promise<StudentAccount> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current || !isPortalSessionVerified(current)) {
      throw new Error('Please sign in first.');
    }

    const normalizedRoll = normalizeRollNumber(rollNumber);
    if (!isValidRollNumberFormat(normalizedRoll)) {
      throw new Error(
        'Student ID / Roll Number must be 3–20 characters using uppercase letters, numbers, or hyphens.',
      );
    }

    const needsRollLockCreate = await assertRollAvailableInFirestore(
      normalizedRoll,
      current.uid,
    );

    const dirRes = await syncStudentDirectoryOnServer(
      current,
      normalizedRoll,
      studentAccount?.fullName || current.displayName || undefined,
      studentAccount?.authProvider || 'google',
      studentAccount?.department,
      studentAccount?.academicYear,
    );

    const accountRef = doc(db, 'studentAccounts', current.uid);
    try {
      const batch = writeBatch(db);
      batch.update(accountRef, {
        rollNumber: dirRes.rollNumber,
        updatedAt: serverTimestamp(),
      });
      if (needsRollLockCreate) {
        batch.set(doc(db, 'registeredRollNumbers', dirRes.rollNumber), {
          rollNumber: dirRes.rollNumber,
          uid: current.uid,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();

      const updatedSnap = await getDoc(accountRef);
      if (updatedSnap.exists()) {
        const updated = updatedSnap.data() as StudentAccount;
        setStudentAccount(updated);
        return updated;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studentAccounts/${current.uid}`);
    }

    const fallback: StudentAccount = {
      ...(studentAccount || {
        uid: current.uid,
        email: current.email || '',
        fullName: current.displayName || 'VVITU Student',
        role: 'student',
        authProvider: 'google',
        verificationStatus: 'Pending Admin Verification',
      }),
      rollNumber: dirRes.rollNumber,
      enrollmentStatus: dirRes.enrollmentStatus,
    };
    setStudentAccount(fallback);
    return fallback;
  };

  const updateStudentCardProfile = async (updates: {
    profilePhotoUrl?: string;
    batchPeriod?: string;
    department?: string;
    academicYear?: AcademicYear;
  }): Promise<StudentAccount> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current || !isPortalSessionVerified(current) || !studentAccount) {
      throw new Error('Please sign in with your student account first.');
    }

    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    const nextLocal: Partial<StudentAccount> = {};

    if (typeof updates.profilePhotoUrl === 'string') {
      const cleaned = updates.profilePhotoUrl.trim();
      if (
        cleaned &&
        !/^\/api\/uploads\/profile-photo\/[a-zA-Z0-9-]+$/.test(cleaned)
      ) {
        throw new Error('Invalid student portrait photo path.');
      }
      patch.profilePhotoUrl = cleaned;
      nextLocal.profilePhotoUrl = cleaned;
    }

    if (typeof updates.batchPeriod === 'string') {
      const cleanedBatch = updates.batchPeriod.trim().slice(0, 25);
      if (cleanedBatch && !VALIDATION_RULES.batchPeriod.pattern.test(cleanedBatch)) {
        throw new Error('Batch / Academic Year may only contain letters, digits, spaces, or hyphens (e.g. 2025–29).');
      }
      patch.batchPeriod = cleanedBatch;
      nextLocal.batchPeriod = cleanedBatch;
    }

    if (typeof updates.department === 'string') {
      const cleanedDept = updates.department.trim().slice(0, 100);
      if (cleanedDept.length < 2) {
        throw new Error('Department / Branch must be at least 2 characters.');
      }
      patch.department = cleanedDept;
      nextLocal.department = cleanedDept;
    }

    if (updates.academicYear && ACADEMIC_YEARS.includes(updates.academicYear)) {
      patch.academicYear = updates.academicYear;
      nextLocal.academicYear = updates.academicYear;
    }

    const accountRef = doc(db, 'studentAccounts', current.uid);
    try {
      await setDoc(accountRef, patch, { merge: true });
      const snap = await getDoc(accountRef);
      if (snap.exists()) {
        const refreshed = snap.data() as StudentAccount;
        setStudentAccount(refreshed);
        return refreshed;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studentAccounts/${current.uid}`);
    }

    const merged: StudentAccount = {
      ...studentAccount,
      ...nextLocal,
    };
    setStudentAccount(merged);
    return merged;
  };

  const sendResetPassword = async (email: string): Promise<void> => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      throw new Error('Please enter a valid registered email address.');
    }
    await sendPasswordResetEmail(auth, trimmed);
  };

  const resendVerificationEmail = async (): Promise<void> => {
    if (!auth.currentUser) {
      throw new Error('No active user session found.');
    }
    await sendEmailVerification(auth.currentUser);
  };

  const reloadCurrentUser = async (): Promise<AuthResult | null> => {
    if (!auth.currentUser) return null;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    await refreshed.getIdToken(true);
    setUser(refreshed);

    if (!isPortalSessionVerified(refreshed)) {
      return {
        user: refreshed,
        isAdmin: false,
        isStudentRegistered: false,
        studentAccount: null,
      };
    }

    return completeAuthenticatedSession(refreshed);
  };

  const logout = async (): Promise<void> => {
    await signOut(auth);
    setIsAdmin(false);
    setStudentAccount(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        checkingAdmin,
        studentAccount,
        checkingStudent,
        dbConnected,
        allowedCollegeDomain,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithGoogleRedirect,
        signInWithEmail,
        signInWithStudentId,
        signUpStudentWithEmail,
        registerCurrentGoogleStudent,
        linkStudentPassword,
        bindStudentRollNumber,
        updateStudentCardProfile,
        sendResetPassword,
        resendVerificationEmail,
        reloadCurrentUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
