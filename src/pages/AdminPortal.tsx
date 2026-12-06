import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Database,
  Edit3,
  Eye,
  History,
  ImagePlus,
  Loader2,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ACADEMIC_YEARS,
  DEPARTMENTS,
  ROOT_ADMIN_EMAIL,
  SAMPLE_STUDENT_RECORDS,
  VALIDATION_RULES,
  type AcademicYear,
  type AccountVerificationStatus,
  type AdminUser,
  type EnrollmentStatus,
  type IdSubmission,
  type StudentAccount,
  type StudentRecord,
  type VerificationRecord,
  type VerificationStatus,
} from '../types/verification';
import type { PortalPage } from '../components/Navbar';
import { StatusBadge } from '../components/StatusBadge';
import { ProtectedIdImage } from '../components/ProtectedIdImage';
import { AuthScreen } from '../components/AuthScreen';
import { StudentIdCard } from '../components/StudentIdCard';

type AdminTab =
  | 'requests'
  | 'pendingRegistrations'
  | 'accounts'
  | 'students'
  | 'audit'
  | 'settings';
type StatusFilter = 'All' | VerificationStatus;
type PendingRegFilter = 'pending' | 'attention' | 'verified' | 'all';

interface AdminPortalProps {
  onNavigate: (page: PortalPage) => void;
}

function getEffectiveAccountStatus(
  acc: StudentAccount,
  linkedSub?: IdSubmission,
): AccountVerificationStatus {
  if (linkedSub) {
    if (linkedSub.status === 'Pending') return 'Pending Admin Verification';
    return linkedSub.status;
  }
  return acc.verificationStatus || 'Pending Admin Verification';
}

function formatTimestamp(ts?: { toDate?: () => Date }): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSupportedPhotoFile(file: File): boolean {
  const allowedMime = ['image/jpeg', 'image/jpg', 'image/png'];
  if (allowedMime.includes(file.type.toLowerCase())) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png');
}

