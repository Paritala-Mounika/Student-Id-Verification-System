import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import {
  extractFirebaseErrorCode,
  formatFirebaseAuthError,
  isPortalSessionVerified,
  isValidRollNumberFormat,
  normalizeRollNumber,
  useAuth,
} from '../context/AuthContext';
import {
  ACADEMIC_YEARS,
  DEPARTMENTS,
  VALIDATION_RULES,
  type AcademicYear,
} from '../types/verification';
import type { PortalPage } from './Navbar';

export type LoginRole = 'student' | 'admin';
type AuthViewMode = 'signin' | 'signup' | 'forgot';

interface AuthScreenProps {
  initialRole: LoginRole;
  onAuthenticated: (targetPage: PortalPage) => void;
}

function GoogleGlyph() {
  return (
    <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

const VVIT_CAMPUS_PHOTO =
  '/assets/aistudio/WhatsApp_Image_2026-11-28_at_9.00.24_AM_985d0228.jpeg';

function AuthBackdrop({
  variant = 'login',
  children,
}: {
  variant?: 'login' | 'registration';
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#1E1B4B]">
      <img
        src={VVIT_CAMPUS_PHOTO}
        alt="VVIT University Campus Building"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className={
          variant === 'registration'
            ? 'absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,240,229,0.72)_0%,transparent_48%),radial-gradient(circle_at_bottom_right,rgba(252,234,243,0.72)_0%,transparent_52%),linear-gradient(135deg,rgba(109,90,230,0.76)_0%,rgba(37,99,235,0.68)_50%,rgba(244,114,182,0.72)_100%)]'
            : 'absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(252,234,243,0.45)_0%,transparent_46%),radial-gradient(circle_at_bottom_right,rgba(234,241,255,0.42)_0%,transparent_50%),linear-gradient(135deg,rgba(81,70,216,0.76)_0%,rgba(37,99,235,0.68)_48%,rgba(217,79,145,0.74)_100%)]'
        }
      />
      <div className="relative z-10 w-full flex flex-col items-center justify-center">
        {children}
        <p className="mt-4 px-3.5 py-1.5 rounded-xl bg-[#1E1B4B]/65 backdrop-blur-xs border border-white/20 text-[11px] font-medium text-white/95 text-center shadow-sm">
          Vasireddy Venkatadri International Technological University · Nambur, Guntur, A.P.
        </p>
      </div>
    </div>
  );
}

export function AuthScreen({ initialRole, onAuthenticated }: AuthScreenProps) {
  const {
    user,
    isAdmin,
    checkingAdmin,
    studentAccount,
    checkingStudent,
    allowedCollegeDomain,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signInWithEmail,
    signInWithStudentId,
    signUpStudentWithEmail,
    registerCurrentGoogleStudent,
    sendResetPassword,
    resendVerificationEmail,
    reloadCurrentUser,
    logout,
  } = useAuth();

  const [role, setRole] = useState<LoginRole>(initialRole);
  const [mode, setMode] = useState<AuthViewMode>('signin');

  // Form inputs
  const [rollNumber, setRollNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [customDepartment, setCustomDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>('1st Year');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Registration state for newly Google-authenticated students
  const [googleRegRoll, setGoogleRegRoll] = useState('');
  const [googleRegName, setGoogleRegName] = useState('');
  const [googleRegDept, setGoogleRegDept] = useState(DEPARTMENTS[0]);
  const [googleRegCustomDept, setGoogleRegCustomDept] = useState('');
  const [googleRegYear, setGoogleRegYear] = useState<AcademicYear>('1st Year');
  const [regLoading, setRegLoading] = useState(false);

  // Feedback & loading
  const [googleLoading, setGoogleLoading] = useState(false);
  const [redirectLoading, setRedirectLoading] = useState(false);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const displayedError = errorMsg || authError;

  useEffect(() => {
    if (user?.displayName && !googleRegName) {
      setGoogleRegName(user.displayName);
    }
  }, [user, googleRegName]);

  const handleRoleSwitch = (nextRole: LoginRole) => {
    setRole(nextRole);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowRedirectFallback(false);
    clearAuthError();
    if (nextRole === 'admin' && mode === 'signup') {
      setMode('signin');
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowRedirectFallback(false);
    clearAuthError();
    setGoogleLoading(true);
    try {
      const result = await signInWithGoogle();
      if (role === 'admin') {
        if (result.isAdmin) {
          onAuthenticated('admin');
        } else {
          setErrorMsg(
            `Signed in as ${result.user.email}, which does not have pre-authorized Administrator privileges. Selecting Admin Login does not grant admin access.`,
          );
        }
      } else if (result.isStudentRegistered) {
        onAuthenticated('student');
      } else {
        setGoogleRegName(result.user.displayName || '');
      }
    } catch (err) {
      const code = extractFirebaseErrorCode(err);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setShowRedirectFallback(true);
      }
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleRedirectLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();
    setRedirectLoading(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
      setRedirectLoading(false);
    }
  };

  const handleStudentIdSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();

    const normalizedRoll = normalizeRollNumber(rollNumber);
    if (!isValidRollNumberFormat(normalizedRoll)) {
      setErrorMsg(
        'Invalid Student ID / Roll Number. Enter 3–20 uppercase letters, digits, or hyphens (e.g. CS2024-001).',
      );
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setEmailLoading(true);
    try {
      const result = await signInWithStudentId(normalizedRoll, password);
      if (!isPortalSessionVerified(result.user)) {
        setSuccessMsg(
          'Please verify your email address before accessing the Student Dashboard. Check your inbox for the verification link.',
        );
        return;
      }

      if (result.isStudentRegistered) {
        onAuthenticated('student');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleAdminEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid admin email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setEmailLoading(true);
    try {
      const result = await signInWithEmail(trimmedEmail, password);
      if (!result.user.emailVerified) {
        setSuccessMsg(
          'Please verify your email address before accessing the portal. Check your inbox for the verification link.',
        );
        return;
      }

      if (result.isAdmin) {
        onAuthenticated('admin');
      } else {
        setErrorMsg(
          `Signed in as ${result.user.email}, which does not have pre-authorized Administrator privileges.`,
        );
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleStudentSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'student') return;

    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();

    const normalizedRoll = normalizeRollNumber(rollNumber);
    const trimmedName = fullName.trim();
    const resolvedDept =
      department === '__custom__' ? customDepartment.trim() : department.trim();
    const trimmedEmail = email.trim();

    if (!isValidRollNumberFormat(normalizedRoll)) {
      setErrorMsg(
        'Student ID / Roll Number must be 3–20 characters using uppercase letters, digits, or hyphens (e.g. CS2024-001).',
      );
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setErrorMsg('Please enter your full name (2–100 characters).');
      return;
    }
    if (resolvedDept.length < 2 || resolvedDept.length > 100) {
      setErrorMsg('Please select or enter your department (2–100 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid college or personal email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter them carefully.');
      return;
    }

    setEmailLoading(true);
    try {
      await signUpStudentWithEmail(
        normalizedRoll,
        trimmedName,
        resolvedDept,
        academicYear,
        trimmedEmail,
        password,
      );
      setSuccessMsg(
        `Account created for Student ID ${normalizedRoll} (Pending Admin Verification)! A verification link has been sent to ${trimmedEmail}. Verify your email to open your dashboard.`,
      );
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleCompleteGoogleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();

    const normalizedRoll = normalizeRollNumber(googleRegRoll);
    const trimmedName = googleRegName.trim();
    const resolvedDept =
      googleRegDept === '__custom__'
        ? googleRegCustomDept.trim()
        : googleRegDept.trim();

    if (!isValidRollNumberFormat(normalizedRoll)) {
      setErrorMsg(
        'Student ID / Roll Number must be 3–20 characters using uppercase letters, digits, or hyphens (e.g. CS2024-001).',
      );
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setErrorMsg('Please enter your full name (2–100 characters).');
      return;
    }
    if (resolvedDept.length < 2 || resolvedDept.length > 100) {
      setErrorMsg('Please select or enter your academic department (2–100 characters).');
      return;
    }

    setRegLoading(true);
    try {
      await registerCurrentGoogleStudent(
        normalizedRoll,
        trimmedName,
        resolvedDept,
        googleRegYear,
      );
      onAuthenticated('student');
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setRegLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter your college email address to receive a reset link.');
      return;
    }

    setEmailLoading(true);
    try {
      await sendResetPassword(trimmedEmail);
      setSuccessMsg(
        `Password reset instructions have been sent to ${trimmedEmail}. Check your inbox and spam folder.`,
      );
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setVerifyLoading(true);
    try {
      const refreshed = await reloadCurrentUser();
      const verifiedForRole =
        role === 'admin'
          ? Boolean(refreshed?.user.emailVerified)
          : isPortalSessionVerified(refreshed?.user);
      if (refreshed && verifiedForRole) {
        if (role === 'admin') {
          if (refreshed.isAdmin) {
            onAuthenticated('admin');
          } else {
            setErrorMsg(
              'Email verified, but this account does not hold Administrator privileges.',
            );
          }
        } else if (refreshed.isStudentRegistered) {
          onAuthenticated('student');
        }
      } else {
        setErrorMsg(
          'Your email is still unverified. Click the verification link in your inbox and try again.',
        );
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setVerifyLoading(true);
    try {
      await resendVerificationEmail();
      setSuccessMsg('Verification email resent. Please check your inbox.');
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setVerifyLoading(false);
    }
  };

  // Case 1: Signed-in email/password user awaiting email verification
  if (user && !isPortalSessionVerified(user)) {
    return (
      <AuthBackdrop variant="login">
        <div className="w-full max-w-[500px] bg-white/95 backdrop-blur-xs rounded-3xl shadow-2xl border border-white/70 p-7 sm:p-10 animate-fade-up">
          <div className="w-14 h-14 rounded-2xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] text-white flex items-center justify-center mx-auto mb-5 shadow-md shadow-[#5146D8]/25 ring-4 ring-[#F3F4FF]">
            <Mail className="w-7 h-7" />
          </div>
          <h1 className="font-display font-bold text-2xl text-[#1E1B4B] text-center">
            Verify Your Email Address
          </h1>
          <p className="text-sm text-[#5A5680] text-center mt-1.5 mb-6 leading-relaxed">
            We sent an email verification link to{' '}
            <span className="font-semibold text-[#5146D8]">{user.email}</span>. Verify
            your address to unlock portal access.
          </p>

          {displayedError && (
            <div className="mb-4 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
              <span className="break-words">{displayedError}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-[#EAF8F4] border border-[#0F9D78]/35 text-xs text-[#065F46] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleCheckVerified}
              disabled={verifyLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-[#5146D8]/25 transition-all cursor-pointer"
            >
              {verifyLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              I&apos;ve Verified My Email — Continue
            </button>

            <button
              type="button"
              onClick={handleResendVerification}
              disabled={verifyLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F3F4FF] hover:bg-[#E0E2FA]/70 border border-[#5146D8]/30 text-[#5146D8] text-xs font-semibold transition-colors cursor-pointer"
            >
              Resend Verification Email
            </button>

            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2 text-xs font-medium text-[#5A5680] hover:text-[#1E1B4B] transition-colors cursor-pointer"
            >
              Sign Out &amp; Use Another Account
            </button>
          </div>
        </div>
      </AuthBackdrop>
    );
  }

  // Case 2: Signed-in user who is NOT an authorized admin attempting Admin Login
  if (user && isPortalSessionVerified(user) && role === 'admin' && !checkingAdmin && !isAdmin) {
    return (
      <AuthBackdrop variant="login">
        <div className="w-full max-w-[500px] bg-white/95 backdrop-blur-xs rounded-3xl shadow-2xl border border-white/70 p-7 sm:p-10 animate-fade-up">
          <div className="w-14 h-14 rounded-2xl bg-[#FCEFF6] border border-[#D94F91]/40 text-[#D94F91] flex items-center justify-center mx-auto mb-5 ring-4 ring-[#FCEFF6]/60">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="font-display font-bold text-2xl text-[#1E1B4B] text-center">
            Administrator Access Denied
          </h1>
          <p className="text-sm text-[#5A5680] text-center mt-2 mb-6 leading-relaxed">
            You are signed in as{' '}
            <span className="font-semibold text-[#5146D8]">{user.email}</span>, which
            does not hold VVITU Registrar administrator privileges. Selecting Admin Login
            does not grant administrative permissions.
          </p>

          {displayedError && (
            <div className="mb-4 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
              <span className="break-words">{displayedError}</span>
            </div>
          )}

          <div className="space-y-3">
            {studentAccount && (
              <button
                type="button"
                onClick={() => onAuthenticated('student')}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 text-white text-sm font-semibold shadow-sm transition-all cursor-pointer"
              >
                <GraduationCap className="w-4 h-4" />
                Continue to Student Dashboard
              </button>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F3F4FF] hover:bg-[#E0E2FA]/70 border border-[#5146D8]/30 text-[#5146D8] text-xs font-semibold transition-colors cursor-pointer"
            >
              {googleLoading ? 'Switching...' : 'Switch to an Admin Google Account'}
            </button>

            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2 text-xs font-medium text-[#5A5680] hover:text-[#1E1B4B] transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </AuthBackdrop>
    );
  }

  // Case 2b: Loading student profile immediately after Google / Email auth
  if (
    user &&
    isPortalSessionVerified(user) &&
    role === 'student' &&
    checkingStudent &&
    !studentAccount
  ) {
    return (
      <AuthBackdrop variant="login">
        <div className="w-full max-w-[460px] bg-white/95 backdrop-blur-xs rounded-3xl shadow-2xl p-8 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#5146D8] mx-auto mb-4" />
          <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
            Loading Student Profile...
          </h2>
          <p className="text-xs text-[#5A5680] mt-1">
            Checking your registered VVITU account details.
          </p>
        </div>
      </AuthBackdrop>
    );
  }

  // Case 3: Friendly Student Registration flow for newly Google-authenticated students
  if (
    user &&
    isPortalSessionVerified(user) &&
    role === 'student' &&
    !checkingStudent &&
    !studentAccount
  ) {
    return (
      <AuthBackdrop variant="registration">
        <div className="w-full max-w-[540px] bg-white/95 backdrop-blur-xs rounded-3xl shadow-xl shadow-[#1E1B4B]/20 border border-[#FFF0E5] p-7 sm:p-10 animate-fade-up">
          <div className="w-14 h-14 rounded-2xl bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] text-white flex items-center justify-center mx-auto mb-5 shadow-md shadow-[#5146D8]/25 ring-4 ring-[#FFF0E5]">
            <GraduationCap className="w-7 h-7" />
          </div>
          <h1 className="font-display font-bold text-2xl text-[#1E1B4B] text-center">
            Student Registration
          </h1>
          <p className="text-sm text-[#5A5680] text-center mt-2 mb-5 leading-relaxed">
            Welcome! Your Google account is signed in. Enter your details below to create
            your student profile and access the dashboard.
          </p>

          <div className="mb-5 p-3.5 rounded-xl bg-[#FFF0E5] border border-[#E87936]/35 text-xs text-[#9A3412] flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-[#E87936] shrink-0 mt-0.5" />
            <span>
              New accounts start with status{' '}
              <strong>Pending Admin Verification</strong>. Once registered, upload your
              college ID card on the dashboard for Admin review.
            </span>
          </div>

          {displayedError && (
            <div className="mb-4 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
              <span className="break-words">{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleCompleteGoogleRegistration} className="space-y-4">
            <div>
              <label
                htmlFor="googleRegEmail"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Email Address (from Google Account)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#168AAD] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="googleRegEmail"
                  type="email"
                  readOnly
                  value={user.email || ''}
                  className="w-full pl-10 pr-28 py-2.5 text-sm text-[#312E59] bg-[#F3F4FF] border border-[#E0E2FA] rounded-xl focus:outline-none cursor-default"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#065F46] bg-[#EAF8F4] border border-[#0F9D78]/35 px-2 py-0.5 rounded-lg">
                  <CheckCircle2 className="w-3 h-3 text-[#0F9D78]" />
                  Google Auth
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="googleRegRoll"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Student ID / Roll Number
              </label>
              <div className="relative">
                <BadgeCheck className="w-4 h-4 text-[#5146D8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="googleRegRoll"
                  type="text"
                  required
                  maxLength={VALIDATION_RULES.rollNumber.maxLength}
                  value={googleRegRoll}
                  onChange={(e) => setGoogleRegRoll(e.target.value.toUpperCase())}
                  placeholder="e.g. CS2024-001 or 22BQ1A0501"
                  className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="googleRegName"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#D94F91] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="googleRegName"
                  type="text"
                  required
                  maxLength={VALIDATION_RULES.studentName.maxLength}
                  value={googleRegName}
                  onChange={(e) => setGoogleRegName(e.target.value)}
                  placeholder="Enter your full name as on ID card"
                  className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="googleRegDept"
                  className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                >
                  Department
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-[#0F9D78] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="googleRegDept"
                    value={googleRegDept}
                    onChange={(e) => setGoogleRegDept(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                    <option value="__custom__">Other Department...</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="googleRegYear"
                  className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                >
                  Academic Year
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[#E87936] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="googleRegYear"
                    value={googleRegYear}
                    onChange={(e) => setGoogleRegYear(e.target.value as AcademicYear)}
                    className="w-full pl-10 pr-3 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                  >
                    {ACADEMIC_YEARS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {googleRegDept === '__custom__' && (
              <div>
                <label
                  htmlFor="googleRegCustomDept"
                  className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                >
                  Department Name
                </label>
                <input
                  id="googleRegCustomDept"
                  type="text"
                  required
                  maxLength={VALIDATION_RULES.department.maxLength}
                  value={googleRegCustomDept}
                  onChange={(e) => setGoogleRegCustomDept(e.target.value)}
                  placeholder="Enter your academic department"
                  className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={regLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_55%,#0F9D78_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-[#5146D8]/25 transition-all cursor-pointer"
            >
              {regLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              {regLoading
                ? 'Creating Student Profile...'
                : 'Register & Open Student Dashboard'}
            </button>
          </form>

          <div className="mt-4 space-y-2 text-center">
            {isAdmin && (
              <button
                type="button"
                onClick={() => onAuthenticated('admin')}
                className="w-full py-2.5 px-4 rounded-xl bg-[#EAF8F4] hover:bg-[#D4F3E9] border border-[#0F9D78]/35 text-[#065F46] text-xs font-semibold transition-colors cursor-pointer"
              >
                Signed in as Admin — Go to Admin Dashboard
              </button>
            )}

            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2 text-xs font-medium text-[#5A5680] hover:text-[#1E1B4B] transition-colors cursor-pointer"
            >
              Sign Out &amp; Use Another Account
            </button>
          </div>
        </div>
      </AuthBackdrop>
    );
  }

  // Case 4: Standard Full-Screen Login / Signup / Forgot Password View
  const isStudentSignupView = role === 'student' && mode === 'signup';
  return (
    <AuthBackdrop variant={isStudentSignupView ? 'registration' : 'login'}>
      <div className="w-full max-w-[500px] bg-white/95 backdrop-blur-xs rounded-3xl shadow-xl shadow-[#1E1B4B]/20 border border-white/80 p-7 sm:p-10 transition-all animate-fade-up">
        {/* Top Icon + Heading */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] text-white flex items-center justify-center mx-auto mb-4 shadow-md shadow-[#5146D8]/25 ring-4 ring-[#EDEBFF]">
            <ShieldCheck className="w-7 h-7 text-white" />
          </div>
          <h1 className="font-display font-bold text-xl sm:text-2xl text-[#1E1B4B] tracking-tight">
            VVITU – Student ID Verification System
          </h1>
          <p className="text-sm font-semibold bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] bg-clip-text text-transparent mt-1">
            Secure Campus Identity Verification Portal
          </p>
          <p className="text-xs text-[#5A5680] mt-1">
            Vasireddy Venkatadri International Technological University
          </p>
        </div>

        {/* Role-Based Login Tabs */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#EDEBFF] border border-[#D8DAFA] rounded-2xl mb-6"
          role="tablist"
          aria-label="Login role selection"
        >
          <button
            type="button"
            role="tab"
            aria-selected={role === 'student'}
            onClick={() => handleRoleSwitch('student')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              role === 'student'
                ? 'bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_100%)] text-white shadow-sm'
                : 'text-[#312E59] hover:text-[#5146D8]'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            Student Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={role === 'admin'}
            onClick={() => handleRoleSwitch('admin')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              role === 'admin'
                ? 'bg-[linear-gradient(135deg,#2563EB_0%,#0F9D78_100%)] text-white shadow-sm'
                : 'text-[#312E59] hover:text-[#2563EB]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Admin Login
          </button>
        </div>

        {role === 'student' && (
          <div
            className={`mb-5 px-3.5 py-2.5 rounded-xl border text-xs font-medium text-center ${
              isStudentSignupView
                ? 'bg-[#FFF0E5] border-[#E87936]/30 text-[#9A3412]'
                : 'bg-[#E3F5F3] border-[#0F9D78]/30 text-[#065F46]'
            }`}
          >
            {isStudentSignupView
              ? 'Register with your official college Gmail or personal Gmail account.'
              : 'Both official college Gmail and personal Gmail accounts are supported.'}
          </div>
        )}

        {/* Error / Success Alerts */}
        {displayedError && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
              <span className="leading-relaxed break-words">{displayedError}</span>
            </div>
            {showRedirectFallback && (
              <div className="pl-6">
                <button
                  type="button"
                  onClick={handleGoogleRedirectLogin}
                  disabled={redirectLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FCEFF6] border border-[#D94F91]/40 text-[#9F1239] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {redirectLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {redirectLoading
                    ? 'Redirecting to Google...'
                    : 'Popup Blocked? Try Google Redirect Sign-In'}
                </button>
              </div>
            )}
          </div>
        )}

        {successMsg && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#EAF8F4] border border-[#0F9D78]/35 text-xs text-[#065F46] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
            <span className="leading-relaxed">{successMsg}</span>
          </div>
        )}

        {mode === 'forgot' ? (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div>
              <h2 className="font-display font-bold text-base text-[#1E1B4B] mb-1">
                Reset Your Password
              </h2>
              <p className="text-xs text-[#5A5680]">
                Enter your registered college or personal email address to receive a
                password reset link.
              </p>
            </div>

            <div>
              <label
                htmlFor="resetEmail"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#168AAD] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="resetEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@vvit.net or name@gmail.com"
                  className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={emailLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-[#5146D8]/25 transition-all cursor-pointer"
            >
              {emailLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              {emailLoading ? 'Sending Reset Link...' : 'Send Password Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#5146D8] hover:text-[#168AAD] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </form>
        ) : role === 'student' ? (
          <>
            {mode === 'signin' ? (
              <>
                {/* Student Option 1: Student ID + Password */}
                <form onSubmit={handleStudentIdSignIn} className="space-y-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5146D8]">
                    <span>Option 1 · Student ID &amp; Password</span>
                    <span className="text-[#6C63A8] normal-case font-medium">
                      Active Students Only
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="loginStudentId"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Student ID / Roll Number
                    </label>
                    <div className="relative">
                      <BadgeCheck className="w-4 h-4 text-[#5146D8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="loginStudentId"
                        type="text"
                        autoComplete="username"
                        required
                        maxLength={VALIDATION_RULES.rollNumber.maxLength}
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                        placeholder="e.g. CS2024-001 or 20456789"
                        className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="studentLoginPassword"
                        className="block text-xs font-semibold text-[#1E1B4B]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setErrorMsg(null);
                          setSuccessMsg(null);
                        }}
                        className="text-xs font-semibold text-[#D94F91] hover:text-[#5146D8] cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#6C63A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="studentLoginPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-11 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6C63A8] hover:text-[#5146D8] cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={emailLoading || googleLoading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-[#5146D8]/25 transition-all cursor-pointer"
                  >
                    {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {emailLoading ? 'Verifying Student ID...' : 'Sign In with Student ID'}
                  </button>
                </form>

                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-[#E0E2FA]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-[#5A5680] font-medium">
                      or Option 2 · College or Personal Google Account
                    </span>
                  </div>
                </div>

                {/* Student Option 2: Continue with Google */}
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={
                    googleLoading ||
                    redirectLoading ||
                    emailLoading ||
                    checkingStudent ||
                    checkingAdmin
                  }
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-[#F3F4FF] border border-[#E0E2FA] hover:border-[#5146D8]/45 text-[#1E1B4B] text-sm font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {googleLoading || checkingStudent || checkingAdmin ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#5146D8]" />
                  ) : (
                    <GoogleGlyph />
                  )}
                  {googleLoading || checkingStudent || checkingAdmin
                    ? 'Authenticating with Google...'
                    : 'Continue with Google'}
                </button>
              </>
            ) : (
              /* Student Account Creation Form */
              <>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={
                    googleLoading ||
                    redirectLoading ||
                    emailLoading ||
                    checkingStudent ||
                    checkingAdmin
                  }
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-[#F3F4FF] border border-[#E0E2FA] hover:border-[#5146D8]/45 text-[#1E1B4B] text-sm font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {googleLoading || checkingStudent || checkingAdmin ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#5146D8]" />
                  ) : (
                    <GoogleGlyph />
                  )}
                  {googleLoading || checkingStudent || checkingAdmin
                    ? 'Authenticating with Google...'
                    : 'Continue with Google'}
                </button>

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-[#E0E2FA]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-[#5A5680] font-medium">
                      or register with Student ID &amp; email
                    </span>
                  </div>
                </div>

                <form onSubmit={handleStudentSignUp} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="signupRollNumber"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Student ID / Roll Number
                    </label>
                    <div className="relative">
                      <BadgeCheck className="w-4 h-4 text-[#5146D8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signupRollNumber"
                        type="text"
                        required
                        maxLength={VALIDATION_RULES.rollNumber.maxLength}
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                        placeholder="e.g. CS2024-001"
                        className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signupName"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#D94F91] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signupName"
                        type="text"
                        required
                        maxLength={VALIDATION_RULES.studentName.maxLength}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name as on ID card"
                        className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="signupDepartment"
                        className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                      >
                        Department
                      </label>
                      <select
                        id="signupDepartment"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      >
                        {DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                        <option value="__custom__">Other Department...</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="signupAcademicYear"
                        className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                      >
                        Academic Year
                      </label>
                      <select
                        id="signupAcademicYear"
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value as AcademicYear)}
                        className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      >
                        {ACADEMIC_YEARS.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {department === '__custom__' && (
                    <div>
                      <label
                        htmlFor="signupCustomDept"
                        className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                      >
                        Department Name
                      </label>
                      <input
                        id="signupCustomDept"
                        type="text"
                        required
                        maxLength={VALIDATION_RULES.department.maxLength}
                        value={customDepartment}
                        onChange={(e) => setCustomDepartment(e.target.value)}
                        placeholder="Enter your academic department"
                        className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="signupEmail"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Email Address (College or Personal Gmail)
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#168AAD] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signupEmail"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@vvit.net or name@gmail.com"
                        className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signupPassword"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#6C63A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signupPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-10 pr-11 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6C63A8] hover:text-[#5146D8] cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signupConfirmPassword"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#E87936] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signupConfirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full pl-10 pr-11 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6C63A8] hover:text-[#5146D8] cursor-pointer"
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={emailLoading || googleLoading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#D94F91_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-[#5146D8]/25 transition-all cursor-pointer"
                  >
                    {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {emailLoading ? 'Creating Account...' : 'Create Student Account'}
                  </button>
                </form>
              </>
            )}

            <div className="mt-6 pt-5 border-t border-[#E0E2FA] text-center text-xs text-[#5A5680]">
              {mode === 'signin' ? (
                <span>
                  New student?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className="font-semibold text-[#5146D8] hover:text-[#D94F91] cursor-pointer"
                  >
                    Create Student Account
                  </button>
                </span>
              ) : (
                <span>
                  Already have a student account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className="font-semibold text-[#5146D8] hover:text-[#D94F91] cursor-pointer"
                  >
                    Sign in instead
                  </button>
                </span>
              )}
            </div>
          </>
        ) : (
          /* Preserved Separate Admin Login (Google + College Email/Password) */
          <>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={
                googleLoading ||
                redirectLoading ||
                emailLoading ||
                checkingStudent ||
                checkingAdmin
              }
              className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-[#EAF8F4] border border-[#E0E2FA] hover:border-[#0F9D78]/45 text-[#1E1B4B] text-sm font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              {googleLoading || checkingStudent || checkingAdmin ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0F9D78]" />
              ) : (
                <GoogleGlyph />
              )}
              {googleLoading || checkingStudent || checkingAdmin
                ? 'Authenticating with Google...'
                : 'Sign in with Google (Admin)'}
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-[#E0E2FA]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-[#5A5680] font-medium">
                  or continue with college email
                </span>
              </div>
            </div>

            <form onSubmit={handleAdminEmailSignIn} className="space-y-4">
              <div>
                <label
                  htmlFor="loginEmail"
                  className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                >
                  College Email ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#168AAD] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="loginEmail"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      allowedCollegeDomain
                        ? `name@${allowedCollegeDomain}`
                        : 'registrar@vvit.net'
                    }
                    className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="loginPassword"
                    className="block text-xs font-semibold text-[#1E1B4B]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className="text-xs font-semibold text-[#168AAD] hover:text-[#0F9D78] cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#0F9D78] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="loginPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-11 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/70 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6C63A8] hover:text-[#168AAD] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={emailLoading || googleLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[linear-gradient(135deg,#168AAD_0%,#0F9D78_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-[#168AAD]/25 transition-all cursor-pointer"
              >
                {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {emailLoading ? 'Signing In...' : 'Sign In as Admin'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#E0E2FA] text-center text-xs text-[#5A5680]">
              <span>
                Admin accounts are provisioned exclusively through the VVITU Registrar
                Office. Public admin registration is disabled.
              </span>
            </div>
          </>
        )}
      </div>
    </AuthBackdrop>
  );
}
