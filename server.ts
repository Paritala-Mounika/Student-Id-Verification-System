import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

type EnrollmentStatus = 'Active' | 'Graduated' | 'Suspended';

interface StudentDirectoryEntry {
  rollNumber: string;
  email: string;
  fullName: string;
  department?: string;
  academicYear?: string;
  enrollmentStatus: EnrollmentStatus;
  verificationStatus?: string;
  uid?: string;
  authProvider?: 'google' | 'password';
  registeredAccount: boolean;
  updatedAt: string;
}

interface UploadMetadata {
  fileId: string;
  category: 'id-card' | 'student-photo' | 'profile-photo';
  ext: string;
  mimeType: string;
  ownerUid: string;
  ownerEmail: string;
  originalName: string;
  size: number;
  createdAt: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  rawToken?: string;
}

interface FirestoreFieldValue {
  stringValue?: string;
}

interface FirestoreRestDoc {
  fields?: Record<string, FirestoreFieldValue>;
}

const PORT = 3000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const STUDENT_PHOTO_DIR = path.resolve(UPLOAD_DIR, 'student-photos');
const PROFILE_PHOTO_DIR = path.resolve(UPLOAD_DIR, 'profile-photos');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STUDENT_DIRECTORY_FILE = path.resolve(DATA_DIR, 'student-directory.json');
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLL_NUMBER_REGEX = /^[A-Z0-9-]{3,20}$/;
const ROOT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'paritalamounika6@gmail.com')
  .trim()
  .toLowerCase();
const EXTRA_ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean),
);
const ENV_ALLOWED_COLLEGE_DOMAIN = (process.env.ALLOWED_COLLEGE_DOMAIN || '')
  .trim()
  .toLowerCase()
  .replace(/^@/, '');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