export function AdminPortal({ onNavigate }: AdminPortalProps) {
  const { user, authReady, isAdmin, checkingAdmin, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('requests');
  const [submissions, setSubmissions] = useState<IdSubmission[]>([]);
  const [registeredAccounts, setRegisteredAccounts] = useState<StudentAccount[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const seededOnceRef = useRef(false);

  // Filters & Selection
  const [searchRoll, setSearchRoll] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);

  // Manual Review state (Verification Queue)
  const [remarks, setRemarks] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState<VerificationStatus | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // Pending Student Registrations Filter & Inspector Modal state
  const [pendingRegFilter, setPendingRegFilter] = useState<PendingRegFilter>('pending');
  const [pendingSearch, setPendingSearch] = useState('');
  const [inspectedAccountUid, setInspectedAccountUid] = useState<string | null>(null);
  const [accountRemarks, setAccountRemarks] = useState('');
  const [updatingAccountStatus, setUpdatingAccountStatus] = useState<
    'Approved' | 'Rejected' | 'Details Mismatch' | null
  >(null);
  const [accountReviewError, setAccountReviewError] = useState<string | null>(null);
  const [accountReviewSuccess, setAccountReviewSuccess] = useState<string | null>(null);

  // Official Student Record Form (Create or Edit + Official Photo)
  const [editingStudentRoll, setEditingStudentRoll] = useState<string | null>(null);
  const [newRoll, setNewRoll] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newDept, setNewDept] = useState(DEPARTMENTS[0]);
  const [newYear, setNewYear] = useState<AcademicYear>('1st Year');
  const [newEmail, setNewEmail] = useState('');
  const [newEnrollment, setNewEnrollment] = useState<EnrollmentStatus>('Active');
  const [studentPhotoFile, setStudentPhotoFile] = useState<File | null>(null);
  const [studentPhotoPreview, setStudentPhotoPreview] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);
  const [seedingSamples, setSeedingSamples] = useState(false);
  const [studentFormMsg, setStudentFormMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Access Settings state
  const [adminsList, setAdminsList] = useState<AdminUser[]>([]);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'registrar' | 'super_admin'>(
    'registrar',
  );
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminGrantMsg, setAdminGrantMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isRootAdminUser =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();

  useEffect(() => {
    if (!studentPhotoFile) {
      setStudentPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(studentPhotoFile);
    setStudentPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [studentPhotoFile]);

  // Subscribe to all collections when authenticated as verified Admin
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setSubmissions([]);
      setRegisteredAccounts([]);
      setStudents([]);
      setRecords([]);
      setAdminsList([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setDataError(null);

    const unsubSubs = onSnapshot(
      collection(db, 'idSubmissions'),
      (snap) => {
        const list: IdSubmission[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IdSubmission, 'id'>),
        }));
        list.sort((a, b) => {
          const msA = a.createdAt?.toMillis?.() ?? 0;
          const msB = b.createdAt?.toMillis?.() ?? 0;
          return msB - msA;
        });
        setSubmissions(list);
        setLoadingData(false);
      },
      (err) => {
        setDataError('Failed to load verification requests.');
        setLoadingData(false);
        handleFirestoreError(err, OperationType.LIST, 'idSubmissions');
      },
    );

    const unsubStudents = onSnapshot(
      collection(db, 'students'),
      async (snap) => {
        const list: StudentRecord[] = snap.docs.map((d) => d.data() as StudentRecord);
        list.sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));
        setStudents(list);

        if (list.length === 0 && !seededOnceRef.current) {
          seededOnceRef.current = true;
          try {
            const batch = writeBatch(db);
            for (const sample of SAMPLE_STUDENT_RECORDS) {
              batch.set(doc(db, 'students', sample.rollNumber), {
                ...sample,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          } catch (seedErr) {
            console.error('Could not auto-seed sample students:', seedErr);
          }
          return;
        }

        if (list.length > 0 && user) {
          try {
            const adminToken = await user.getIdToken();
            await fetch('/api/admin/sync-student-directory', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({
                students: list.map((s) => ({
                  rollNumber: s.rollNumber,
                  email: s.email,
                  fullName: s.fullName,
                  enrollmentStatus: s.enrollmentStatus,
                })),
              }),
            });
          } catch {
            // Non-blocking sync; next admin session will re-sync
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'students');
      },
    );

    const unsubRecords = onSnapshot(
      collection(db, 'verificationRecords'),
      (snap) => {
        const list: VerificationRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<VerificationRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const msA = a.createdAt?.toMillis?.() ?? 0;
          const msB = b.createdAt?.toMillis?.() ?? 0;
          return msB - msA;
        });
        setRecords(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'verificationRecords');
      },
    );

    let unsubAdmins: (() => void) | undefined;
    let unsubStudentAccounts: (() => void) | undefined;
    if (isRootAdminUser) {
      unsubAdmins = onSnapshot(
        collection(db, 'admins'),
        (snap) => {
          const list: AdminUser[] = snap.docs.map((d) => d.data() as AdminUser);
          setAdminsList(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'admins');
        },
      );

      unsubStudentAccounts = onSnapshot(
        collection(db, 'studentAccounts'),
        (snap) => {
          const list: StudentAccount[] = snap.docs.map((d) => d.data() as StudentAccount);
          list.sort((a, b) => {
            const msA = a.registeredAt?.toMillis?.() ?? 0;
            const msB = b.registeredAt?.toMillis?.() ?? 0;
            return msB - msA;
          });
          setRegisteredAccounts(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'studentAccounts');
        },
      );
    }

    return () => {
      unsubSubs();
      unsubStudents();
      unsubRecords();
      if (unsubAdmins) unsubAdmins();
      if (unsubStudentAccounts) unsubStudentAccounts();
    };
  }, [authReady, user, isAdmin, isRootAdminUser]);

  const studentsByRoll = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    for (const s of students) {
      map.set(s.rollNumber.toUpperCase(), s);
    }
    return map;
  }, [students]);

  const latestSubmissionByUid = useMemo(() => {
    const map = new Map<string, IdSubmission>();
    for (const sub of submissions) {
      if (!map.has(sub.studentUid)) {
        map.set(sub.studentUid, sub);
      }
    }
    return map;
  }, [submissions]);

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let mismatch = 0;
    for (const s of submissions) {
      if (s.status === 'Pending') pending++;
      else if (s.status === 'Approved') approved++;
      else if (s.status === 'Rejected') rejected++;
      else if (s.status === 'Details Mismatch') mismatch++;
    }
    return {
      total: submissions.length,
      pending,
      approved,
      rejected,
      mismatch,
    };
  }, [submissions]);

  const filteredSubmissions = useMemo(() => {
    const q = searchRoll.trim().toLowerCase();
    return submissions.filter((sub) => {
      const matchesStatus = statusFilter === 'All' || sub.status === statusFilter;
      const matchesQuery =
        !q ||
        sub.rollNumber.toLowerCase().includes(q) ||
        sub.studentName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [submissions, searchRoll, statusFilter]);

  const selectedSubmission = useMemo(() => {
    if (filteredSubmissions.length === 0) return null;
    return (
      filteredSubmissions.find((s) => s.id === selectedSubmissionId) ||
      filteredSubmissions[0]
    );
  }, [filteredSubmissions, selectedSubmissionId]);

  const matchedStudentRecord = useMemo(() => {
    if (!selectedSubmission) return null;
    return studentsByRoll.get(selectedSubmission.rollNumber.toUpperCase()) || null;
  }, [selectedSubmission, studentsByRoll]);

  const selectedAuditHistory = useMemo(() => {
    if (!selectedSubmission) return [];
    return records.filter((r) => r.submissionId === selectedSubmission.id);
  }, [records, selectedSubmission]);

  const pendingRegistrations = useMemo(
    () =>
      registeredAccounts.filter(
        (acc) =>
          getEffectiveAccountStatus(acc, latestSubmissionByUid.get(acc.uid)) ===
          'Pending Admin Verification',
      ),
    [registeredAccounts, latestSubmissionByUid],
  );

  const attentionRegistrations = useMemo(
    () =>
      registeredAccounts.filter((acc) => {
        const st = getEffectiveAccountStatus(acc, latestSubmissionByUid.get(acc.uid));
        return st === 'Rejected' || st === 'Details Mismatch';
      }),
    [registeredAccounts, latestSubmissionByUid],
  );

  const verifiedRegistrations = useMemo(
    () =>
      registeredAccounts.filter(
        (acc) =>
          getEffectiveAccountStatus(acc, latestSubmissionByUid.get(acc.uid)) ===
          'Approved',
      ),
    [registeredAccounts, latestSubmissionByUid],
  );

  const filteredPendingRegistrations = useMemo(() => {
    const base =
      pendingRegFilter === 'pending'
        ? pendingRegistrations
        : pendingRegFilter === 'attention'
          ? attentionRegistrations
          : pendingRegFilter === 'verified'
            ? verifiedRegistrations
            : registeredAccounts;
    const q = pendingSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (acc) =>
        (acc.rollNumber || '').toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        (acc.department || '').toLowerCase().includes(q),
    );
  }, [
    pendingRegFilter,
    pendingRegistrations,
    attentionRegistrations,
    verifiedRegistrations,
    registeredAccounts,
    pendingSearch,
  ]);

  const inspectedAccount = useMemo(() => {
    if (!inspectedAccountUid) return null;
    return registeredAccounts.find((a) => a.uid === inspectedAccountUid) || null;
  }, [inspectedAccountUid, registeredAccounts]);

  const inspectedSubmission = useMemo(() => {
    if (!inspectedAccount) return null;
    return latestSubmissionByUid.get(inspectedAccount.uid) || null;
  }, [inspectedAccount, latestSubmissionByUid]);

  const inspectedOfficialRecord = useMemo(() => {
    const roll = inspectedSubmission?.rollNumber || inspectedAccount?.rollNumber || '';
    if (!roll) return null;
    return studentsByRoll.get(roll.toUpperCase()) || null;
  }, [inspectedSubmission, inspectedAccount, studentsByRoll]);

  const inspectedAccountHistory = useMemo(() => {
    if (!inspectedAccount) return [];
    return records.filter((r) => r.studentUid === inspectedAccount.uid);
  }, [records, inspectedAccount]);

  useEffect(() => {
    if (selectedSubmission) {
      setRemarks(selectedSubmission.adminRemarks || '');
      setReviewError(null);
      setReviewSuccess(null);
    }
  }, [selectedSubmission?.id]);

  useEffect(() => {
    if (!inspectedAccountUid) return;
    const targetAcc = registeredAccounts.find((a) => a.uid === inspectedAccountUid);
    const targetSub = latestSubmissionByUid.get(inspectedAccountUid);
    setAccountRemarks(targetSub?.adminRemarks || targetAcc?.verificationRemarks || '');
    setAccountReviewError(null);
    setAccountReviewSuccess(null);
  }, [inspectedAccountUid]);

  useEffect(() => {
    if (!inspectedAccountUid) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectedAccountUid(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedAccountUid]);

  const handleApproveAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminGrantMsg(null);
    const uid = newAdminUid.trim();
    const email = newAdminEmail.trim().toLowerCase();
    const displayName = newAdminName.trim();

    if (uid.length < 5 || !/^[a-zA-Z0-9_-]+$/.test(uid)) {
      setAdminGrantMsg({
        type: 'error',
        text: 'Provide a valid Firebase User UID (alphanumeric, hyphens, underscores).',
      });
      return;
    }
    if (!email.includes('@') || email.length < 5) {
      setAdminGrantMsg({
        type: 'error',
        text: 'Provide a valid email address for the approved administrator.',
      });
      return;
    }
    if (displayName.length < 2) {
      setAdminGrantMsg({
        type: 'error',
        text: 'Provide the administrator full name.',
      });
      return;
    }

    setSavingAdmin(true);
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        displayName,
        role: newAdminRole,
        createdAt: serverTimestamp(),
      });
      setAdminGrantMsg({
        type: 'success',
        text: `Approved ${displayName} (${email}) as ${newAdminRole}.`,
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
    } catch (err) {
      setAdminGrantMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve admin account.',
      });
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleManualDecision = async (nextStatus: VerificationStatus) => {
    if (!user || !selectedSubmission) return;

    setReviewError(null);
    setReviewSuccess(null);

    const trimmedRemarks = remarks.trim();
    if (
      (nextStatus === 'Rejected' || nextStatus === 'Details Mismatch') &&
      trimmedRemarks.length < 4
    ) {
      setReviewError(
        `Please enter Admin remarks explaining why this ID is marked as ${nextStatus}.`,
      );
      return;
    }

    if (trimmedRemarks.length > VALIDATION_RULES.adminRemarks.maxLength) {
      setReviewError('Admin remarks cannot exceed 500 characters.');
      return;
    }

    const finalRemarks =
      trimmedRemarks || 'Verified manually against official VVITU records.';

    setUpdatingStatus(nextStatus);
    try {
      const accountRef = doc(db, 'studentAccounts', selectedSubmission.studentUid);
      let hasAccountDoc = false;
      try {
        const accountSnap = await getDoc(accountRef);
        hasAccountDoc = accountSnap.exists();
      } catch {
        hasAccountDoc = false;
      }

      const batch = writeBatch(db);
      const submissionRef = doc(db, 'idSubmissions', selectedSubmission.id);
      batch.update(submissionRef, {
        status: nextStatus,
        adminRemarks: finalRemarks,
        reviewedByUid: user.uid,
        reviewedByEmail: user.email || '',
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (hasAccountDoc) {
        batch.update(accountRef, {
          verificationStatus: nextStatus,
          verificationRemarks: finalRemarks,
          verificationUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const recordId = crypto.randomUUID();
      const recordRef = doc(db, 'verificationRecords', recordId);
      batch.set(recordRef, {
        submissionId: selectedSubmission.id,
        studentUid: selectedSubmission.studentUid,
        rollNumber: selectedSubmission.rollNumber,
        studentName: selectedSubmission.studentName,
        previousStatus: selectedSubmission.status,
        newStatus: nextStatus,
        remarks: finalRemarks,
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: 'admin',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (fsErr) {
        handleFirestoreError(
          fsErr,
          OperationType.UPDATE,
          `idSubmissions/${selectedSubmission.id}`,
        );
      }

      setReviewSuccess(
        `Updated Roll No. ${selectedSubmission.rollNumber} to ${nextStatus} and synced student profile status.`,
      );
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Failed to save verification decision.',
      );
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleStartEditStudent = (st: StudentRecord) => {
    setStudentFormMsg(null);
    setEditingStudentRoll(st.rollNumber);
    setNewRoll(st.rollNumber);
    setNewFullName(st.fullName);
    setNewDept(st.department);
    setNewYear(st.academicYear);
    setNewEmail(st.email);
    setNewEnrollment(st.enrollmentStatus);
    setExistingPhotoUrl(st.photoUrl || '');
    setStudentPhotoFile(null);
  };

  const handleAccountVerificationDecision = async (
    nextStatus: 'Approved' | 'Rejected' | 'Details Mismatch',
  ) => {
    if (!user || !inspectedAccount) return;

    setAccountReviewError(null);
    setAccountReviewSuccess(null);

    const trimmedRemarks = accountRemarks.trim();
    if (
      (nextStatus === 'Rejected' || nextStatus === 'Details Mismatch') &&
      trimmedRemarks.length < 4
    ) {
      setAccountReviewError(
        `Please enter Admin remarks (at least 4 characters) explaining why this registration is marked as ${nextStatus}.`,
      );
      return;
    }

    if (trimmedRemarks.length > VALIDATION_RULES.adminRemarks.maxLength) {
      setAccountReviewError('Admin remarks cannot exceed 500 characters.');
      return;
    }

    const finalRemarks =
      trimmedRemarks || 'Verified manually against official VVITU records.';

    setUpdatingAccountStatus(nextStatus);
    try {
      const batch = writeBatch(db);
      const accountRef = doc(db, 'studentAccounts', inspectedAccount.uid);

      batch.update(accountRef, {
        verificationStatus: nextStatus,
        verificationRemarks: finalRemarks,
        verificationUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (inspectedSubmission) {
        const subRef = doc(db, 'idSubmissions', inspectedSubmission.id);
        batch.update(subRef, {
          status: nextStatus,
          adminRemarks: finalRemarks,
          reviewedByUid: user.uid,
          reviewedByEmail: user.email || '',
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const recordId = crypto.randomUUID();
      const recordRef = doc(db, 'verificationRecords', recordId);
      const prevStatus = inspectedSubmission
        ? inspectedSubmission.status
        : inspectedAccount.verificationStatus || 'Pending Admin Verification';

      batch.set(recordRef, {
        submissionId: inspectedSubmission
          ? inspectedSubmission.id
          : `ACCOUNT_${inspectedAccount.uid}`,
        studentUid: inspectedAccount.uid,
        rollNumber: (
          inspectedSubmission?.rollNumber ||
          inspectedAccount.rollNumber ||
          'UNLINKED'
        ).toUpperCase(),
        studentName: inspectedSubmission?.studentName || inspectedAccount.fullName,
        previousStatus: prevStatus,
        newStatus: nextStatus,
        remarks: finalRemarks,
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: 'admin',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (fsErr) {
        handleFirestoreError(
          fsErr,
          OperationType.UPDATE,
          `studentAccounts/${inspectedAccount.uid}`,
        );
      }

      setAccountReviewSuccess(
        `Updated ${inspectedAccount.fullName} (${inspectedAccount.rollNumber || 'No ID'}) to ${nextStatus}. Student dashboard and history synced.`,
      );
    } catch (err) {
      setAccountReviewError(
        err instanceof Error ? err.message : 'Failed to save verification decision.',
      );
    } finally {
      setUpdatingAccountStatus(null);
    }
  };

  const handlePrefillNewStudentFromSubmission = (sub: IdSubmission) => {
    setStudentFormMsg(null);
    setEditingStudentRoll(null);
    setNewRoll(sub.rollNumber);
    setNewFullName(sub.studentName);
    setNewDept(sub.department);
    setNewYear(sub.academicYear);
    setNewEmail(sub.studentEmail);
    setNewEnrollment('Active');
    setExistingPhotoUrl('');
    setStudentPhotoFile(null);
    setActiveTab('students');
  };

  const handlePrefillNewStudentFromAccount = (
    acc: StudentAccount,
    linkedSub?: IdSubmission | null,
  ) => {
    setStudentFormMsg(null);
    setEditingStudentRoll(null);
    setNewRoll(linkedSub?.rollNumber || acc.rollNumber || '');
    setNewFullName(linkedSub?.studentName || acc.fullName || '');
    setNewDept(linkedSub?.department || acc.department || DEPARTMENTS[0]);
    setNewYear(linkedSub?.academicYear || acc.academicYear || '1st Year');
    setNewEmail(acc.email || '');
    setNewEnrollment('Active');
    setExistingPhotoUrl('');
    setStudentPhotoFile(null);
    setInspectedAccountUid(null);
    setActiveTab('students');
  };

  const handleCancelEditStudent = () => {
    setEditingStudentRoll(null);
    setStudentFormMsg(null);
    setNewRoll('');
    setNewFullName('');
    setNewDept(DEPARTMENTS[0]);
    setNewYear('1st Year');
    setNewEmail('');
    setNewEnrollment('Active');
    setExistingPhotoUrl('');
    setStudentPhotoFile(null);
  };

  const handleStudentPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStudentFormMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!isSupportedPhotoFile(file)) {
      setStudentFormMsg({
        type: 'error',
        text: 'Official student photo must be a JPG, JPEG, or PNG image.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStudentFormMsg({
        type: 'error',
        text: 'Student photo file size must be 5 MB or smaller.',
      });
      e.target.value = '';
      return;
    }

    setStudentPhotoFile(file);
  };

  const handleSeedSamples = async () => {
    setSeedingSamples(true);
    setStudentFormMsg(null);
    try {
      const batch = writeBatch(db);
      for (const sample of SAMPLE_STUDENT_RECORDS) {
        const ref = doc(db, 'students', sample.rollNumber);
        if (studentsByRoll.has(sample.rollNumber.toUpperCase())) {
          batch.update(ref, {
            fullName: sample.fullName,
            department: sample.department,
            academicYear: sample.academicYear,
            email: sample.email,
            enrollmentStatus: sample.enrollmentStatus,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...sample,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      setStudentFormMsg({
        type: 'success',
        text: 'Sample university student records synced to Firestore.',
      });
    } catch (err) {
      setStudentFormMsg({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to seed sample student records.',
      });
      handleFirestoreError(err, OperationType.WRITE, 'students');
    } finally {
      setSeedingSamples(false);
    }
  };

  const handleAddStudentRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setStudentFormMsg(null);

    const normalizedRoll = newRoll.trim().toUpperCase();
    const trimmedName = newFullName.trim();
    const trimmedEmail = newEmail.trim();

    if (
      normalizedRoll.length < VALIDATION_RULES.rollNumber.minLength ||
      normalizedRoll.length > VALIDATION_RULES.rollNumber.maxLength ||
      !VALIDATION_RULES.rollNumber.pattern.test(normalizedRoll)
    ) {
      setStudentFormMsg({
        type: 'error',
        text: 'Roll Number must be 3–20 uppercase letters, digits, or hyphens.',
      });
      return;
    }

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setStudentFormMsg({
        type: 'error',
        text: 'Student Name must be between 2 and 100 characters.',
      });
      return;
    }

    if (!trimmedEmail.includes('@') || trimmedEmail.length < 5) {
      setStudentFormMsg({
        type: 'error',
        text: 'Please provide a valid student email address.',
      });
      return;
    }

    setSavingStudent(true);
    try {
      let finalPhotoUrl = existingPhotoUrl;

      if (studentPhotoFile) {
        const token = await user.getIdToken();
        const formData = new FormData();
        formData.append('studentPhoto', studentPhotoFile);

        const uploadRes = await fetch('/api/uploads/student-photo', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });

        const uploadJson = (await uploadRes.json()) as {
          url?: string;
          error?: string;
        };

        if (!uploadRes.ok || !uploadJson.url) {
          throw new Error(uploadJson.error || 'Failed to upload official student photo.');
        }

        finalPhotoUrl = uploadJson.url;
      }

      const existingRecord = studentsByRoll.get(normalizedRoll);
      const studentRef = doc(db, 'students', normalizedRoll);

      if (existingRecord) {
        await updateDoc(studentRef, {
          fullName: trimmedName,
          department: newDept,
          academicYear: newYear,
          email: trimmedEmail,
          enrollmentStatus: newEnrollment,
          photoUrl: finalPhotoUrl || existingRecord.photoUrl || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(studentRef, {
          rollNumber: normalizedRoll,
          fullName: trimmedName,
          department: newDept,
          academicYear: newYear,
          email: trimmedEmail,
          enrollmentStatus: newEnrollment,
          ...(finalPhotoUrl ? { photoUrl: finalPhotoUrl } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setStudentFormMsg({
        type: 'success',
        text: `Official student record ${normalizedRoll} ${existingRecord ? 'updated' : 'saved'}.`,
      });
      setEditingStudentRoll(null);
      setNewRoll('');
      setNewFullName('');
      setNewDept(DEPARTMENTS[0]);
      setNewYear('1st Year');
      setNewEmail('');
      setNewEnrollment('Active');
      setExistingPhotoUrl('');
      setStudentPhotoFile(null);
    } catch (err) {
      setStudentFormMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save student record.',
      });
      handleFirestoreError(err, OperationType.WRITE, `students/${normalizedRoll}`);
    } finally {
      setSavingStudent(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[linear-gradient(135deg,#EAF1FF_0%,#EDEBFF_100%)] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D4E0FA] rounded-2xl p-10 flex items-center gap-3 text-[#1E1B4B] shadow-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
          <span className="text-sm font-medium">
            Verifying registrar authorization...
          </span>
        </div>
      </div>
    );
  }

  // Separate Admin Login & Protected Role Gate
  if (!user || !user.emailVerified || !isAdmin) {
    return (
      <AuthScreen
        initialRole="admin"
        onAuthenticated={(target) => onNavigate(target)}
      />
    );
  }

  const adminPageBackground: Record<AdminTab, string> = {
    requests:
      'bg-[linear-gradient(135deg,#EAF1FF_0%,#EDEBFF_54%,#E3F5F3_100%)]',
    pendingRegistrations:
      'bg-[linear-gradient(135deg,#EAF1FF_0%,#FFF6D9_54%,#FFF0E5_100%)]',
    accounts:
      'bg-[linear-gradient(135deg,#EAF1FF_0%,#EDEBFF_60%,#FCEAF3_100%)]',
    students:
      'bg-[linear-gradient(135deg,#E3F5F3_0%,#EAF1FF_58%,#EDEBFF_100%)]',
    audit:
      'bg-[linear-gradient(135deg,#FFF6D9_0%,#FFF9E8_58%,#EAF1FF_100%)]',
    settings:
      'bg-[linear-gradient(135deg,#FCEAF3_0%,#EDEBFF_56%,#EAF1FF_100%)]',
  };

  const sidebarItems: {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeGradient: string;
    iconColor: string;
    hoverBg: string;
  }[] = [
    {
      id: 'requests',
      label: 'Verification Queue',
      icon: ClipboardList,
      activeGradient:
        'bg-[linear-gradient(135deg,#2563EB_0%,#5146D8_100%)] shadow-[#2563EB]/25',
      iconColor: 'text-[#2563EB]',
      hoverBg: 'hover:bg-[#EAF1FF]',
    },
    ...(isRootAdminUser
      ? [
          {
            id: 'pendingRegistrations' as AdminTab,
            label: `Pending Registrations (${pendingRegistrations.length})`,
            icon: UserPlus,
            activeGradient:
              'bg-[linear-gradient(135deg,#E87936_0%,#E0A526_100%)] shadow-[#E87936]/25',
            iconColor: 'text-[#E87936]',
            hoverBg: 'hover:bg-[#FFF6D9]',
          },
          {
            id: 'accounts' as AdminTab,
            label: `Registered Students (${registeredAccounts.length})`,
            icon: Users,
            activeGradient:
              'bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_100%)] shadow-[#5146D8]/25',
            iconColor: 'text-[#5146D8]',
            hoverBg: 'hover:bg-[#EDEBFF]',
          },
        ]
      : []),
    {
      id: 'students',
      label: `Official Registry (${students.length})`,
      icon: Database,
      activeGradient:
        'bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] shadow-[#0F9D78]/25',
      iconColor: 'text-[#0F9D78]',
      hoverBg: 'hover:bg-[#E3F5F3]',
    },
    {
      id: 'audit',
      label: `Verification History (${records.length})`,
      icon: History,
      activeGradient:
        'bg-[linear-gradient(135deg,#E0A526_0%,#E87936_100%)] shadow-[#E0A526]/25',
      iconColor: 'text-[#B45309]',
      hoverBg: 'hover:bg-[#FFF6D9]',
    },
    {
      id: 'settings',
      label: 'Access & Settings',
      icon: Settings,
      activeGradient:
        'bg-[linear-gradient(135deg,#D94F91_0%,#5146D8_100%)] shadow-[#D94F91]/25',
      iconColor: 'text-[#D94F91]',
      hoverBg: 'hover:bg-[#FCEAF3]',
    },
  ];

  const renderPendingRegistrationsSection = () => (
    <section
      aria-labelledby="pending-registrations-heading"
      className="bg-white border border-[#F0D58C] rounded-2xl shadow-sm overflow-hidden"
    >
      <div className="h-1.5 w-full bg-[linear-gradient(90deg,#E0A526_0%,#E87936_55%,#D94F91_100%)]" />
      <div className="p-5 bg-[#FFF6D9]/70 border-b border-[#F0D58C] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="pending-registrations-heading"
              className="font-display font-bold text-lg text-[#1E1B4B]"
            >
              Pending Student Registrations
            </h2>
            <span className="text-xs font-semibold text-[#78350F] bg-[#FEF3C7] border border-[#E0A526]/60 px-2.5 py-0.5 rounded-lg tabular-nums">
              {pendingRegistrations.length} awaiting Admin verification
            </span>
          </div>
          <p className="text-xs text-[#433F6B] mt-1">
            Review newly registered student accounts, inspect uploaded ID cards, and
            compare details against official VVITU college records.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5146D8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={pendingSearch}
              onChange={(e) => setPendingSearch(e.target.value)}
              placeholder="Search ID, name, email..."
              className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs text-[#1E1B4B] bg-white border border-[#D4E0FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#D4E0FA] rounded-xl">
            {(
              [
                { id: 'pending', label: `Pending (${pendingRegistrations.length})` },
                {
                  id: 'attention',
                  label: `Rejected / Mismatch (${attentionRegistrations.length})`,
                },
                { id: 'verified', label: `Approved (${verifiedRegistrations.length})` },
                { id: 'all', label: `All (${registeredAccounts.length})` },
              ] as { id: PendingRegFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPendingRegFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                  pendingRegFilter === tab.id
                    ? 'bg-[linear-gradient(135deg,#2563EB_0%,#5146D8_100%)] text-white shadow-xs'
                    : 'text-[#312E59] hover:bg-[#EAF1FF] hover:text-[#2563EB]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!isRootAdminUser ? (
        <div className="p-6 text-xs text-[#5A5680]">
          Student account directory listing is restricted to the Primary Registrar
          Administrator.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#EAF1FF] border-b border-[#D4E0FA] text-[#1E1B4B]">
              <tr>
                <th className="py-3 px-4 font-semibold">Student ID</th>
                <th className="py-3 px-4 font-semibold">Full Name</th>
                <th className="py-3 px-4 font-semibold">Email Address</th>
                <th className="py-3 px-4 font-semibold">Department</th>
                <th className="py-3 px-4 font-semibold">Academic Year</th>
                <th className="py-3 px-4 font-semibold">Registration Date</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7F8]">
              {filteredPendingRegistrations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-[#5A5680]">
                    {pendingRegFilter === 'pending' && pendingRegistrations.length === 0
                      ? 'All newly registered student accounts have been reviewed by Admin.'
                      : 'No student registrations match the selected filter or search.'}
                  </td>
                </tr>
              ) : (
                filteredPendingRegistrations.map((acc) => {
                  const linkedSub = latestSubmissionByUid.get(acc.uid);
                  const displayStatus = getEffectiveAccountStatus(acc, linkedSub);
                  const isPendingHighlight =
                    displayStatus === 'Pending Admin Verification';

                  return (
                    <tr
                      key={acc.uid}
                      className={`transition-colors ${
                        isPendingHighlight
                          ? 'bg-[#FFF6D9]/65 hover:bg-[#FEF3C7]/75'
                          : 'bg-white hover:bg-[#EAF1FF]/55'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[#5146D8] whitespace-nowrap">
                        {acc.rollNumber || 'Unlinked'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#1E1B4B]">
                        <div>{acc.fullName}</div>
                        <div className="text-[11px] font-normal text-[#5A5680]">
                          {linkedSub ? 'ID Card Uploaded' : 'No ID card uploaded yet'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#312E59]">{acc.email}</td>
                      <td className="py-3 px-4 text-[#312E59]">
                        {acc.department || '—'}
                      </td>
                      <td className="py-3 px-4 text-[#312E59] whitespace-nowrap">
                        {acc.academicYear || '—'}
                      </td>
                      <td className="py-3 px-4 text-[#5A5680] tabular-nums whitespace-nowrap">
                        {formatTimestamp(acc.registeredAt)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={displayStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectedAccountUid(acc.uid)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[linear-gradient(135deg,#2563EB_0%,#5146D8_100%)] hover:brightness-110 text-white text-xs font-semibold shadow-2xs transition-all cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Profile &amp; ID Card
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <div
      className={`min-h-[calc(100vh-4rem)] ${adminPageBackground[activeTab]} transition-colors duration-300`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Admin Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 bg-white/95 border border-[#D4E0FA] rounded-2xl shadow-sm p-4">
            <div className="pb-4 mb-4 border-b border-[#D4E0FA]">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#2563EB] bg-[#EAF1FF] px-2.5 py-1 rounded-lg mb-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F9D78]" />
                VVITU Registrar Admin
              </div>
              <div className="font-display font-bold text-base text-[#1E1B4B] truncate">
                {user.displayName || 'Administrator'}
              </div>
              <div className="text-xs text-[#5A5680] truncate">{user.email}</div>
            </div>

            <nav
              className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0"
              aria-label="Admin dashboard navigation"
            >
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                      isActive
                        ? `${item.activeGradient} text-white shadow-sm`
                        : `text-[#312E59] ${item.hoverBg} hover:text-[#1E1B4B]`
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : item.iconColor
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:block pt-4 mt-4 border-t border-[#D4E0FA]">
              <button
                type="button"
                onClick={() => logout()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 bg-[#FCEAF3] hover:bg-[#D94F91] border border-[#D94F91]/35 text-[#9F1239] hover:text-white text-xs font-semibold rounded-xl transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>

          {/* Main Admin Viewport */}
          <div className="flex-1 w-full space-y-6 animate-fade-up">
            {/* Attractive Gradient Admin Welcome Banner */}
            <div className="bg-[linear-gradient(135deg,#1E3A8A_0%,#2563EB_48%,#5146D8_100%)] text-white rounded-2xl p-5 sm:p-6 shadow-md shadow-[#2563EB]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-white/85 uppercase tracking-wider mb-1">
                  Vasireddy Venkatadri International Technological University
                </p>
                <h1 className="font-display font-bold text-xl sm:text-2xl text-white">
                  Registrar Verification Console
                </h1>
              </div>
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 text-xs font-semibold text-[#1E1B4B] shadow-2xs">
                <ShieldCheck className="w-4 h-4 text-[#0F9D78]" />
                Manual ID Comparison &amp; Audit Control
              </div>
            </div>

            {/* Individual Pastel KPI Statistic Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#EDEBFF] border border-[#C9C5FA] rounded-2xl p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#5146D8]">
                    Total Submissions
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#5146D8] flex items-center justify-center shadow-2xs">
                    <ClipboardList className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#1E1B4B] tabular-nums">
                  {stats.total}
                </div>
              </div>

              <div className="bg-[#FFF6D9] border border-[#F0D58C] rounded-2xl p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#78350F]">
                    Pending Verification
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#E0A526] flex items-center justify-center shadow-2xs">
                    <UserPlus className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#78350F] tabular-nums">
                  {stats.pending}{' '}
                  {isRootAdminUser && (
                    <span className="text-xs font-medium text-[#9A3412]">
                      ({pendingRegistrations.length} new reg)
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-[#E3F5F3] border border-[#B2E2DA] rounded-2xl p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#065F46]">
                    Approved Students
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#0F9D78] flex items-center justify-center shadow-2xs">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#065F46] tabular-nums">
                  {stats.approved}
                </div>
              </div>

              <div className="bg-[#FCEAF3] border border-[#F3BDDA] rounded-2xl p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#9F1239]">
                    Rejected / Mismatch
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#D94F91] flex items-center justify-center shadow-2xs">
                    <XCircle className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#9F1239] tabular-nums">
                  {stats.rejected + stats.mismatch}{' '}
                  <span className="text-xs font-medium text-[#9F1239]/80">
                    ({stats.rejected} rej · {stats.mismatch} mis)
                  </span>
                </div>
              </div>
            </div>

            {dataError && (
              <div className="p-4 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-sm text-[#9F1239]">
                {dataError}
              </div>
            )}

            {/* Pending Student Registrations Section (visible on default dashboard & dedicated tab) */}
            {(activeTab === 'requests' || activeTab === 'pendingRegistrations') &&
              renderPendingRegistrationsSection()}

            {/* TAB 1: Verification Queue & Manual Inspection */}
            {activeTab === 'requests' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Left: Search, Filter & Submissions List */}
                <div className="xl:col-span-5 bg-white border border-[#D4E0FA] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#2563EB_0%,#5146D8_100%)]" />
                  <div className="p-4 bg-[#EAF1FF]/70 border-b border-[#D4E0FA] space-y-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#2563EB] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchRoll}
                        onChange={(e) => setSearchRoll(e.target.value)}
                        placeholder="Search by roll number or student name..."
                        className="w-full pl-9 pr-3.5 py-2 text-sm text-[#1E1B4B] bg-white border border-[#D4E0FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          'All',
                          'Pending',
                          'Approved',
                          'Rejected',
                          'Details Mismatch',
                        ] as StatusFilter[]
                      ).map((st) => {
                        const activeBtnClass =
                          st === 'Approved'
                            ? 'bg-[#0F9D78] text-white border-[#0F9D78]'
                            : st === 'Rejected'
                              ? 'bg-[#D94F91] text-white border-[#D94F91]'
                              : st === 'Details Mismatch'
                                ? 'bg-[#E87936] text-white border-[#E87936]'
                                : st === 'Pending'
                                  ? 'bg-[#E0A526] text-white border-[#E0A526]'
                                  : 'bg-[#2563EB] text-white border-[#2563EB]';
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFilter(st)}
                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                              statusFilter === st
                                ? activeBtnClass
                                : 'bg-white text-[#312E59] border-[#D4E0FA] hover:bg-[#EDEBFF]'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {loadingData ? (
                    <div className="p-4 space-y-2.5">
                      {[1, 2, 3].map((n) => (
                        <div
                          key={n}
                          className="h-20 rounded-xl bg-[#EAF1FF] animate-pulse"
                        />
                      ))}
                    </div>
                  ) : filteredSubmissions.length === 0 ? (
                    <div className="p-10 text-center">
                      <ClipboardList className="w-8 h-8 text-[#2563EB] mx-auto mb-2.5" />
                      <p className="text-sm font-semibold text-[#1E1B4B]">
                        No matching requests
                      </p>
                      <p className="text-xs text-[#5A5680] mt-1">
                        {submissions.length === 0
                          ? 'Submitted student verification requests will appear here.'
                          : 'Adjust your roll number search or status filter.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E5E7F8] max-h-[680px] overflow-y-auto">
                      {filteredSubmissions.map((sub) => {
                        const isSelected = selectedSubmission?.id === sub.id;
                        const isPendingItem = sub.status === 'Pending';
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setSelectedSubmissionId(sub.id)}
                            className={`w-full text-left p-4 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#EAF1FF] ring-inset ring-2 ring-[#2563EB]/30'
                                : isPendingItem
                                  ? 'bg-[#FFF6D9]/70 hover:bg-[#FEF3C7]/85'
                                  : 'bg-white hover:bg-[#EDEBFF]/55'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-1.5">
                              <div>
                                <span className="font-mono text-xs font-bold text-[#5146D8]">
                                  {sub.rollNumber}
                                </span>
                                <div className="font-display font-semibold text-sm text-[#1E1B4B] mt-0.5">
                                  {sub.studentName}
                                </div>
                              </div>
                              <StatusBadge status={sub.status} />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs text-[#5A5680]">
                              <span className="truncate">{sub.department}</span>
                              <span className="tabular-nums shrink-0">
                                {formatTimestamp(sub.createdAt)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Manual Comparison & Decision Panel */}
                <div className="xl:col-span-7 bg-white border border-[#E0E2FA] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#168AAD_0%,#0F9D78_100%)]" />
                  <div className="p-6">
                    {!selectedSubmission ? (
                      <div className="py-16 text-center">
                        <UserCheck className="w-9 h-9 text-[#5146D8] mx-auto mb-3" />
                        <h2 className="font-display font-semibold text-base text-[#1E1B4B]">
                          Select a Verification Request
                        </h2>
                        <p className="text-xs text-[#5A5680] mt-1">
                          Choose a submission from the queue to inspect the uploaded ID card
                          and compare it manually against the Student Registry.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E0E2FA]">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-[#5A5680] mb-1">
                              <span>Submission Review</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#5146D8]">
                                {selectedSubmission.id.slice(0, 8)}
                              </span>
                            </div>
                            <h2 className="font-display font-bold text-xl text-[#1E1B4B]">
                              {selectedSubmission.studentName} (
                              <span className="font-mono text-[#5146D8]">
                                {selectedSubmission.rollNumber}
                              </span>
                              )
                            </h2>
                            <p className="text-xs text-[#5A5680] mt-0.5">
                              Submitted by {selectedSubmission.studentEmail} ·{' '}
                              {formatTimestamp(selectedSubmission.createdAt)}
                            </p>
                          </div>
                          <StatusBadge status={selectedSubmission.status} />
                        </div>

                        {/* Visual Comparison: Submitted ID Card Image vs. Official Student Photo */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5146D8]">
                              Visual Inspection: Uploaded ID Card vs. Official Student Photo
                            </h3>
                            <span className="text-[11px] text-[#5A5680]">
                              Compare Roll Number &amp; Photograph manually
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="border border-[#C9C5FA] rounded-xl p-3 bg-[#EDEBFF]/65">
                              <div className="flex items-center justify-between text-xs font-semibold text-[#1E1B4B] mb-2">
                                <span>Submitted College ID Card</span>
                                <span className="font-mono text-[#5146D8]">
                                  {selectedSubmission.rollNumber}
                                </span>
                              </div>
                              <ProtectedIdImage
                                src={selectedSubmission.idCardImageUrl}
                                alt={`Uploaded ID card for ${selectedSubmission.studentName} (${selectedSubmission.rollNumber})`}
                                className="w-full h-56 object-contain bg-white rounded-xl border border-[#D8DAFA]"
                              />
                            </div>

                            <div className="border border-[#B2E2DA] rounded-xl p-3 bg-[#E3F5F3]/75 flex flex-col">
                              <div className="flex items-center justify-between text-xs font-semibold text-[#1E1B4B] mb-2">
                                <span>Official College Record Photo</span>
                                {matchedStudentRecord ? (
                                  <span className="font-mono text-[#0F9D78]">
                                    {matchedStudentRecord.rollNumber}
                                  </span>
                                ) : (
                                  <span className="text-[#E87936]">No Record</span>
                                )}
                              </div>

                              {matchedStudentRecord?.photoUrl ? (
                                <ProtectedIdImage
                                  src={matchedStudentRecord.photoUrl}
                                  alt={`Official student photo for ${matchedStudentRecord.fullName} (${matchedStudentRecord.rollNumber})`}
                                  className="w-full h-56 object-contain bg-white rounded-xl border border-[#BDE9DC]"
                                />
                              ) : matchedStudentRecord ? (
                                <div className="h-56 bg-white rounded-xl border border-dashed border-[#0F9D78]/45 flex flex-col items-center justify-center p-4 text-center">
                                  <ImagePlus className="w-7 h-7 text-[#0F9D78] mb-2" />
                                  <p className="text-xs font-semibold text-[#1E1B4B]">
                                    No official photograph on file
                                  </p>
                                  <p className="text-[11px] text-[#5A5680] mt-1 mb-3">
                                    Attach an official photo for{' '}
                                    <span className="font-mono">
                                      {matchedStudentRecord.rollNumber}
                                    </span>{' '}
                                    to compare faces side-by-side.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleStartEditStudent(matchedStudentRecord);
                                      setActiveTab('students');
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-lg transition-all cursor-pointer"
                                  >
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    Attach Official Photo
                                  </button>
                                </div>
                              ) : (
                                <div className="h-56 bg-white rounded-xl border border-dashed border-[#E87936]/55 flex flex-col items-center justify-center p-4 text-center">
                                  <AlertCircle className="w-7 h-7 text-[#E87936] mb-2" />
                                  <p className="text-xs font-semibold text-[#1E1B4B]">
                                    No Official Record Found
                                  </p>
                                  <p className="text-[11px] text-[#5A5680] mt-1 mb-3">
                                    Roll number{' '}
                                    <span className="font-mono">
                                      {selectedSubmission.rollNumber}
                                    </span>{' '}
                                    is not in the Student Registry yet.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePrefillNewStudentFromSubmission(
                                        selectedSubmission,
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFF5ED] hover:bg-[#E87936] text-[#9A3412] hover:text-white border border-[#E87936]/45 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Add Registry Record
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Side-by-Side Manual Comparison Table */}
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-[#168AAD]">
                              Manual Comparison: Submitted Details vs. Official Student
                              Registry
                            </h3>
                            {matchedStudentRecord ? (
                              <span className="text-xs font-semibold text-[#0F9D78]">
                                Registry Record Found (
                                {matchedStudentRecord.enrollmentStatus})
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-[#E87936]">
                                No Official Record Found for {selectedSubmission.rollNumber}
                              </span>
                            )}
                          </div>

                          <div className="border border-[#D4E0FA] rounded-xl overflow-hidden">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#EAF1FF] border-b border-[#D4E0FA] text-[#1E1B4B]">
                                <tr>
                                  <th className="py-2.5 px-3.5 font-semibold">Field</th>
                                  <th className="py-2.5 px-3.5 font-semibold">
                                    Student Submitted
                                  </th>
                                  <th className="py-2.5 px-3.5 font-semibold">
                                    Official Registry
                                  </th>
                                  <th className="py-2.5 px-3.5 font-semibold text-right">
                                    Check
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E0E2FA]">
                                {[
                                  {
                                    label: 'Roll Number',
                                    submitted: selectedSubmission.rollNumber,
                                    official: matchedStudentRecord?.rollNumber,
                                  },
                                  {
                                    label: 'Full Name',
                                    submitted: selectedSubmission.studentName,
                                    official: matchedStudentRecord?.fullName,
                                  },
                                  {
                                    label: 'Department',
                                    submitted: selectedSubmission.department,
                                    official: matchedStudentRecord?.department,
                                  },
                                  {
                                    label: 'Academic Year',
                                    submitted: selectedSubmission.academicYear,
                                    official: matchedStudentRecord?.academicYear,
                                  },
                                ].map((row) => {
                                  const isMatch =
                                    Boolean(row.official) &&
                                    row.submitted.trim().toLowerCase() ===
                                      row.official!.trim().toLowerCase();
                                  return (
                                    <tr key={row.label} className="bg-white">
                                      <td className="py-2.5 px-3.5 font-semibold text-[#1E1B4B]">
                                        {row.label}
                                      </td>
                                      <td className="py-2.5 px-3.5 text-[#312E59]">
                                        {row.submitted}
                                      </td>
                                      <td className="py-2.5 px-3.5 text-[#5A5680]">
                                        {row.official || (
                                          <span className="italic">Not in registry</span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3.5 text-right font-semibold">
                                        {!matchedStudentRecord ? (
                                          <span className="text-[#5A5680]">—</span>
                                        ) : isMatch ? (
                                          <span className="text-[#0F9D78]">Matches</span>
                                        ) : (
                                          <span className="text-[#E87936]">Differs</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Manual Decision & Remarks Controls */}
                        <div className="p-4 rounded-xl bg-[#F3F4FF] border border-[#E0E2FA] space-y-4">
                          <div>
                            <label
                              htmlFor="adminRemarks"
                              className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                            >
                              Admin Verification Remarks
                            </label>
                            <textarea
                              id="adminRemarks"
                              rows={3}
                              value={remarks}
                              onChange={(e) => setRemarks(e.target.value)}
                              maxLength={VALIDATION_RULES.adminRemarks.maxLength}
                              placeholder="Document your manual verification findings (required for Rejected or Details Mismatch)..."
                              className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                            />
                          </div>

                          {reviewError && (
                            <div className="p-3 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
                              <span>{reviewError}</span>
                            </div>
                          )}

                          {reviewSuccess && (
                            <div className="p-3 rounded-xl bg-[#EAF8F4] border border-[#0F9D78]/35 text-xs text-[#065F46] flex items-start gap-2">
                              <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                              <span>{reviewSuccess}</span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              disabled={updatingStatus !== null}
                              onClick={() => handleManualDecision('Approved')}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                            >
                              {updatingStatus === 'Approved' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Approve ID
                            </button>

                            <button
                              type="button"
                              disabled={updatingStatus !== null}
                              onClick={() => handleManualDecision('Details Mismatch')}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#E87936_0%,#E0A526_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                            >
                              {updatingStatus === 'Details Mismatch' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5" />
                              )}
                              Mark Details Mismatch
                            </button>

                            <button
                              type="button"
                              disabled={updatingStatus !== null}
                              onClick={() => handleManualDecision('Rejected')}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#D94F91_0%,#BE123C_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                            >
                              {updatingStatus === 'Rejected' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              Reject Request
                            </button>
                          </div>
                        </div>

                        {/* Submission Verification History */}
                        {selectedAuditHistory.length > 0 && (
                          <div>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6C63A8] mb-2">
                              Verification History for {selectedSubmission.rollNumber}
                            </h3>
                            <div className="border border-[#E0E2FA] rounded-xl divide-y divide-[#E0E2FA]">
                              {selectedAuditHistory.map((rec) => (
                                <div
                                  key={rec.id}
                                  className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                >
                                  <div>
                                    <span className="font-semibold text-[#1E1B4B]">
                                      {rec.previousStatus} → {rec.newStatus}
                                    </span>
                                    <span className="text-[#5A5680] ml-2">
                                      by {rec.actorEmail} ({rec.actorRole})
                                    </span>
                                    <p className="text-[#312E59] mt-0.5">{rec.remarks}</p>
                                  </div>
                                  <span className="text-[#5A5680] tabular-nums shrink-0">
                                    {formatTimestamp(rec.createdAt)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 1b: Newly Registered Student Accounts */}
            {activeTab === 'accounts' && (
              <div className="bg-white border border-[#D4E0FA] rounded-2xl shadow-sm overflow-hidden">
                <div className="h-1.5 w-full bg-[linear-gradient(90deg,#2563EB_0%,#5146D8_100%)]" />
                <div className="p-5 bg-[#EAF1FF]/70 border-b border-[#D4E0FA] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                      Registered Student Accounts
                    </h2>
                    <p className="text-xs text-[#433F6B]">
                      Newly registered students start with status Pending Admin
                      Verification until their uploaded ID card is reviewed.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#EAF1FF] border-b border-[#D4E0FA] text-[#1E1B4B]">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Student ID</th>
                        <th className="py-3 px-4 font-semibold">Student</th>
                        <th className="py-3 px-4 font-semibold">Department / Year</th>
                        <th className="py-3 px-4 font-semibold">Official Record</th>
                        <th className="py-3 px-4 font-semibold">Verification Status</th>
                        <th className="py-3 px-4 font-semibold text-right">
                          ID Submission
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7F8]">
                      {registeredAccounts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-10 px-4 text-center text-[#5A5680]"
                          >
                            No registered student accounts yet.
                          </td>
                        </tr>
                      ) : (
                        registeredAccounts.map((acc) => {
                          const linkedSub = latestSubmissionByUid.get(acc.uid);
                          const officialMatch = acc.rollNumber
                            ? studentsByRoll.get(acc.rollNumber.toUpperCase())
                            : undefined;
                          const displayStatus = linkedSub
                            ? linkedSub.status === 'Pending'
                              ? 'Pending Admin Verification'
                              : linkedSub.status
                            : acc.verificationStatus || 'Pending Admin Verification';
                          const isPendingRow =
                            displayStatus === 'Pending Admin Verification';

                          return (
                            <tr
                              key={acc.uid}
                              className={`transition-colors ${
                                isPendingRow
                                  ? 'bg-[#FFF6D9]/65 hover:bg-[#FEF3C7]/75'
                                  : 'bg-white hover:bg-[#EAF1FF]/55'
                              }`}
                            >
                              <td className="py-3 px-4 font-mono font-bold text-[#5146D8]">
                                {acc.rollNumber || 'Unlinked'}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-semibold text-[#1E1B4B]">
                                  {acc.fullName}
                                </div>
                                <div className="text-[#5A5680]">{acc.email}</div>
                              </td>
                              <td className="py-3 px-4 text-[#312E59]">
                                <div>{acc.department || '—'}</div>
                                <div className="text-[#5A5680]">
                                  {acc.academicYear || '—'}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                {officialMatch ? (
                                  <span className="inline-flex items-center gap-1 text-[#0F9D78] font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    In Registry
                                  </span>
                                ) : (
                                  <span className="text-[#E87936] font-semibold">
                                    No Official Record
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <StatusBadge status={displayStatus} />
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setInspectedAccountUid(acc.uid)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 text-white font-semibold shadow-2xs transition-all cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View Profile &amp; ID Card
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: Official Student Registry */}
            {activeTab === 'students' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-4 bg-white border border-[#BDE9DC] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#0F9D78_0%,#168AAD_100%)]" />
                  <div className="p-6">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                        {editingStudentRoll
                          ? `Edit Record: ${editingStudentRoll}`
                          : 'Add Official Student Record'}
                      </h2>
                      {editingStudentRoll && (
                        <button
                          type="button"
                          onClick={handleCancelEditStudent}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#5A5680] hover:text-[#1E1B4B] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#5A5680] mb-4">
                      Maintain enrolled VVITU student records and official reference
                      photographs for manual ID comparison.
                    </p>

                    {studentFormMsg && (
                      <div
                        className={`mb-4 p-3 rounded-xl text-xs border ${
                          studentFormMsg.type === 'success'
                            ? 'bg-[#EAF8F4] border-[#0F9D78]/35 text-[#065F46]'
                            : 'bg-[#FCEFF6] border-[#D94F91]/40 text-[#9F1239]'
                        }`}
                      >
                        {studentFormMsg.text}
                      </div>
                    )}

                    <form onSubmit={handleAddStudentRecord} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                          Roll Number
                        </label>
                        <input
                          type="text"
                          required
                          disabled={Boolean(editingStudentRoll)}
                          value={newRoll}
                          onChange={(e) => setNewRoll(e.target.value.toUpperCase())}
                          placeholder="e.g. CS2025-099"
                          className="w-full px-3 py-2 text-sm font-mono text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78] disabled:opacity-70"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={newFullName}
                          onChange={(e) => setNewFullName(e.target.value)}
                          placeholder="Student full name"
                          className="w-full px-3 py-2 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                          Department
                        </label>
                        <select
                          value={newDept}
                          onChange={(e) => setNewDept(e.target.value)}
                          className="w-full px-3 py-2 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78]"
                        >
                          {!DEPARTMENTS.includes(newDept) && newDept && (
                            <option value={newDept}>{newDept}</option>
                          )}
                          {DEPARTMENTS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                            Academic Year
                          </label>
                          <select
                            value={newYear}
                            onChange={(e) => setNewYear(e.target.value as AcademicYear)}
                            className="w-full px-3 py-2 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78]"
                          >
                            {ACADEMIC_YEARS.map((y) => (
                              <option key={y} value={y}>
                                {y}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                            Enrollment
                          </label>
                          <select
                            value={newEnrollment}
                            onChange={(e) =>
                              setNewEnrollment(e.target.value as EnrollmentStatus)
                            }
                            className="w-full px-3 py-2 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78]"
                          >
                            <option value="Active">Active</option>
                            <option value="Graduated">Graduated</option>
                            <option value="Suspended">Suspended</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                          Student Email (College or Personal Gmail)
                        </label>
                        <input
                          type="email"
                          required
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="student@vvit.net or name@gmail.com"
                          className="w-full px-3 py-2 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:border-[#0F9D78]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                          Official Student Photograph (JPG, JPEG, PNG — Optional)
                        </label>
                        {studentPhotoPreview ? (
                          <div className="p-2.5 rounded-xl bg-[#EAF8F4]/70 border border-[#BDE9DC] space-y-2">
                            <img
                              src={studentPhotoPreview}
                              alt="Selected official student photo preview"
                              className="w-full h-36 object-contain bg-white rounded-lg border border-[#E0E2FA]"
                            />
                            <div className="flex items-center justify-between text-[11px] text-[#5A5680]">
                              <span className="truncate">{studentPhotoFile?.name}</span>
                              <button
                                type="button"
                                onClick={() => setStudentPhotoFile(null)}
                                className="text-[#D94F91] font-semibold hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ) : existingPhotoUrl ? (
                          <div className="p-2.5 rounded-xl bg-[#EAF8F4]/70 border border-[#BDE9DC] space-y-2">
                            <ProtectedIdImage
                              src={existingPhotoUrl}
                              alt={`Existing photo for ${newRoll}`}
                              allowZoom={false}
                              className="w-full h-36 object-contain bg-white rounded-lg border border-[#E0E2FA]"
                            />
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F9D78] hover:text-[#1E1B4B] cursor-pointer">
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>Replace Official Photo</span>
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                                onChange={handleStudentPhotoChange}
                                className="sr-only"
                              />
                            </label>
                          </div>
                        ) : (
                          <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl border border-dashed border-[#0F9D78]/45 bg-[#EAF8F4]/60 hover:bg-[#EAF8F4] text-xs font-semibold text-[#065F46] cursor-pointer transition-colors">
                            <ImagePlus className="w-4 h-4 text-[#0F9D78]" />
                            <span>Upload Student Reference Photo</span>
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                              onChange={handleStudentPhotoChange}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={savingStudent}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        {savingStudent ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : editingStudentRoll ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        {editingStudentRoll ? 'Update Student Record' : 'Save Student Record'}
                      </button>
                    </form>
                  </div>
                </div>

                <div className="xl:col-span-8 bg-white border border-[#B2E2DA] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#168AAD_0%,#0F9D78_100%)]" />
                  <div className="p-5 bg-[#E3F5F3]/70 border-b border-[#B2E2DA] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                        Official Student Records
                      </h2>
                      <p className="text-xs text-[#433F6B]">
                        Reference directory used during manual verification review.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSeedSamples}
                      disabled={seedingSamples}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#5146D8] text-[#5146D8] hover:text-white border border-[#5146D8]/30 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      {seedingSamples && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Restore Sample Records
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#E3F5F3] border-b border-[#B2E2DA] text-[#1E1B4B]">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Roll No.</th>
                          <th className="py-3 px-4 font-semibold">Full Name</th>
                          <th className="py-3 px-4 font-semibold">Department</th>
                          <th className="py-3 px-4 font-semibold">Year</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Photo</th>
                          <th className="py-3 px-4 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E0E2FA]">
                        {students.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="py-10 px-4 text-center text-[#5A5680]"
                            >
                              No student records loaded. Click Restore Sample Records to
                              populate demo university records.
                            </td>
                          </tr>
                        ) : (
                          students.map((st) => (
                            <tr
                              key={st.rollNumber}
                              className="hover:bg-[#F3F4FF]/55 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono font-bold text-[#5146D8]">
                                {st.rollNumber}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-semibold text-[#1E1B4B]">
                                  {st.fullName}
                                </div>
                                <div className="text-[#5A5680]">{st.email}</div>
                              </td>
                              <td className="py-3 px-4 text-[#312E59]">
                                {st.department}
                              </td>
                              <td className="py-3 px-4 text-[#312E59]">
                                {st.academicYear}
                              </td>
                              <td className="py-3 px-4 font-semibold text-[#1E1B4B]">
                                {st.enrollmentStatus}
                              </td>
                              <td className="py-3 px-4">
                                {st.photoUrl ? (
                                  <span className="inline-flex items-center gap-1 text-[#0F9D78] font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    On file
                                  </span>
                                ) : (
                                  <span className="text-[#5A5680]">None</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditStudent(st)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E0E2FA] bg-[#F3F4FF] hover:bg-[#5146D8] text-[#5146D8] hover:text-white font-semibold transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit / Photo
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Verification Audit Log */}
            {activeTab === 'audit' && (
              <div className="bg-white border border-[#F0D58C] rounded-2xl shadow-sm overflow-hidden">
                <div className="h-1.5 w-full bg-[linear-gradient(90deg,#E0A526_0%,#E87936_100%)]" />
                <div className="p-5 bg-[#FFF6D9]/75 border-b border-[#F0D58C]">
                  <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                    Persistent Verification Records
                  </h2>
                  <p className="text-xs text-[#433F6B]">
                    Immutable audit trail of all student submissions and Admin
                    verification decisions.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFF6D9] border-b border-[#F0D58C] text-[#1E1B4B]">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Timestamp</th>
                        <th className="py-3 px-4 font-semibold">Roll No.</th>
                        <th className="py-3 px-4 font-semibold">Student</th>
                        <th className="py-3 px-4 font-semibold">Transition</th>
                        <th className="py-3 px-4 font-semibold">Actor</th>
                        <th className="py-3 px-4 font-semibold">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E0E2FA]">
                      {records.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-10 px-4 text-center text-[#5A5680]"
                          >
                            No verification history recorded yet.
                          </td>
                        </tr>
                      ) : (
                        records.map((rec) => (
                          <tr
                            key={rec.id}
                            className="hover:bg-[#F3F4FF]/55 transition-colors"
                          >
                            <td className="py-3 px-4 text-[#5A5680] tabular-nums whitespace-nowrap">
                              {formatTimestamp(rec.createdAt)}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-[#5146D8]">
                              {rec.rollNumber}
                            </td>
                            <td className="py-3 px-4 font-medium text-[#1E1B4B]">
                              {rec.studentName}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="text-[#5A5680]">{rec.previousStatus}</span>
                              <span className="mx-1.5 text-[#5A5680]">→</span>
                              <StatusBadge status={rec.newStatus} />
                            </td>
                            <td className="py-3 px-4 text-[#312E59]">
                              {rec.actorEmail}{' '}
                              <span className="text-[#5A5680]">({rec.actorRole})</span>
                            </td>
                            <td className="py-3 px-4 text-[#312E59] max-w-xs">
                              {rec.remarks}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: Access & Settings */}
            {activeTab === 'settings' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-5 bg-white border border-[#B2E2DA] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#0F9D78_0%,#168AAD_100%)]" />
                  <div className="p-6 space-y-4">
                    <div>
                      <h2 className="font-display font-bold text-lg text-[#1E1B4B] mb-1">
                        Student Email Access Policy
                      </h2>
                      <p className="text-xs text-[#5A5680] leading-relaxed">
                        Students can register and sign in with either their official college
                        Gmail account or a personal Gmail address.
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#E3F5F3] border border-[#0F9D78]/25 space-y-2.5 text-xs text-[#312E59]">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                        <span>
                          <strong>No Domain Block:</strong> Personal Gmail and official
                          college Gmail accounts are both permitted for Student Registration
                          and Google Sign-In.
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                        <span>
                          <strong>Verified Ownership &amp; 1-to-1 Binding:</strong> Every
                          student must verify email ownership and link one unique Student ID
                          / Roll Number to their account.
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                        <span>
                          <strong>Isolated Admin Access:</strong> Only explicitly
                          authorized administrator accounts listed in the roster can access
                          this Admin Dashboard.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="xl:col-span-7 bg-white border border-[#F7CBE2] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#D94F91_0%,#5146D8_100%)]" />
                  <div className="p-6">
                    <h2 className="font-display font-bold text-lg text-[#1E1B4B] mb-1">
                      Authorized Administrator Roster
                    </h2>
                    <p className="text-xs text-[#5A5680] leading-relaxed mb-5">
                      Admin accounts cannot be created via public registration. Only
                      verified existing administrators can approve new Admin UIDs here.
                    </p>

                    {isRootAdminUser && (
                      <form
                        onSubmit={handleApproveAdminAccount}
                        className="p-4 rounded-xl bg-[#F3F4FF] border border-[#E0E2FA] mb-5 space-y-3"
                      >
                        <div className="text-xs font-semibold text-[#1E1B4B]">
                          Approve New Admin Account
                        </div>

                        {adminGrantMsg && (
                          <div
                            className={`p-2.5 rounded-xl text-xs border ${
                              adminGrantMsg.type === 'success'
                                ? 'bg-[#EAF8F4] border-[#0F9D78]/35 text-[#065F46]'
                                : 'bg-[#FCEFF6] border-[#D94F91]/40 text-[#9F1239]'
                            }`}
                          >
                            {adminGrantMsg.text}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            value={newAdminUid}
                            onChange={(e) => setNewAdminUid(e.target.value)}
                            placeholder="Firebase User UID"
                            className="px-3 py-2 text-xs font-mono text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:border-[#5146D8]"
                          />
                          <input
                            type="email"
                            required
                            value={newAdminEmail}
                            onChange={(e) => setNewAdminEmail(e.target.value)}
                            placeholder="Admin Email Address"
                            className="px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:border-[#5146D8]"
                          />
                          <input
                            type="text"
                            required
                            value={newAdminName}
                            onChange={(e) => setNewAdminName(e.target.value)}
                            placeholder="Full Name"
                            className="px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:border-[#5146D8]"
                          />
                          <select
                            value={newAdminRole}
                            onChange={(e) =>
                              setNewAdminRole(
                                e.target.value as 'registrar' | 'super_admin',
                              )
                            }
                            className="px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:border-[#5146D8]"
                          >
                            <option value="registrar">Registrar Reviewer</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                        </div>

                        <button
                          type="submit"
                          disabled={savingAdmin}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[linear-gradient(135deg,#D94F91_0%,#5146D8_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                        >
                          {savingAdmin ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          Authorize Admin Account
                        </button>
                      </form>
                    )}

                    <div className="border border-[#E0E2FA] rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F3F4FF] border-b border-[#E0E2FA] text-[#1E1B4B]">
                          <tr>
                            <th className="py-2.5 px-3.5 font-semibold">Administrator</th>
                            <th className="py-2.5 px-3.5 font-semibold">Role</th>
                            <th className="py-2.5 px-3.5 font-semibold">UID</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E0E2FA]">
                          {adminsList.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="py-6 px-3.5 text-center text-[#5A5680]"
                              >
                                Root administrator: {ROOT_ADMIN_EMAIL}
                              </td>
                            </tr>
                          ) : (
                            adminsList.map((adm) => (
                              <tr key={adm.uid}>
                                <td className="py-2.5 px-3.5">
                                  <div className="font-semibold text-[#1E1B4B]">
                                    {adm.displayName}
                                  </div>
                                  <div className="text-[#5A5680]">{adm.email}</div>
                                </td>
                                <td className="py-2.5 px-3.5 font-semibold text-[#5146D8]">
                                  {adm.role}
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[#5A5680]">
                                  {adm.uid}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Student Profile, ID Card & Official College Record Inspection Modal */}
      {inspectedAccount && (() => {
        const currentEffectiveStatus = getEffectiveAccountStatus(
          inspectedAccount,
          inspectedSubmission || undefined,
        );
        const studentRollForCompare =
          inspectedSubmission?.rollNumber || inspectedAccount.rollNumber || '';
        const studentNameForCompare =
          inspectedSubmission?.studentName || inspectedAccount.fullName;
        const studentDeptForCompare =
          inspectedSubmission?.department || inspectedAccount.department || '';
        const studentYearForCompare =
          inspectedSubmission?.academicYear || inspectedAccount.academicYear || '';

        const comparisonRows = [
          {
            label: 'Student ID / Roll No.',
            submitted: studentRollForCompare || 'Unlinked',
            official: inspectedOfficialRecord?.rollNumber,
          },
          {
            label: 'Full Name',
            submitted: studentNameForCompare,
            official: inspectedOfficialRecord?.fullName,
          },
          {
            label: 'Email Address',
            submitted: inspectedAccount.email,
            official: inspectedOfficialRecord?.email,
          },
          {
            label: 'Department',
            submitted: studentDeptForCompare || 'Not specified',
            official: inspectedOfficialRecord?.department,
          },
          {
            label: 'Academic Year',
            submitted: studentYearForCompare || 'Not specified',
            official: inspectedOfficialRecord?.academicYear,
          },
        ];

        return (
          <div
            className="fixed inset-0 z-50 bg-[#1E1B4B]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inspect-registration-title"
          >
            <div className="w-full max-w-5xl bg-white border border-[#E0E2FA] rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
              {/* Modal Header */}
              <div className="px-6 py-4 bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_56%,#D94F91_100%)] text-white flex items-start justify-between gap-4 shrink-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-white/90 mb-1">
                    <span>Student Registration Inspection</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold">
                      {inspectedAccount.rollNumber || 'No Student ID'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Registered {formatTimestamp(inspectedAccount.registeredAt)}
                    </span>
                  </div>
                  <h2
                    id="inspect-registration-title"
                    className="font-display font-bold text-lg sm:text-xl text-white"
                  >
                    {inspectedAccount.fullName}
                  </h2>
                  <p className="text-xs text-white/90 mt-0.5">
                    {inspectedAccount.email} · Auth:{' '}
                    {inspectedAccount.authProvider === 'google'
                      ? 'Google Sign-In'
                      : 'Student ID & Email'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusBadge status={currentEffectiveStatus} />
                  <button
                    type="button"
                    onClick={() => setInspectedAccountUid(null)}
                    aria-label="Close registration inspector"
                    className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto space-y-6">
                {/* Registration Profile Details */}
                <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#EDEBFF] border border-[#5146D8]/20">
                    <dt className="text-[#5A5680] mb-0.5">Student ID</dt>
                    <dd className="font-mono font-bold text-[#5146D8] truncate">
                      {inspectedAccount.rollNumber || 'Unlinked'}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCEAF3] border border-[#D94F91]/25">
                    <dt className="text-[#5A5680] mb-0.5">Full Name</dt>
                    <dd className="font-semibold text-[#1E1B4B] truncate">
                      {inspectedAccount.fullName}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#E3F5F3] border border-[#0F9D78]/25 col-span-2 sm:col-span-1">
                    <dt className="text-[#5A5680] mb-0.5">Email Address</dt>
                    <dd className="font-medium text-[#312E59] truncate">
                      {inspectedAccount.email}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#EAF1FF] border border-[#2563EB]/20">
                    <dt className="text-[#5A5680] mb-0.5">Department</dt>
                    <dd className="font-semibold text-[#1E1B4B] truncate">
                      {inspectedAccount.department || '—'}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFF0E5] border border-[#E87936]/25">
                    <dt className="text-[#5A5680] mb-0.5">Academic Year</dt>
                    <dd className="font-semibold text-[#1E1B4B]">
                      {inspectedAccount.academicYear || '—'}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFF6D9] border border-[#E0A526]/30">
                    <dt className="text-[#5A5680] mb-0.5">Registered On</dt>
                    <dd className="font-medium text-[#312E59] tabular-nums">
                      {formatTimestamp(inspectedAccount.registeredAt)}
                    </dd>
                  </div>
                </dl>

                {/* Student Digital ID Card Preview + Submitted ID Card + Official Record Photo */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  <div className="border border-[#F5BFC6] rounded-xl p-4 bg-[#FDECEF]/45">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#7A1815] mb-2.5">
                      <span>Student Portal ID Card</span>
                      <span className="font-mono text-[#D93D38]">
                        {inspectedSubmission?.rollNumber ||
                          inspectedAccount.rollNumber ||
                          'UNLINKED'}
                      </span>
                    </div>
                    <StudentIdCard
                      fullName={inspectedSubmission?.studentName || inspectedAccount.fullName}
                      branch={
                        inspectedSubmission?.department ||
                        inspectedAccount.department ||
                        'Department Not Set'
                      }
                      academicYear={
                        inspectedAccount.batchPeriod ||
                        inspectedSubmission?.academicYear ||
                        inspectedAccount.academicYear ||
                        'Academic Year'
                      }
                      rollNumber={
                        inspectedSubmission?.rollNumber ||
                        inspectedAccount.rollNumber ||
                        'PENDING-ID'
                      }
                      photoUrl={inspectedAccount.profilePhotoUrl}
                      compact
                    />
                  </div>
                  <div className="border border-[#5146D8]/25 rounded-xl p-4 bg-[#F3F4FF]/65">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1E1B4B] mb-2.5">
                      <span>Submitted College ID Card</span>
                      {inspectedSubmission ? (
                        <span className="font-mono text-[#5146D8]">
                          {inspectedSubmission.rollNumber}
                        </span>
                      ) : (
                        <span className="text-[#5A5680]">Not Uploaded</span>
                      )}
                    </div>
                    {inspectedSubmission ? (
                      <>
                        <ProtectedIdImage
                          src={inspectedSubmission.idCardImageUrl}
                          alt={`Submitted ID card for ${inspectedSubmission.studentName}`}
                          className="w-full h-56 object-contain bg-white rounded-xl border border-[#E0E2FA]"
                        />
                        <p className="text-[11px] text-[#5A5680] mt-2 tabular-nums">
                          Submitted {formatTimestamp(inspectedSubmission.createdAt)} ·
                          Ref.{' '}
                          <span className="font-mono">
                            {inspectedSubmission.id.slice(0, 8)}
                          </span>
                        </p>
                      </>
                    ) : (
                      <div className="h-56 bg-white rounded-xl border border-dashed border-[#5146D8]/40 flex flex-col items-center justify-center p-5 text-center">
                        <AlertCircle className="w-7 h-7 text-[#5146D8] mb-2" />
                        <p className="text-xs font-semibold text-[#1E1B4B]">
                          No ID Card Image Submitted Yet
                        </p>
                        <p className="text-[11px] text-[#5A5680] mt-1">
                          This student registered their profile and has not uploaded a
                          college ID photo yet. You can still approve or flag their
                          registration details against official records below.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="border border-[#0F9D78]/25 rounded-xl p-4 bg-[#EAF8F4]/65">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1E1B4B] mb-2.5">
                      <span>Official College Record Photo</span>
                      {inspectedOfficialRecord ? (
                        <span className="font-mono text-[#0F9D78]">
                          {inspectedOfficialRecord.rollNumber}
                        </span>
                      ) : (
                        <span className="text-[#E87936] font-semibold">
                          No Official Record
                        </span>
                      )}
                    </div>
                    {inspectedOfficialRecord?.photoUrl ? (
                      <ProtectedIdImage
                        src={inspectedOfficialRecord.photoUrl}
                        alt={`Official record photo for ${inspectedOfficialRecord.fullName}`}
                        className="w-full h-56 object-contain bg-white rounded-xl border border-[#BDE9DC]"
                      />
                    ) : inspectedOfficialRecord ? (
                      <div className="h-56 bg-white rounded-xl border border-dashed border-[#0F9D78]/45 flex flex-col items-center justify-center p-5 text-center">
                        <ImagePlus className="w-7 h-7 text-[#0F9D78] mb-2" />
                        <p className="text-xs font-semibold text-[#1E1B4B]">
                          Official Record Found (No Reference Photo)
                        </p>
                        <p className="text-[11px] text-[#5A5680] mt-1 mb-3">
                          Official registry record for{' '}
                          <span className="font-mono">
                            {inspectedOfficialRecord.rollNumber}
                          </span>{' '}
                          does not have a reference photo attached yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            handleStartEditStudent(inspectedOfficialRecord);
                            setInspectedAccountUid(null);
                            setActiveTab('students');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-lg transition-all cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          Attach Official Photo
                        </button>
                      </div>
                    ) : (
                      <div className="h-56 bg-white rounded-xl border border-dashed border-[#E87936]/55 flex flex-col items-center justify-center p-5 text-center">
                        <AlertCircle className="w-7 h-7 text-[#E87936] mb-2" />
                        <p className="text-xs font-semibold text-[#1E1B4B]">
                          No Official College Record Found
                        </p>
                        <p className="text-[11px] text-[#5A5680] mt-1 mb-3">
                          Student ID{' '}
                          <span className="font-mono">
                            {studentRollForCompare || 'Unlinked'}
                          </span>{' '}
                          is not present in the Official Student Registry yet.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            handlePrefillNewStudentFromAccount(
                              inspectedAccount,
                              inspectedSubmission,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFF5ED] hover:bg-[#E87936] text-[#9A3412] hover:text-white border border-[#E87936]/45 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Create Official Registry Record
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Comparison Table: Student Details vs Official College Records */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#168AAD]">
                      Compare Student Details with Official College Records
                    </h3>
                    {inspectedOfficialRecord ? (
                      <span className="text-xs font-semibold text-[#0F9D78]">
                        Official Record Found ({inspectedOfficialRecord.enrollmentStatus})
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#E87936]">
                        No Official College Record Found
                      </span>
                    )}
                  </div>

                  <div className="border border-[#E0E2FA] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F3F4FF] border-b border-[#E0E2FA] text-[#1E1B4B]">
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold">Field</th>
                          <th className="py-2.5 px-3.5 font-semibold">
                            Registered / Submitted
                          </th>
                          <th className="py-2.5 px-3.5 font-semibold">
                            Official College Record
                          </th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">
                            Match Check
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E0E2FA]">
                        {comparisonRows.map((row) => {
                          const isMatch =
                            Boolean(row.official) &&
                            row.submitted.trim().toLowerCase() ===
                              row.official!.trim().toLowerCase();
                          return (
                            <tr key={row.label} className="bg-white">
                              <td className="py-2.5 px-3.5 font-semibold text-[#1E1B4B]">
                                {row.label}
                              </td>
                              <td className="py-2.5 px-3.5 text-[#312E59]">
                                {row.submitted}
                              </td>
                              <td className="py-2.5 px-3.5 text-[#5A5680]">
                                {row.official || (
                                  <span className="italic">Not in official registry</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-semibold">
                                {!inspectedOfficialRecord ? (
                                  <span className="text-[#5A5680]">—</span>
                                ) : isMatch ? (
                                  <span className="text-[#0F9D78]">Matches</span>
                                ) : (
                                  <span className="text-[#E87936]">Differs</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Admin Decision & Mandatory Remarks */}
                <div className="p-4 rounded-xl bg-[#F3F4FF] border border-[#E0E2FA] space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="pendingRegRemarks"
                        className="block text-xs font-semibold text-[#1E1B4B]"
                      >
                        Admin Verification Remarks
                      </label>
                      <span className="text-[11px] text-[#5A5680]">
                        Required when rejecting or marking Details Mismatch (min 4 chars)
                      </span>
                    </div>
                    <textarea
                      id="pendingRegRemarks"
                      rows={3}
                      value={accountRemarks}
                      onChange={(e) => setAccountRemarks(e.target.value)}
                      maxLength={VALIDATION_RULES.adminRemarks.maxLength}
                      placeholder="Enter remarks explaining your decision (required for Reject or Details Mismatch)..."
                      className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                    />
                  </div>

                  {accountReviewError && (
                    <div className="p-3 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
                      <span>{accountReviewError}</span>
                    </div>
                  )}

                  {accountReviewSuccess && (
                    <div className="p-3 rounded-xl bg-[#EAF8F4] border border-[#0F9D78]/35 text-xs text-[#065F46] flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                      <span>{accountReviewSuccess}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={updatingAccountStatus !== null}
                        onClick={() => handleAccountVerificationDecision('Approved')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        {updatingAccountStatus === 'Approved' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve
                      </button>

                      <button
                        type="button"
                        disabled={updatingAccountStatus !== null}
                        onClick={() =>
                          handleAccountVerificationDecision('Details Mismatch')
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#E87936_0%,#E0A526_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        {updatingAccountStatus === 'Details Mismatch' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        Details Mismatch
                      </button>

                      <button
                        type="button"
                        disabled={updatingAccountStatus !== null}
                        onClick={() => handleAccountVerificationDecision('Rejected')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[linear-gradient(135deg,#D94F91_0%,#BE123C_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        {updatingAccountStatus === 'Rejected' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        Reject
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectedAccountUid(null)}
                      className="px-4 py-2.5 bg-white hover:bg-[#F3F4FF] border border-[#E0E2FA] text-[#1E1B4B] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* Registration & Verification History for this Student */}
                {inspectedAccountHistory.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#6C63A8] mb-2">
                      Registration &amp; Verification History
                    </h3>
                    <div className="border border-[#E0E2FA] rounded-xl divide-y divide-[#E0E2FA]">
                      {inspectedAccountHistory.map((rec) => (
                        <div
                          key={rec.id}
                          className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-[#1E1B4B]">
                              {rec.previousStatus} → {rec.newStatus}
                            </span>
                            <span className="text-[#5A5680] ml-2">
                              by {rec.actorEmail} ({rec.actorRole})
                            </span>
                            <p className="text-[#312E59] mt-0.5">{rec.remarks}</p>
                          </div>
                          <span className="text-[#5A5680] tabular-nums shrink-0">
                            {formatTimestamp(rec.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