if (!fs.existsSync(STUDENT_PHOTO_DIR)) {
  fs.mkdirSync(STUDENT_PHOTO_DIR, { recursive: true });
}
if (!fs.existsSync(PROFILE_PHOTO_DIR)) {
  fs.mkdirSync(PROFILE_PHOTO_DIR, { recursive: true });
}
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readStudentDirectory(): Record<string, StudentDirectoryEntry> {
  if (!fs.existsSync(STUDENT_DIRECTORY_FILE)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(STUDENT_DIRECTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StudentDirectoryEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStudentDirectory(dir: Record<string, StudentDirectoryEntry>): void {
  const tmpPath = `${STUDENT_DIRECTORY_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dir, null, 2), 'utf8');
  fs.renameSync(tmpPath, STUDENT_DIRECTORY_FILE);
}

function normalizeRoll(roll: unknown): string {
  return typeof roll === 'string' ? roll.trim().toUpperCase() : '';
}

function loadFirebaseConfig(): {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
} {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Missing firebase-applet-config.json');
  }
  const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not provisioned');
  }
  return {
    projectId: parsed.projectId,
    apiKey: parsed.apiKey || '',
    firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

const { projectId, apiKey: firebaseApiKey, firestoreDatabaseId } = loadFirebaseConfig();
const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
const adminAuth = getAuth(adminApp);

async function fetchFirestoreDocWithUserToken(
  collectionPath: string,
  docId: string,
  rawToken: string,
): Promise<Record<string, FirestoreFieldValue> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId,
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId,
  )}/documents/${collectionPath}/${encodeURIComponent(docId)}`;

  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${rawToken}`,
      },
    });
    if (!resp.ok) {
      return null;
    }
    const data = (await resp.json()) as FirestoreRestDoc;
    return data.fields ?? null;
  } catch {
    return null;
  }
}

async function getEffectiveAllowedDomain(rawToken?: string): Promise<string> {
  if (ENV_ALLOWED_COLLEGE_DOMAIN) {
    return ENV_ALLOWED_COLLEGE_DOMAIN;
  }
  if (!rawToken) {
    return '';
  }
  const fields = await fetchFirestoreDocWithUserToken('settings', 'campusAuth', rawToken);
  const raw = fields?.allowedCollegeDomain?.stringValue || '';
  return raw.trim().toLowerCase().replace(/^@/, '');
}

function isGoogleSignInToken(decoded: DecodedIdToken): boolean {
  return decoded.firebase?.sign_in_provider === 'google.com';
}

function isStudentSessionPermitted(decoded: DecodedIdToken): boolean {
  return decoded.email_verified === true || isGoogleSignInToken(decoded);
}

async function verifyAdminAuthorization(
  decoded: DecodedIdToken,
  rawToken: string,
): Promise<{ isAdmin: boolean; adminRole: 'super_admin' | 'registrar' | null }> {
  if (decoded.email_verified !== true) {
    return { isAdmin: false, adminRole: null };
  }

  const emailLower = (decoded.email || '').trim().toLowerCase();
  if (emailLower === ROOT_ADMIN_EMAIL || EXTRA_ADMIN_EMAILS.has(emailLower)) {
    return { isAdmin: true, adminRole: 'super_admin' };
  }

  const adminFields = await fetchFirestoreDocWithUserToken('admins', decoded.uid, rawToken);
  const roleVal = adminFields?.role?.stringValue;
  if (roleVal === 'super_admin' || roleVal === 'registrar') {
    return { isAdmin: true, adminRole: roleVal };
  }

  return { isAdmin: false, adminRole: null };
}

async function verifyStudentRegistration(
  decoded: DecodedIdToken,
  rawToken: string,
): Promise<{
  isStudentRegistered: boolean;
  rollNumber: string;
  fullName: string;
  department: string;
  academicYear: string;
  enrollmentStatus: EnrollmentStatus;
  verificationStatus: string;
}> {
  if (!isStudentSessionPermitted(decoded)) {
    return {
      isStudentRegistered: false,
      rollNumber: '',
      fullName: '',
      department: '',
      academicYear: '',
      enrollmentStatus: 'Active',
      verificationStatus: 'Pending Admin Verification',
    };
  }
  const fields = await fetchFirestoreDocWithUserToken(
    'studentAccounts',
    decoded.uid,
    rawToken,
  );
  const directory = readStudentDirectory();
  const dirEntryByUid = Object.values(directory).find(
    (entry) => entry.uid === decoded.uid && entry.registeredAccount,
  );

  const rollFromDoc = normalizeRoll(fields?.rollNumber?.stringValue || '');
  const rollNumber = rollFromDoc || dirEntryByUid?.rollNumber || '';
  const dirEntry = rollNumber ? directory[rollNumber] : dirEntryByUid;

  const fullName =
    fields?.fullName?.stringValue || dirEntry?.fullName || decoded.name || '';
  const department =
    fields?.department?.stringValue || dirEntry?.department || '';
  const academicYear =
    fields?.academicYear?.stringValue || dirEntry?.academicYear || '';

  // Prefer official registry enrollment status tracked in directory, fallback to doc
  const docStatus = fields?.enrollmentStatus?.stringValue;
  const effectiveStatus: EnrollmentStatus =
    dirEntry?.enrollmentStatus ||
    (docStatus === 'Graduated' || docStatus === 'Suspended' ? docStatus : 'Active');

  const docVerStatus = fields?.verificationStatus?.stringValue;
  const verificationStatus =
    docVerStatus === 'Approved' ||
    docVerStatus === 'Rejected' ||
    docVerStatus === 'Details Mismatch' ||
    docVerStatus === 'Pending Admin Verification'
      ? docVerStatus
      : dirEntry?.verificationStatus || 'Pending Admin Verification';

  const isRegistered = fields?.role?.stringValue === 'student';

  // Keep local directory in sync if studentAccounts has a rollNumber
  if (isRegistered && rollNumber && decoded.email) {
    const existingEntry = directory[rollNumber];
    if (!existingEntry || !existingEntry.registeredAccount || existingEntry.uid !== decoded.uid) {
      directory[rollNumber] = {
        rollNumber,
        email: decoded.email.trim().toLowerCase(),
        fullName: fullName || existingEntry?.fullName || '',
        department: department || existingEntry?.department || '',
        academicYear: academicYear || existingEntry?.academicYear || '',
        enrollmentStatus: effectiveStatus,
        verificationStatus,
        uid: decoded.uid,
        authProvider:
          fields?.authProvider?.stringValue === 'password' ? 'password' : 'google',
        registeredAccount: true,
        updatedAt: new Date().toISOString(),
      };
      writeStudentDirectory(directory);
    }
  }

  return {
    isStudentRegistered: isRegistered,
    rollNumber,
    fullName,
    department,
    academicYear,
    enrollmentStatus: effectiveStatus,
    verificationStatus,
  };
}

function isEmailPermitted(
  email: string | undefined,
  allowedDomain: string,
  isAuthorizedAdmin: boolean,
): boolean {
  if (!allowedDomain) return true;
  if (isAuthorizedAdmin) return true;
  const emailLower = (email || '').trim().toLowerCase();
  return emailLower.endsWith(`@${allowedDomain}`);
}

function detectImageType(buffer: Buffer): { ext: string; mimeType: string } | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // JPEG/JPG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  return null;
}

function resolveInsideDir(baseDir: string, fileName: string): string {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!isStudentSessionPermitted(decoded)) {
      res.status(403).json({ error: 'Verified email account is required.' });
      return;
    }

    req.authUser = decoded;
    req.rawToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

function handleMulterSingle(fieldName: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    upload.single(fieldName)(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Image file must be 5 MB or smaller.' });
          return;
        }
        res.status(400).json({ error: `Upload error: ${err.message}` });
        return;
      }
      if (err) {
        res.status(400).json({ error: 'Invalid file upload request.' });
        return;
      }
      next();
    });
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'student-id-verification-system' });
  });

  // Server-side identity, student registration, and Admin role verification
  app.post('/api/auth/verify', async (req: Request, res: Response) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication token required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication token is empty.' });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!isStudentSessionPermitted(decoded)) {
        res.status(403).json({
          error: 'Email address is not verified. Please verify your email first.',
        });
        return;
      }

      const [adminStatus, studentMeta] = await Promise.all([
        verifyAdminAuthorization(decoded, token),
        verifyStudentRegistration(decoded, token),
      ]);

      res.json({
        authenticated: true,
        uid: decoded.uid,
        email: decoded.email || '',
        emailVerified: decoded.email_verified === true,
        isGoogleSignIn: isGoogleSignInToken(decoded),
        isAdmin: adminStatus.isAdmin,
        adminRole: adminStatus.adminRole,
        isStudentRegistered: studentMeta.isStudentRegistered,
        rollNumber: studentMeta.rollNumber,
        fullName: studentMeta.fullName,
        department: studentMeta.department,
        academicYear: studentMeta.academicYear,
        enrollmentStatus: studentMeta.enrollmentStatus,
        verificationStatus: studentMeta.verificationStatus,
        allowedCollegeDomain: '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Token verification failed.';
      console.error('POST /api/auth/verify error:', msg);
      res.status(401).json({
        error: `Invalid or expired Firebase authentication token (${msg}).`,
      });
    }
  });

  // Pre-signup non-PII check to confirm a Student ID / Roll Number is active and unclaimed
  app.post('/api/auth/check-roll-for-signup', (req: Request, res: Response) => {
    const rollNumber = normalizeRoll((req.body as { rollNumber?: unknown })?.rollNumber);
    if (!ROLL_NUMBER_REGEX.test(rollNumber)) {
      res.status(400).json({
        allowed: false,
        error:
          'Invalid Student ID / Roll Number. Use 3–20 uppercase letters, digits, or hyphens.',
      });
      return;
    }

    const directory = readStudentDirectory();
    const existing = directory[rollNumber];
    if (existing) {
      if (existing.enrollmentStatus !== 'Active') {
        res.status(403).json({
          allowed: false,
          error: `Student ID ${rollNumber} is currently marked as ${existing.enrollmentStatus} and cannot register.`,
        });
        return;
      }
      if (existing.registeredAccount && existing.uid) {
        res.status(409).json({
          allowed: false,
          error: `Student ID ${rollNumber} is already registered to a student portal account. Please sign in instead.`,
        });
        return;
      }
    }

    res.json({ allowed: true });
  });

  // Sync a newly registered or authenticated student's Roll Number <-> UID mapping (requires valid Firebase ID token)
  app.post('/api/auth/sync-student-account', async (req: Request, res: Response) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication token is empty.' });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email) {
        res.status(400).json({ error: 'Account email is missing.' });
        return;
      }

      const body = req.body as {
        rollNumber?: unknown;
        fullName?: unknown;
        department?: unknown;
        academicYear?: unknown;
        authProvider?: unknown;
      };
      const rollNumber = normalizeRoll(body?.rollNumber);
      if (!ROLL_NUMBER_REGEX.test(rollNumber)) {
        res.status(400).json({
          error:
            'Invalid Student ID / Roll Number. Use 3–20 uppercase letters, digits, or hyphens.',
        });
        return;
      }

      const fullName =
        typeof body?.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim().slice(0, 100)
          : decoded.name || decoded.email.split('@')[0] || 'VVITU Student';

      const department =
        typeof body?.department === 'string' && body.department.trim().length >= 2
          ? body.department.trim().slice(0, 100)
          : '';

      const allowedYears = new Set([
        '1st Year',
        '2nd Year',
        '3rd Year',
        '4th Year',
        'Postgraduate',
      ]);
      const academicYear =
        typeof body?.academicYear === 'string' && allowedYears.has(body.academicYear)
          ? body.academicYear
          : '';

      const normalizedEmail = decoded.email.trim().toLowerCase();
      const directory = readStudentDirectory();
      const existingByRoll = directory[rollNumber];

      if (
        existingByRoll &&
        existingByRoll.registeredAccount &&
        existingByRoll.uid &&
        existingByRoll.uid !== decoded.uid
      ) {
        res.status(409).json({
          error: `Student ID ${rollNumber} is already registered to another student account.`,
        });
        return;
      }

      // Link one email and one Student ID per student account (prevent cross-roll reuse)
      const conflictingEmailEntry = Object.values(directory).find(
        (entry) =>
          entry.registeredAccount &&
          entry.rollNumber !== rollNumber &&
          (entry.uid === decoded.uid || entry.email.toLowerCase() === normalizedEmail),
      );
      if (conflictingEmailEntry) {
        res.status(409).json({
          error: `This email account is already linked to Student ID ${conflictingEmailEntry.rollNumber}.`,
        });
        return;
      }

      if (existingByRoll && existingByRoll.enrollmentStatus !== 'Active') {
        res.status(403).json({
          error: `Student ID ${rollNumber} is marked as ${existingByRoll.enrollmentStatus} and cannot access the portal.`,
        });
        return;
      }

      const nextVerificationStatus =
        existingByRoll?.verificationStatus || 'Pending Admin Verification';

      directory[rollNumber] = {
        rollNumber,
        email: normalizedEmail,
        fullName,
        ...(department || existingByRoll?.department
          ? { department: department || existingByRoll?.department }
          : {}),
        ...(academicYear || existingByRoll?.academicYear
          ? { academicYear: academicYear || existingByRoll?.academicYear }
          : {}),
        enrollmentStatus: existingByRoll?.enrollmentStatus || 'Active',
        verificationStatus: nextVerificationStatus,
        uid: decoded.uid,
        authProvider: body?.authProvider === 'password' ? 'password' : 'google',
        registeredAccount: true,
        updatedAt: new Date().toISOString(),
      };

      writeStudentDirectory(directory);
      res.json({
        ok: true,
        rollNumber,
        enrollmentStatus: directory[rollNumber].enrollmentStatus,
        verificationStatus: nextVerificationStatus,
      });
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  });

  // Option 1: Student ID + Password authentication (verifies active registration & password via Firebase Auth without leaking emails)
  app.post('/api/auth/student-id-login', async (req: Request, res: Response) => {
    const body = req.body as { rollNumber?: unknown; password?: unknown };
    const rollNumber = normalizeRoll(body?.rollNumber);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!ROLL_NUMBER_REGEX.test(rollNumber)) {
      res.status(400).json({
        error:
          'Invalid Student ID / Roll Number format. Use 3–20 uppercase letters, numbers, or hyphens.',
      });
      return;
    }

    if (!password) {
      res.status(400).json({ error: 'Please enter your password.' });
      return;
    }

    if (!firebaseApiKey) {
      res.status(500).json({ error: 'Firebase API key is not configured.' });
      return;
    }

    const directory = readStudentDirectory();
    const entry = directory[rollNumber];

    if (!entry) {
      res.status(404).json({
        error: `Student ID ${rollNumber} is not registered. Please create a student account or Continue with Google first.`,
      });
      return;
    }

    if (entry.enrollmentStatus !== 'Active') {
      res.status(403).json({
        error: `Student ID ${rollNumber} is currently ${entry.enrollmentStatus} and not active. Contact the VVITU Registrar.`,
      });
      return;
    }

    if (!entry.registeredAccount || !entry.uid) {
      res.status(403).json({
        error: `Student ID ${rollNumber} has not completed student portal registration yet. Please Create Student Account or Continue with Google first.`,
      });
      return;
    }

    try {
      const fbResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: entry.email,
            password,
            returnSecureToken: true,
          }),
        },
      );

      const fbJson = (await fbResp.json()) as {
        idToken?: string;
        email?: string;
        error?: { message?: string };
      };

      if (!fbResp.ok || !fbJson.idToken) {
        const fbCode = fbJson.error?.message || 'INVALID_LOGIN_CREDENTIALS';
        if (fbCode.includes('OPERATION_NOT_ALLOWED') || fbCode.includes('ADMIN_ONLY_OPERATION')) {
          res.status(400).json({
            error:
              'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password). Enable it in Firebase Console or use Continue with Google.',
          });
          return;
        }
        if (fbCode.includes('USER_DISABLED')) {
          res.status(403).json({
            error: 'This student account has been disabled by the administrator.',
          });
          return;
        }
        if (fbCode.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) {
          res.status(429).json({
            error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
          });
          return;
        }
        res.status(401).json({
          error:
            entry.authProvider === 'google'
              ? `Incorrect password for Student ID ${rollNumber}. If you registered via Google, sign in with Continue with Google or set a password in your Student Profile.`
              : `Incorrect password for Student ID ${rollNumber}. Please check your password and try again.`,
        });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(fbJson.idToken);

      res.json({
        email: entry.email,
        rollNumber,
        emailVerified: decoded.email_verified === true,
      });
    } catch {
      res.status(502).json({
        error: 'Unable to reach Firebase Authentication service. Please try again.',
      });
    }
  });

  // Admin-only Student Registry sync so active/graduated/suspended statuses are reflected on login
  app.post(
    '/api/admin/sync-student-directory',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      if (!user || !rawToken) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const { isAdmin } = await verifyAdminAuthorization(user, rawToken);
      if (!isAdmin) {
        res.status(403).json({ error: 'Administrator privileges required.' });
        return;
      }

      const body = req.body as {
        students?: Array<{
          rollNumber?: unknown;
          email?: unknown;
          fullName?: unknown;
          enrollmentStatus?: unknown;
        }>;
      };

      if (!Array.isArray(body?.students)) {
        res.status(400).json({ error: 'Invalid students list.' });
        return;
      }

      const directory = readStudentDirectory();
      for (const item of body.students.slice(0, 1000)) {
        const rollNumber = normalizeRoll(item?.rollNumber);
        if (!ROLL_NUMBER_REGEX.test(rollNumber)) continue;

        const email =
          typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
        const fullName =
          typeof item?.fullName === 'string' ? item.fullName.trim().slice(0, 100) : '';
        const status: EnrollmentStatus =
          item?.enrollmentStatus === 'Graduated' || item?.enrollmentStatus === 'Suspended'
            ? item.enrollmentStatus
            : 'Active';

        const prev = directory[rollNumber];
        directory[rollNumber] = {
          rollNumber,
          email: prev?.registeredAccount && prev.email ? prev.email : email,
          fullName: fullName || prev?.fullName || '',
          enrollmentStatus: status,
          uid: prev?.uid,
          authProvider: prev?.authProvider,
          registeredAccount: Boolean(prev?.registeredAccount),
          updatedAt: new Date().toISOString(),
        };
      }

      writeStudentDirectory(directory);
      res.json({ ok: true, count: Object.keys(directory).length });
    },
  );

  // Protected server-side Admin authorization check
  app.get(
    '/api/auth/admin-check',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      if (!user || !rawToken) {
        res.status(401).json({ authorized: false, error: 'Authentication required.' });
        return;
      }

      const { isAdmin, adminRole } = await verifyAdminAuthorization(user, rawToken);
      if (!isAdmin) {
        res.status(403).json({
          authorized: false,
          error: 'Administrator privileges required.',
        });
        return;
      }

      res.json({
        authorized: true,
        uid: user.uid,
        email: user.email || '',
        adminRole,
      });
    },
  );

  // Student ID card upload (JPG, JPEG, PNG only)
  app.post(
    '/api/uploads/id-card',
    requireFirebaseAuth,
    handleMulterSingle('idCard'),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const file = req.file;

      if (!user) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Please select an ID card image file to upload.' });
        return;
      }

      const detected = detectImageType(file.buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Unsupported file format. Please upload a valid JPG, JPEG, or PNG image.',
        });
        return;
      }

      const fileId = crypto.randomUUID();
      const safeImagePath = resolveInsideDir(UPLOAD_DIR, `${fileId}.${detected.ext}`);
      const safeMetaPath = resolveInsideDir(UPLOAD_DIR, `${fileId}.json`);

      const metadata: UploadMetadata = {
        fileId,
        category: 'id-card',
        ext: detected.ext,
        mimeType: detected.mimeType,
        ownerUid: user.uid,
        ownerEmail: (user.email || '').toLowerCase(),
        originalName: path.basename(file.originalname || 'id-card').slice(0, 100),
        size: file.buffer.length,
        createdAt: new Date().toISOString(),
      };

      fs.writeFileSync(safeImagePath, file.buffer);
      fs.writeFileSync(safeMetaPath, JSON.stringify(metadata, null, 2), 'utf8');

      res.status(201).json({
        fileId,
        url: `/api/uploads/id-card/${fileId}`,
        mimeType: detected.mimeType,
        size: file.buffer.length,
      });
    },
  );

  // Protected Student ID card retrieval (Owner student or Authorized Admin only)
  app.get(
    '/api/uploads/id-card/:fileId',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      const rawFileId = req.params.fileId;
      const fileId = Array.isArray(rawFileId) ? rawFileId[0] : rawFileId;

      if (!user || !rawToken) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      if (!fileId || !UUID_REGEX.test(fileId)) {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      let metaPath: string;
      try {
        metaPath = resolveInsideDir(UPLOAD_DIR, `${fileId}.json`);
      } catch {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'ID card image not found.' });
        return;
      }

      const metadata = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadMetadata;
      const isOwner = metadata.ownerUid === user.uid;
      const { isAdmin } = await verifyAdminAuthorization(user, rawToken);

      if (!isOwner && !isAdmin) {
        res.status(403).json({ error: 'Access denied to this student ID card image.' });
        return;
      }

      const imagePath = resolveInsideDir(UPLOAD_DIR, `${fileId}.${metadata.ext}`);
      if (!fs.existsSync(imagePath)) {
        res.status(404).json({ error: 'ID card image file missing.' });
        return;
      }

      res.setHeader('Content-Type', metadata.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(imagePath);
    },
  );

  // Admin-only Official Student Photograph Upload (JPG, JPEG, PNG)
  app.post(
    '/api/uploads/student-photo',
    requireFirebaseAuth,
    handleMulterSingle('studentPhoto'),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      const file = req.file;

      if (!user || !rawToken) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const { isAdmin } = await verifyAdminAuthorization(user, rawToken);
      if (!isAdmin) {
        res.status(403).json({ error: 'Only authorized Admins can upload official student photos.' });
        return;
      }

      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Please select an official student photo to upload.' });
        return;
      }

      const detected = detectImageType(file.buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Unsupported file format. Please upload a valid JPG, JPEG, or PNG photo.',
        });
        return;
      }

      const fileId = crypto.randomUUID();
      const safeImagePath = resolveInsideDir(STUDENT_PHOTO_DIR, `${fileId}.${detected.ext}`);
      const safeMetaPath = resolveInsideDir(STUDENT_PHOTO_DIR, `${fileId}.json`);

      const metadata: UploadMetadata = {
        fileId,
        category: 'student-photo',
        ext: detected.ext,
        mimeType: detected.mimeType,
        ownerUid: user.uid,
        ownerEmail: (user.email || '').toLowerCase(),
        originalName: path.basename(file.originalname || 'student-photo').slice(0, 100),
        size: file.buffer.length,
        createdAt: new Date().toISOString(),
      };

      fs.writeFileSync(safeImagePath, file.buffer);
      fs.writeFileSync(safeMetaPath, JSON.stringify(metadata, null, 2), 'utf8');

      res.status(201).json({
        fileId,
        url: `/api/uploads/student-photo/${fileId}`,
        mimeType: detected.mimeType,
        size: file.buffer.length,
      });
    },
  );

  // Protected Official Student Photograph Retrieval (Admin-only)
  app.get(
    '/api/uploads/student-photo/:fileId',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      const rawFileId = req.params.fileId;
      const fileId = Array.isArray(rawFileId) ? rawFileId[0] : rawFileId;

      if (!user || !rawToken) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const { isAdmin } = await verifyAdminAuthorization(user, rawToken);
      if (!isAdmin) {
        res.status(403).json({ error: 'Access denied. Official student records are restricted to Admins.' });
        return;
      }

      if (!fileId || !UUID_REGEX.test(fileId)) {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      let metaPath: string;
      try {
        metaPath = resolveInsideDir(STUDENT_PHOTO_DIR, `${fileId}.json`);
      } catch {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Official student photograph not found.' });
        return;
      }

      const metadata = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadMetadata;
      const imagePath = resolveInsideDir(STUDENT_PHOTO_DIR, `${fileId}.${metadata.ext}`);
      if (!fs.existsSync(imagePath)) {
        res.status(404).json({ error: 'Official student photograph file missing.' });
        return;
      }

      res.setHeader('Content-Type', metadata.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(imagePath);
    },
  );

  // Student Profile Portrait Photo Upload (Authenticated student uploads their own portrait for ID card)
  app.post(
    '/api/uploads/profile-photo',
    requireFirebaseAuth,
    handleMulterSingle('profilePhoto'),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const file = req.file;

      if (!user) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Please select a portrait photo to upload.' });
        return;
      }

      const detected = detectImageType(file.buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Unsupported file format. Please upload a valid JPG, JPEG, or PNG photo.',
        });
        return;
      }

      const fileId = crypto.randomUUID();
      const safeImagePath = resolveInsideDir(PROFILE_PHOTO_DIR, `${fileId}.${detected.ext}`);
      const safeMetaPath = resolveInsideDir(PROFILE_PHOTO_DIR, `${fileId}.json`);

      const metadata: UploadMetadata = {
        fileId,
        category: 'profile-photo',
        ext: detected.ext,
        mimeType: detected.mimeType,
        ownerUid: user.uid,
        ownerEmail: (user.email || '').toLowerCase(),
        originalName: path.basename(file.originalname || 'profile-photo').slice(0, 100),
        size: file.buffer.length,
        createdAt: new Date().toISOString(),
      };

      fs.writeFileSync(safeImagePath, file.buffer);
      fs.writeFileSync(safeMetaPath, JSON.stringify(metadata, null, 2), 'utf8');

      res.status(201).json({
        fileId,
        url: `/api/uploads/profile-photo/${fileId}`,
        mimeType: detected.mimeType,
        size: file.buffer.length,
      });
    },
  );

  // Protected Student Profile Portrait Photo Retrieval (Owner student or Authorized Admin only)
  app.get(
    '/api/uploads/profile-photo/:fileId',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser;
      const rawToken = req.rawToken;
      const rawFileId = req.params.fileId;
      const fileId = Array.isArray(rawFileId) ? rawFileId[0] : rawFileId;

      if (!user || !rawToken) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      if (!fileId || !UUID_REGEX.test(fileId)) {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      let metaPath: string;
      try {
        metaPath = resolveInsideDir(PROFILE_PHOTO_DIR, `${fileId}.json`);
      } catch {
        res.status(400).json({ error: 'Invalid file identifier.' });
        return;
      }

      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Student portrait photo not found.' });
        return;
      }

      const metadata = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadMetadata;
      const isOwner = metadata.ownerUid === user.uid;
      const { isAdmin } = await verifyAdminAuthorization(user, rawToken);

      if (!isOwner && !isAdmin) {
        res.status(403).json({ error: 'Access denied to this student portrait photograph.' });
        return;
      }

      const imagePath = resolveInsideDir(PROFILE_PHOTO_DIR, `${fileId}.${metadata.ext}`);
      if (!fs.existsSync(imagePath)) {
        res.status(404).json({ error: 'Student portrait photo file missing.' });
        return;
      }

      res.setHeader('Content-Type', metadata.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(imagePath);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Student ID Verification System server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
