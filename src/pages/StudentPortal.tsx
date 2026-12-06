import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  History,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  formatFirebaseAuthError,
  isGoogleAuthenticatedUser,
  isPortalSessionVerified,
  isValidRollNumberFormat,
  normalizeRollNumber,
  useAuth,
} from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ACADEMIC_YEARS,
  DEPARTMENTS,
  VALIDATION_RULES,
  type AcademicYear,
  type AccountVerificationStatus,
  type IdSubmission,
  type VerificationRecord,
} from '../types/verification';
import type { PortalPage } from '../components/Navbar';
import { StatusBadge } from '../components/StatusBadge';
import { ProtectedIdImage } from '../components/ProtectedIdImage';
import { AuthScreen } from '../components/AuthScreen';
import { StudentIdCard } from '../components/StudentIdCard';

type StudentSection =
  | 'dashboard'
  | 'id-card'
  | 'submit'
  | 'submissions'
  | 'status'
  | 'profile';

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

function isSupportedIdImage(file: File): boolean {
  const allowedMime = ['image/jpeg', 'image/jpg', 'image/png'];
  if (allowedMime.includes(file.type.toLowerCase())) {
    return true;
  }
  const lowerName = file.name.toLowerCase();
  return (
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png')
  );
}

interface StudentPortalProps {
  onNavigate: (page: PortalPage) => void;
}

export function StudentPortal({ onNavigate }: StudentPortalProps) {
  const {
    user,
    authReady,
    studentAccount,
    linkStudentPassword,
    bindStudentRollNumber,
    updateStudentCardProfile,
    logout,
  } = useAuth();
  const [section, setSection] = useState<StudentSection>('dashboard');

  // Submissions & verification history from Firestore
  const [submissions, setSubmissions] = useState<IdSubmission[]>([]);
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // Form state (used for both new submissions and requested corrections)
  const [editingSubmission, setEditingSubmission] = useState<IdSubmission | null>(null);
  const [rollNumber, setRollNumber] = useState('');
  const [studentName, setStudentName] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [customDepartment, setCustomDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>('1st Year');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedSubmission, setConfirmedSubmission] = useState<{
    id: string;
    rollNumber: string;
    studentName: string;
    isCorrection: boolean;
  } | null>(null);

  // Profile linking states (for binding Roll Number or adding Password login)
  const [bindRollInput, setBindRollInput] = useState('');
  const [bindingRoll, setBindingRoll] = useState(false);
  const [bindRollMsg, setBindRollMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [newLinkPassword, setNewLinkPassword] = useState('');
  const [confirmLinkPassword, setConfirmLinkPassword] = useState('');
  const [showLinkPassword, setShowLinkPassword] = useState(false);
  const [linkingPassword, setLinkingPassword] = useState(false);
  const [linkPasswordMsg, setLinkPasswordMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Digital ID Card portrait photo & card profile state
  const profilePhotoInputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploadingProfilePhoto, setUploadingProfilePhoto] = useState(false);
  const [cardProfileMsg, setCardProfileMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [batchPeriodInput, setBatchPeriodInput] = useState('');
  const [profileBranchInput, setProfileBranchInput] = useState('');
  const [savingCardMeta, setSavingCardMeta] = useState(false);

  useEffect(() => {
    if (studentAccount) {
      setBatchPeriodInput(studentAccount.batchPeriod || '');
      setProfileBranchInput(studentAccount.department || DEPARTMENTS[0]);
    }
  }, [studentAccount?.batchPeriod, studentAccount?.department]);

  // Pre-fill name, roll number, department, and academic year from registered profile
  useEffect(() => {
    if (editingSubmission) return;
    if ((studentAccount?.fullName || user?.displayName) && !studentName) {
      setStudentName(studentAccount?.fullName || user?.displayName || '');
    }
    if (studentAccount?.rollNumber && !rollNumber) {
      setRollNumber(studentAccount.rollNumber);
    }
    if (studentAccount?.department) {
      if (DEPARTMENTS.includes(studentAccount.department)) {
        setDepartment(studentAccount.department);
        setCustomDepartment('');
      } else {
        setDepartment('__custom__');
        setCustomDepartment(studentAccount.department);
      }
    }
    if (
      studentAccount?.academicYear &&
      ACADEMIC_YEARS.includes(studentAccount.academicYear)
    ) {
      setAcademicYear(studentAccount.academicYear);
    }
  }, [user, studentAccount, studentName, rollNumber, editingSubmission]);

  // Clean up local object URL for file preview
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  // Subscribe to student's own submissions and verification records
  useEffect(() => {
    if (!authReady || !user || !isPortalSessionVerified(user) || !studentAccount) {
      setSubmissions([]);
      setRecords([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setDataError(null);

    const submissionsQuery = query(
      collection(db, 'idSubmissions'),
      where('studentUid', '==', user.uid),
    );

    const recordsQuery = query(
      collection(db, 'verificationRecords'),
      where('studentUid', '==', user.uid),
    );

    const unsubSubmissions = onSnapshot(
      submissionsQuery,
      (snapshot) => {
        const list: IdSubmission[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IdSubmission, 'id'>),
        }));
        list.sort((a, b) => {
          const msA = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
          const msB = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
          return msB - msA;
        });
        setSubmissions(list);
        setLoadingData(false);
      },
      (err) => {
        setDataError('Could not load your submissions. Please refresh the page.');
        setLoadingData(false);
        handleFirestoreError(err, OperationType.LIST, 'idSubmissions');
      },
    );

    const unsubRecords = onSnapshot(
      recordsQuery,
      (snapshot) => {
        const list: VerificationRecord[] = snapshot.docs.map((d) => ({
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

    return () => {
      unsubSubmissions();
      unsubRecords();
    };
  }, [authReady, user, studentAccount]);

  const latestSubmission = submissions[0] ?? null;

  const effectiveAccountStatus: AccountVerificationStatus = useMemo(() => {
    if (latestSubmission) {
      if (latestSubmission.status === 'Approved') return 'Approved';
      if (latestSubmission.status === 'Rejected') return 'Rejected';
      if (latestSubmission.status === 'Details Mismatch') return 'Details Mismatch';
      return 'Pending Admin Verification';
    }
    return studentAccount?.verificationStatus || 'Pending Admin Verification';
  }, [latestSubmission, studentAccount?.verificationStatus]);

  const approvedCount = useMemo(
    () => submissions.filter((s) => s.status === 'Approved').length,
    [submissions],
  );
  const pendingCount = useMemo(
    () => submissions.filter((s) => s.status === 'Pending').length,
    [submissions],
  );
  const attentionCount = useMemo(
    () =>
      submissions.filter(
        (s) => s.status === 'Rejected' || s.status === 'Details Mismatch',
      ).length,
    [submissions],
  );

  const recordsBySubmission = useMemo(() => {
    const map = new Map<string, VerificationRecord[]>();
    for (const rec of records) {
      const existing = map.get(rec.submissionId) || [];
      existing.push(rec);
      map.set(rec.submissionId, existing);
    }
    return map;
  }, [records]);

  const startCorrection = (sub: IdSubmission) => {
    setFormError(null);
    setConfirmedSubmission(null);
    setEditingSubmission(sub);
    setRollNumber(sub.rollNumber);
    setStudentName(sub.studentName);
    if (DEPARTMENTS.includes(sub.department)) {
      setDepartment(sub.department);
      setCustomDepartment('');
    } else {
      setDepartment('__custom__');
      setCustomDepartment(sub.department);
    }
    setAcademicYear(sub.academicYear);
    setSelectedFile(null);
    setSection('submit');
  };

  const cancelCorrection = () => {
    setEditingSubmission(null);
    setFormError(null);
    setRollNumber('');
    setStudentName(user?.displayName || '');
    setDepartment(DEPARTMENTS[0]);
    setCustomDepartment('');
    setAcademicYear('1st Year');
    setSelectedFile(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!isSupportedIdImage(file)) {
      setFormError(
        'Unsupported file type. Please select a JPG, JPEG, or PNG image of your student ID card.',
      );
      setSelectedFile(null);
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFormError('ID card image must be 5 MB or smaller.');
      setSelectedFile(null);
      e.target.value = '';
      return;
    }

    setSelectedFile(file);
  };

  const handleProfilePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setCardProfileMsg(null);
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!isSupportedIdImage(file)) {
      setCardProfileMsg({
        type: 'error',
        text: 'Please select a JPG, JPEG, or PNG portrait photograph.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setCardProfileMsg({
        type: 'error',
        text: 'Portrait photograph must be 5 MB or smaller.',
      });
      e.target.value = '';
      return;
    }

    setUploadingProfilePhoto(true);
    try {
      const idToken = await user.getIdToken();
      const formData = new FormData();
      formData.append('profilePhoto', file);

      const resp = await fetch('/api/uploads/profile-photo', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload portrait photograph.');
      }

      await updateStudentCardProfile({ profilePhotoUrl: data.url });
      setCardProfileMsg({
        type: 'success',
        text: 'Portrait photograph updated on your VVITU Student ID Card.',
      });
    } catch (err) {
      setCardProfileMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to upload portrait photograph.',
      });
    } finally {
      setUploadingProfilePhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveCardDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardProfileMsg(null);
    const trimmedBatch = batchPeriodInput.trim();
    const trimmedBranch = profileBranchInput.trim();

    if (
      trimmedBatch &&
      !VALIDATION_RULES.batchPeriod.pattern.test(trimmedBatch)
    ) {
      setCardProfileMsg({
        type: 'error',
        text: 'Academic Year / Batch may only use letters, digits, spaces, or hyphens (e.g. 2025–29).',
      });
      return;
    }

    if (trimmedBranch && trimmedBranch.length < 2) {
      setCardProfileMsg({
        type: 'error',
        text: 'Branch must be at least 2 characters.',
      });
      return;
    }

    setSavingCardMeta(true);
    try {
      await updateStudentCardProfile({
        batchPeriod: trimmedBatch,
        ...(trimmedBranch ? { department: trimmedBranch } : {}),
      });
      setCardProfileMsg({
        type: 'success',
        text: 'Student ID Card branch and academic year saved.',
      });
    } catch (err) {
      setCardProfileMsg({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setSavingCardMeta(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setFormError(null);
    setConfirmedSubmission(null);

    const normalizedRoll = rollNumber.trim().toUpperCase();
    const trimmedName = studentName.trim();
    const resolvedDepartment =
      department === '__custom__' ? customDepartment.trim() : department.trim();

    if (
      normalizedRoll.length < VALIDATION_RULES.rollNumber.minLength ||
      normalizedRoll.length > VALIDATION_RULES.rollNumber.maxLength ||
      !VALIDATION_RULES.rollNumber.pattern.test(normalizedRoll)
    ) {
      setFormError(
        'Roll Number must be 3–20 characters using only uppercase letters, numbers, and hyphens (e.g. CS2024-001).',
      );
      return;
    }

    if (
      trimmedName.length < VALIDATION_RULES.studentName.minLength ||
      trimmedName.length > VALIDATION_RULES.studentName.maxLength
    ) {
      setFormError('Student Name must be between 2 and 100 characters.');
      return;
    }

    if (
      resolvedDepartment.length < VALIDATION_RULES.department.minLength ||
      resolvedDepartment.length > VALIDATION_RULES.department.maxLength
    ) {
      setFormError('Please provide a valid academic department (2–100 characters).');
      return;
    }

    if (!editingSubmission && !selectedFile) {
      setFormError('Please upload a JPG, JPEG, or PNG image of your college ID card.');
      return;
    }

    if (!user.email || !isPortalSessionVerified(user)) {
      setFormError('A signed-in Google account or verified email account is required to submit verification requests.');
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl = editingSubmission?.idCardImageUrl || '';
      let imageFileId = editingSubmission?.idCardFileId || '';

      // Upload new ID card image to protected Node.js storage if provided
      if (selectedFile) {
        const idToken = await user.getIdToken();
        const formData = new FormData();
        formData.append('idCard', selectedFile);

        const uploadResp = await fetch('/api/uploads/id-card', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
          body: formData,
        });

        const uploadData = (await uploadResp.json()) as {
          fileId?: string;
          url?: string;
          error?: string;
        };

        if (!uploadResp.ok || !uploadData.fileId || !uploadData.url) {
          throw new Error(uploadData.error || 'Failed to upload ID card image.');
        }

        imageUrl = uploadData.url;
        imageFileId = uploadData.fileId;
      }

      const batch = writeBatch(db);

      if (editingSubmission) {
        const submissionRef = doc(db, 'idSubmissions', editingSubmission.id);
        batch.update(submissionRef, {
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          department: resolvedDepartment,
          academicYear,
          idCardImageUrl: imageUrl,
          idCardFileId: imageFileId,
          status: 'Pending',
          adminRemarks: '',
          reviewedByUid: '',
          reviewedByEmail: '',
          updatedAt: serverTimestamp(),
        });

        const recordId = crypto.randomUUID();
        const recordRef = doc(db, 'verificationRecords', recordId);
        batch.set(recordRef, {
          submissionId: editingSubmission.id,
          studentUid: user.uid,
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          previousStatus: editingSubmission.status,
          newStatus: 'Pending',
          remarks: selectedFile
            ? 'Student submitted corrected details and updated ID card image.'
            : 'Student submitted corrected academic details for re-verification.',
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: 'student',
          createdAt: serverTimestamp(),
        });

        if (
          studentAccount?.verificationStatus === 'Rejected' ||
          studentAccount?.verificationStatus === 'Details Mismatch'
        ) {
          batch.update(doc(db, 'studentAccounts', user.uid), {
            verificationStatus: 'Pending Admin Verification',
            updatedAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
        } catch (fsErr) {
          handleFirestoreError(
            fsErr,
            OperationType.UPDATE,
            `idSubmissions/${editingSubmission.id}`,
          );
        }

        setConfirmedSubmission({
          id: editingSubmission.id,
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          isCorrection: true,
        });
        setEditingSubmission(null);
      } else {
        const submissionId = crypto.randomUUID();
        const recordId = crypto.randomUUID();

        const submissionRef = doc(db, 'idSubmissions', submissionId);
        batch.set(submissionRef, {
          studentUid: user.uid,
          studentEmail: user.email,
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          department: resolvedDepartment,
          academicYear,
          idCardImageUrl: imageUrl,
          idCardFileId: imageFileId,
          status: 'Pending',
          adminRemarks: '',
          reviewedByUid: '',
          reviewedByEmail: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const recordRef = doc(db, 'verificationRecords', recordId);
        batch.set(recordRef, {
          submissionId,
          studentUid: user.uid,
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          previousStatus: 'None',
          newStatus: 'Pending',
          remarks: 'Student submitted ID verification request.',
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: 'student',
          createdAt: serverTimestamp(),
        });

        if (
          studentAccount?.verificationStatus === 'Rejected' ||
          studentAccount?.verificationStatus === 'Details Mismatch'
        ) {
          batch.update(doc(db, 'studentAccounts', user.uid), {
            verificationStatus: 'Pending Admin Verification',
            updatedAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
        } catch (fsErr) {
          handleFirestoreError(
            fsErr,
            OperationType.WRITE,
            `idSubmissions/${submissionId}`,
          );
        }

        setConfirmedSubmission({
          id: submissionId,
          rollNumber: normalizedRoll,
          studentName: trimmedName,
          isCorrection: false,
        });
      }

      setRollNumber(studentAccount?.rollNumber || '');
      setSelectedFile(null);
      setCustomDepartment('');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to save your verification request. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[linear-gradient(135deg,#EDEBFF_0%,#E3F5F3_100%)] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D8DAFA] rounded-2xl p-10 flex items-center gap-3 text-[#1E1B4B] shadow-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#5146D8]" />
          <span className="text-sm font-medium">Checking student session...</span>
        </div>
      </div>
    );
  }

  if (!user || !isPortalSessionVerified(user) || !studentAccount) {
    return (
      <AuthScreen
        initialRole="student"
        onAuthenticated={(target) => onNavigate(target)}
      />
    );
  }

  const studentPageBackground: Record<StudentSection, string> = {
    dashboard:
      'bg-[linear-gradient(135deg,#EDEBFF_0%,#F1EEFF_48%,#E3F5F3_100%)]',
    'id-card':
      'bg-[linear-gradient(135deg,#FCEAF3_0%,#FDECEF_48%,#EDEBFF_100%)]',
    submit: 'bg-[linear-gradient(135deg,#E3F5F3_0%,#ECF9F7_56%,#EDEBFF_100%)]',
    submissions:
      'bg-[linear-gradient(135deg,#FFF6D9_0%,#FFF9E6_58%,#FFF0E5_100%)]',
    status: 'bg-[linear-gradient(135deg,#E3F5F3_0%,#E9F8F5_56%,#EAF1FF_100%)]',
    profile: 'bg-[linear-gradient(135deg,#FCEAF3_0%,#FDF2F8_58%,#EDEBFF_100%)]',
  };

  const cardFullName =
    latestSubmission?.studentName ||
    studentAccount.fullName ||
    user.displayName ||
    'VVITU Student';
  const cardBranch =
    latestSubmission?.department ||
    studentAccount.department ||
    'B.Tech – CSE (AI & DS)';
  const cardAcademicYear =
    studentAccount.batchPeriod ||
    latestSubmission?.academicYear ||
    studentAccount.academicYear ||
    '1st Year';
  const cardRollNumber =
    latestSubmission?.rollNumber || studentAccount.rollNumber || 'PENDING-ID';

  const sidebarItems: {
    id: StudentSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeGradient: string;
    iconColor: string;
    hoverBg: string;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      activeGradient:
        'bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_100%)] shadow-[#5146D8]/25',
      iconColor: 'text-[#5146D8]',
      hoverBg: 'hover:bg-[#EDEBFF]',
    },
    {
      id: 'id-card',
      label: 'Student ID Card',
      icon: CreditCard,
      activeGradient:
        'bg-[linear-gradient(135deg,#D93D38_0%,#D94F91_100%)] shadow-[#D93D38]/25',
      iconColor: 'text-[#D93D38]',
      hoverBg: 'hover:bg-[#FDECEF]',
    },
    {
      id: 'submit',
      label: 'Submit ID Card',
      icon: FileCheck2,
      activeGradient:
        'bg-[linear-gradient(135deg,#0F9D78_0%,#168AAD_100%)] shadow-[#0F9D78]/25',
      iconColor: 'text-[#0F9D78]',
      hoverBg: 'hover:bg-[#E3F5F3]',
    },
    {
      id: 'submissions',
      label: 'My Submissions',
      icon: FileText,
      activeGradient:
        'bg-[linear-gradient(135deg,#E87936_0%,#E0A526_100%)] shadow-[#E87936]/25',
      iconColor: 'text-[#E87936]',
      hoverBg: 'hover:bg-[#FFF6D9]',
    },
    {
      id: 'status',
      label: 'Verification Status',
      icon: History,
      activeGradient:
        'bg-[linear-gradient(135deg,#168AAD_0%,#0F9D78_100%)] shadow-[#168AAD]/25',
      iconColor: 'text-[#168AAD]',
      hoverBg: 'hover:bg-[#E3F5F3]',
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: User,
      activeGradient:
        'bg-[linear-gradient(135deg,#D94F91_0%,#5146D8_100%)] shadow-[#D94F91]/25',
      iconColor: 'text-[#D94F91]',
      hoverBg: 'hover:bg-[#FCEAF3]',
    },
  ];

  const renderSubmissionForm = () => (
    <section className="bg-white border border-[#B2E2DA] rounded-2xl shadow-sm overflow-hidden">
      <div className="h-1.5 w-full bg-[linear-gradient(90deg,#0F9D78_0%,#168AAD_100%)]" />
      <div className="px-6 py-4 bg-[#E3F5F3]/70 border-b border-[#B2E2DA]/60 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
            {editingSubmission
              ? 'Submit Requested Corrections'
              : 'Submit ID Verification Request'}
          </h2>
          <p className="text-xs text-[#433F6B] mt-0.5">
            {editingSubmission
              ? 'Update the flagged fields or upload a clearer JPG/JPEG/PNG ID photo for manual re-review.'
              : 'Enter your exact academic details as printed on your VVITU ID card.'}
          </p>
        </div>
        <span className="w-10 h-10 rounded-xl bg-white text-[#0F9D78] shadow-2xs flex items-center justify-center shrink-0">
          <FileCheck2 className="w-5 h-5" />
        </span>
      </div>
      <div className="p-6">

        {editingSubmission && (
          <div className="mb-5 p-4 rounded-xl bg-[#FFF5ED] border border-[#E87936]/40 text-xs text-[#7C2D12]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-[#9A3412] mb-1">
                  Correction Requested for Ref.{' '}
                  <span className="font-mono">{editingSubmission.id.slice(0, 8)}</span> (
                  {editingSubmission.status})
                </div>
                <p className="text-[#7C2D12] leading-relaxed">
                  <span className="font-semibold">Admin Remarks:</span>{' '}
                  {editingSubmission.adminRemarks || 'Please verify and resubmit details.'}
                </p>
              </div>
              <button
                type="button"
                onClick={cancelCorrection}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E87936]/40 text-[#9A3412] font-semibold hover:bg-[#FFF5ED] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
            </div>
          </div>
        )}

        {confirmedSubmission && (
          <div className="mb-5 p-4 rounded-xl bg-[#EAF8F4] border border-[#0F9D78]/35 text-[#065F46]">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4.5 h-4.5 text-[#0F9D78] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold text-sm text-[#065F46] mb-1">
                  {confirmedSubmission.isCorrection
                    ? 'Correction Submitted for Review'
                    : 'Verification Request Saved'}
                </p>
                <p>
                  {confirmedSubmission.isCorrection ? 'Updated' : 'Submitted'} for Roll
                  No.{' '}
                  <span className="font-mono font-semibold">
                    {confirmedSubmission.rollNumber}
                  </span>{' '}
                  ({confirmedSubmission.studentName}). Status set to{' '}
                  <span className="font-semibold">Pending</span> · Reference ID:{' '}
                  <span className="font-mono">{confirmedSubmission.id.slice(0, 8)}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {formError && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="rollNumber"
              className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
            >
              Roll Number
            </label>
            <input
              id="rollNumber"
              type="text"
              required
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
              placeholder="e.g. 20456789 or CS2024-001"
              maxLength={VALIDATION_RULES.rollNumber.maxLength}
              className="w-full px-3.5 py-2.5 text-sm font-mono text-[#1E1B4B] bg-[#F3F4FF]/60 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="studentName"
              className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
            >
              Student Full Name
            </label>
            <input
              id="studentName"
              type="text"
              required
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="e.g. Sarah E. Jenkins"
              maxLength={VALIDATION_RULES.studentName.maxLength}
              className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/60 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="department"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Department
              </label>
              <select
                id="department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/60 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
                <option value="__custom__">Other Department...</option>
              </select>
              {department === '__custom__' && (
                <input
                  type="text"
                  required
                  value={customDepartment}
                  onChange={(e) => setCustomDepartment(e.target.value)}
                  placeholder="Enter your department name"
                  maxLength={VALIDATION_RULES.department.maxLength}
                  className="mt-2 w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/60 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="academicYear"
                className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
              >
                Academic Year
              </label>
              <select
                id="academicYear"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value as AcademicYear)}
                className="w-full px-3.5 py-2.5 text-sm text-[#1E1B4B] bg-[#F3F4FF]/60 border border-[#E0E2FA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#168AAD]/20 focus:border-[#168AAD] transition-colors"
              >
                {ACADEMIC_YEARS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="idCardUpload"
                className="block text-xs font-semibold text-[#1E1B4B]"
              >
                {editingSubmission
                  ? 'College ID Card Image (Upload replacement or keep current)'
                  : 'College ID Card Image'}
              </label>
              <button
                type="button"
                onClick={() => setSection('id-card')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D93D38] hover:text-[#5146D8] hover:underline cursor-pointer"
              >
                <CreditCard className="w-3 h-3" />
                View VVIT ID Card Layout
              </button>
            </div>

            {!previewUrl && editingSubmission && (
              <div className="mb-3 p-3 rounded-xl bg-[#F3F4FF] border border-[#E0E2FA]">
                <div className="text-[11px] font-semibold text-[#5146D8] mb-2">
                  Current Uploaded ID Card Image (retained unless replaced below)
                </div>
                <ProtectedIdImage
                  src={editingSubmission.idCardImageUrl}
                  alt={`Current ID card for ${editingSubmission.rollNumber}`}
                  className="w-full h-36 object-contain bg-white rounded-xl border border-[#E0E2FA]"
                />
              </div>
            )}

            {!previewUrl ? (
              <label
                htmlFor="idCardUpload"
                className="flex flex-col items-center justify-center border-2 border-dashed border-[#168AAD]/45 hover:border-[#0F9D78] rounded-xl p-6 text-center bg-[#EAF8F4]/55 hover:bg-[#EAF8F4] transition-colors cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-white text-[#168AAD] shadow-2xs flex items-center justify-center mb-2">
                  <ImagePlus className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#1E1B4B]">
                  {editingSubmission
                    ? 'Click to upload a new ID card photo (optional)'
                    : 'Click to select ID card photo'}
                </span>
                <span className="text-[11px] text-[#5A5680] mt-1">
                  JPG, JPEG, or PNG · Max 5 MB
                </span>
                <input
                  id="idCardUpload"
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="border border-[#BDE9DC] rounded-xl p-3 bg-[#EAF8F4]/50">
                <img
                  src={previewUrl}
                  alt="Selected student ID card preview"
                  className="w-full h-48 object-contain rounded-xl bg-white border border-[#E0E2FA]"
                />
                <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#5A5680]">
                  <span className="truncate font-medium text-[#1E1B4B]">
                    {selectedFile?.name} (
                    {((selectedFile?.size || 0) / 1024).toFixed(0)} KB)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="inline-flex items-center gap-1 text-[#D94F91] hover:text-[#9F1239] font-semibold shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[linear-gradient(135deg,#168AAD_0%,#0F9D78_100%)] hover:brightness-110 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-md shadow-[#168AAD]/20 transition-all cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {submitting
              ? 'Uploading & Saving Request...'
              : editingSubmission
                ? 'Resubmit Corrected Verification Request'
                : 'Submit Verification Request'}
          </button>
        </form>
      </div>
    </section>
  );

  const renderSubmissionsList = () => (
    <section className="bg-white border border-[#D8DAFA] rounded-2xl shadow-sm overflow-hidden">
      <div className="h-1.5 w-full bg-[linear-gradient(90deg,#5146D8_0%,#E87936_55%,#D94F91_100%)]" />
      <div className="px-6 py-4 bg-[#FFF6D9]/65 border-b border-[#F3DFB1] flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
            Submission &amp; Verification History
          </h2>
          <p className="text-xs text-[#433F6B] mt-0.5">
            All submitted ID requests, Admin remarks, and review timestamps persist across
            sessions.
          </p>
        </div>
        <span className="w-10 h-10 rounded-xl bg-white text-[#E87936] shadow-2xs flex items-center justify-center shrink-0">
          <History className="w-5 h-5" />
        </span>
      </div>
      <div className="p-6">

        {dataError && (
          <div className="mb-4 p-3.5 rounded-xl bg-[#FCEFF6] border border-[#D94F91]/40 text-xs text-[#9F1239]">
            {dataError}
          </div>
        )}

        {loadingData ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-32 rounded-xl bg-[#F3F4FF] animate-pulse border border-[#E0E2FA]"
              />
            ))}
          </div>
        ) : submissions.length === 0 ? (
          <div className="border border-dashed border-[#6C63A8]/45 rounded-2xl p-10 text-center bg-[#F3F4FF]/70">
            <Clock className="w-8 h-8 text-[#5146D8] mx-auto mb-3" />
            <h3 className="font-display font-semibold text-base text-[#1E1B4B] mb-1">
              No ID Verification Submissions Yet
            </h3>
            <p className="text-xs text-[#5A5680] max-w-sm mx-auto mb-4">
              Submit your college ID card details to initiate your first manual registrar
              verification request.
            </p>
            <button
              type="button"
              onClick={() => setSection('submit')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
            >
              Submit ID Card Now
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => {
              const subHistory = recordsBySubmission.get(sub.id) || [];
              const needsCorrection =
                sub.status === 'Details Mismatch' || sub.status === 'Rejected';
              const cardTheme =
                sub.status === 'Approved'
                  ? 'bg-[#E3F5F3]/55 border-[#B2E2DA] hover:border-[#0F9D78]/50'
                  : sub.status === 'Pending'
                    ? 'bg-[#FFF6D9]/55 border-[#F0D58C] hover:border-[#E0A526]/65'
                    : sub.status === 'Rejected'
                      ? 'bg-[#FCEAF3]/60 border-[#F3BDDA] hover:border-[#D94F91]/60'
                      : 'bg-[#FFF0E5]/65 border-[#F6C8A5] hover:border-[#E87936]/60';

              return (
                <article
                  key={sub.id}
                  className={`border rounded-2xl p-5 shadow-2xs hover:shadow-md transition-all duration-200 ${cardTheme}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5680] mb-1">
                        <span className="font-mono font-bold text-[#5146D8] bg-white px-2 py-0.5 rounded-md border border-[#D8DAFA]">
                          {sub.rollNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{sub.department}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sub.academicYear}</span>
                      </div>
                      <h3 className="font-display font-bold text-base text-[#1E1B4B]">
                        {sub.studentName}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={sub.status} />
                      {needsCorrection && (
                        <button
                          type="button"
                          onClick={() => startCorrection(sub)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[linear-gradient(135deg,#E87936_0%,#D94F91_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Submit Correction
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                    <div className="sm:col-span-5">
                      <ProtectedIdImage
                        src={sub.idCardImageUrl}
                        alt={`ID Card for ${sub.studentName} (${sub.rollNumber})`}
                        className="w-full h-36 object-contain bg-white rounded-xl border border-[#D8DAFA]"
                      />
                    </div>

                    <div className="sm:col-span-7 space-y-3">
                      <div
                        className={`p-3.5 rounded-xl border text-xs bg-white/90 ${
                          needsCorrection
                            ? 'border-[#E87936]/40'
                            : 'border-[#D8DAFA]'
                        }`}
                      >
                        <div className="font-semibold text-[#1E1B4B] mb-1">
                          Admin Remarks
                        </div>
                        <p className="text-[#312E59] leading-relaxed">
                          {sub.adminRemarks ||
                            'Pending manual comparison against VVITU official records.'}
                        </p>
                        {sub.reviewedByEmail && (
                          <p className="text-[11px] text-[#5A5680] mt-1.5 tabular-nums">
                            Reviewed by {sub.reviewedByEmail} ·{' '}
                            {formatTimestamp(sub.reviewedAt)}
                          </p>
                        )}
                      </div>

                      {subHistory.length > 0 && (
                        <div className="text-xs">
                          <div className="font-semibold text-[#1E1B4B] mb-1.5">
                            Status History
                          </div>
                          <ul className="space-y-1.5">
                            {subHistory.map((item) => (
                              <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A5680] py-1 border-b border-[#E0E2FA] last:border-none"
                              >
                                <span>
                                  <span className="font-semibold text-[#5146D8]">
                                    {item.newStatus}
                                  </span>{' '}
                                  — {item.remarks || 'Status recorded'}
                                </span>
                                <span className="text-[#5A5680] tabular-nums">
                                  {formatTimestamp(item.createdAt)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div
      className={`min-h-[calc(100vh-4rem)] ${studentPageBackground[section]} transition-colors duration-300`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Student Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 bg-white/95 border border-[#D8DAFA] rounded-2xl shadow-sm p-4">
            <div className="pb-4 mb-4 border-b border-[#D8DAFA]">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5146D8] bg-[#EDEBFF] px-2.5 py-1 rounded-lg mb-2">
                VVITU Student Portal
              </div>
              <div className="font-display font-bold text-base text-[#1E1B4B] truncate">
                {studentAccount.fullName || user.displayName || 'Student'}
              </div>
              {studentAccount.rollNumber && (
                <div className="text-xs font-mono font-semibold text-[#168AAD] truncate mt-0.5">
                  ID: {studentAccount.rollNumber}
                </div>
              )}
              <div className="text-xs text-[#5A5680] truncate">{user.email}</div>
            </div>

            <nav
              className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0"
              aria-label="Student dashboard navigation"
            >
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const isActive = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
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
          </aside>

          {/* Main Student Viewport */}
          <div className="flex-1 w-full space-y-6 animate-fade-up">
            {/* Attractive Gradient Welcome Banner */}
            <div className="bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] text-white rounded-2xl p-5 sm:p-6 shadow-md shadow-[#5146D8]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-white/85 uppercase tracking-wider mb-1">
                  Vasireddy Venkatadri International Technological University
                </p>
                <h1 className="font-display font-bold text-xl sm:text-2xl text-white">
                  Welcome, {studentAccount.fullName || user.displayName || 'Student'}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div className="bg-white/95 rounded-xl p-0.5 shadow-2xs">
                  <StatusBadge status={effectiveAccountStatus} />
                </div>
                <button
                  type="button"
                  onClick={() => setSection('submit')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-[#E3F5F3] text-[#1E1B4B] text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[#0F9D78]" />
                  New Submission
                </button>
              </div>
            </div>

            {/* Colourful Student Dashboard Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#EDEBFF] border border-[#C9C5FA] rounded-2xl p-4 sm:p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#5146D8]">
                    Total Submissions
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#5146D8] flex items-center justify-center shadow-2xs">
                    <FileText className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#1E1B4B] tabular-nums">
                  {submissions.length}
                </div>
              </div>

              <div className="bg-[#E3F5F3] border border-[#B2E2DA] rounded-2xl p-4 sm:p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#065F46]">Approved</span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#0F9D78] flex items-center justify-center shadow-2xs">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#065F46] tabular-nums">
                  {approvedCount}
                </div>
              </div>

              <div className="bg-[#FFF6D9] border border-[#F0D58C] rounded-2xl p-4 sm:p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#92400E]">Pending</span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#E0A526] flex items-center justify-center shadow-2xs">
                    <Clock className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#92400E] tabular-nums">
                  {pendingCount}
                </div>
              </div>

              <div className="bg-[#FCEAF3] border border-[#F3BDDA] rounded-2xl p-4 sm:p-5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#9F1239]">
                    Action Needed
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-white text-[#D94F91] flex items-center justify-center shadow-2xs">
                    <AlertCircle className="w-4 h-4" />
                  </span>
                </div>
                <div className="font-display font-bold text-2xl sm:text-3xl text-[#9F1239] tabular-nums">
                  {attentionCount}
                </div>
              </div>
            </div>

            {section === 'dashboard' && (
              <>
                <div className="bg-[linear-gradient(135deg,#FFFFFF_0%,#FFF0E5_55%,#FCEAF3_100%)] border border-[#F6C8A5] rounded-2xl shadow-sm overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#E87936_0%,#E0A526_55%,#D94F91_100%)]" />
                  <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5 mb-2">
                        <span className="text-xs font-bold text-[#9A3412] bg-white/90 border border-[#F6C8A5] px-2.5 py-1 rounded-lg uppercase tracking-wider">
                          {latestSubmission
                            ? 'Latest Verification Status'
                            : 'Account Verification Status'}
                        </span>
                        <StatusBadge status={effectiveAccountStatus} />
                      </div>
                      {latestSubmission ? (
                        <>
                          <p className="text-sm font-semibold text-[#1E1B4B]">
                            Roll No.{' '}
                            <span className="font-mono text-[#5146D8]">
                              {latestSubmission.rollNumber}
                            </span>{' '}
                            · {latestSubmission.studentName} ({latestSubmission.department},{' '}
                            {latestSubmission.academicYear})
                          </p>
                          <p className="text-sm text-[#312E59] mt-2">
                            <span className="font-semibold text-[#1E1B4B]">
                              Admin Remarks:{' '}
                            </span>
                            {latestSubmission.adminRemarks
                              ? latestSubmission.adminRemarks
                              : 'Your college ID card is pending manual Admin verification against official university records.'}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-[#1E1B4B]">
                            {studentAccount.rollNumber ? (
                              <>
                                Roll No.{' '}
                                <span className="font-mono text-[#5146D8]">
                                  {studentAccount.rollNumber}
                                </span>{' '}
                                ·{' '}
                              </>
                            ) : null}
                            {studentAccount.fullName}
                            {studentAccount.department
                              ? ` (${studentAccount.department}${
                                  studentAccount.academicYear
                                    ? `, ${studentAccount.academicYear}`
                                    : ''
                                })`
                              : ''}
                          </p>
                          <p className="text-sm text-[#312E59] mt-2">
                            <span className="font-semibold text-[#1E1B4B]">
                              Admin Remarks:{' '}
                            </span>
                            {studentAccount.verificationRemarks
                              ? studentAccount.verificationRemarks
                              : effectiveAccountStatus === 'Pending Admin Verification'
                                ? 'Your student profile is registered and awaiting Admin verification. Upload your college ID card below to complete verification.'
                                : 'Status updated by VVITU Registrar Admin.'}
                          </p>
                        </>
                      )}
                    </div>
                    <div className="flex flex-col items-start md:items-end gap-2.5 shrink-0">
                      {latestSubmission ? (
                        <div className="text-xs text-[#5A5680] tabular-nums md:text-right">
                          <div>Submitted: {formatTimestamp(latestSubmission.createdAt)}</div>
                          {latestSubmission.reviewedAt && (
                            <div className="mt-1">
                              Reviewed: {formatTimestamp(latestSubmission.reviewedAt)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-[#5A5680] tabular-nums md:text-right">
                          <div>
                            Registered: {formatTimestamp(studentAccount.registeredAt)}
                          </div>
                          {studentAccount.verificationUpdatedAt && (
                            <div className="mt-1">
                              Reviewed:{' '}
                              {formatTimestamp(studentAccount.verificationUpdatedAt)}
                            </div>
                          )}
                        </div>
                      )}
                      {latestSubmission &&
                        (latestSubmission.status === 'Details Mismatch' ||
                          latestSubmission.status === 'Rejected') && (
                          <button
                            type="button"
                            onClick={() => startCorrection(latestSubmission)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[linear-gradient(135deg,#E87936_0%,#D94F91_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Submit Correction
                          </button>
                        )}
                      {!latestSubmission &&
                        (effectiveAccountStatus === 'Details Mismatch' ||
                          effectiveAccountStatus === 'Rejected') && (
                          <button
                            type="button"
                            onClick={() => setSection('submit')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[linear-gradient(135deg,#E87936_0%,#D94F91_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Upload ID Card for Re-Review
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  <div className="xl:col-span-5 space-y-6">
                    <section className="bg-white border border-[#F5BFC6] rounded-2xl shadow-sm overflow-hidden">
                      <div className="h-1.5 w-full bg-[linear-gradient(90deg,#D93D38_0%,#D94F91_100%)]" />
                      <div className="px-6 py-4 bg-[#FDECEF]/80 border-b border-[#F5BFC6]/70 flex items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display font-bold text-base text-[#1E1B4B]">
                            My VVITU Student ID Card
                          </h2>
                          <p className="text-xs text-[#5C3136] mt-0.5">
                            Live digital identity preview synced with your account
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSection('id-card')}
                          className="text-xs font-semibold text-[#D93D38] hover:text-[#5146D8] whitespace-nowrap cursor-pointer"
                        >
                          Manage Photo →
                        </button>
                      </div>
                      <div className="p-6 bg-[linear-gradient(180deg,#FFF8F9_0%,#FFFFFF_100%)]">
                        <StudentIdCard
                          fullName={cardFullName}
                          branch={cardBranch}
                          academicYear={cardAcademicYear}
                          rollNumber={cardRollNumber}
                          photoUrl={studentAccount.profilePhotoUrl}
                          onUploadPhoto={() => profilePhotoInputRef.current?.click()}
                          uploadingPhoto={uploadingProfilePhoto}
                        />
                        {uploadingProfilePhoto && (
                          <p className="text-xs text-center text-[#D93D38] font-medium mt-3">
                            Uploading portrait photograph...
                          </p>
                        )}
                      </div>
                    </section>
                    {renderSubmissionForm()}
                  </div>
                  <div className="xl:col-span-7">{renderSubmissionsList()}</div>
                </div>
              </>
            )}

            {section === 'id-card' && (
              <section className="bg-white border border-[#F5BFC6] rounded-2xl shadow-sm overflow-hidden">
                <div className="h-1.5 w-full bg-[linear-gradient(90deg,#D93D38_0%,#E95B55_55%,#D94F91_100%)]" />
                <div className="px-6 py-4 bg-[#FDECEF]/85 border-b border-[#F5BFC6]/70 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                      VVITU Student Identity Card
                    </h2>
                    <p className="text-xs text-[#5C3136] mt-0.5">
                      Official vertical student ID card layout populated dynamically from your
                      verified student profile
                    </p>
                  </div>
                  <StatusBadge status={effectiveAccountStatus} />
                </div>

                <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div className="lg:col-span-5 flex flex-col items-center">
                    <StudentIdCard
                      fullName={cardFullName}
                      branch={cardBranch}
                      academicYear={cardAcademicYear}
                      rollNumber={cardRollNumber}
                      photoUrl={studentAccount.profilePhotoUrl}
                      onUploadPhoto={() => profilePhotoInputRef.current?.click()}
                      uploadingPhoto={uploadingProfilePhoto}
                    />
                  </div>

                  <div className="lg:col-span-7 space-y-5">
                    {cardProfileMsg && (
                      <div
                        className={`p-3.5 rounded-xl text-xs border flex items-start gap-2 ${
                          cardProfileMsg.type === 'success'
                            ? 'bg-[#EAF8F4] border-[#0F9D78]/35 text-[#065F46]'
                            : 'bg-[#FCEFF6] border-[#D94F91]/40 text-[#9F1239]'
                        }`}
                      >
                        {cardProfileMsg.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-[#0F9D78] shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-[#D94F91] shrink-0 mt-0.5" />
                        )}
                        <span>{cardProfileMsg.text}</span>
                      </div>
                    )}

                    <div className="p-5 rounded-2xl bg-[#FDECEF]/60 border border-[#F5BFC6]">
                      <h3 className="font-display font-bold text-sm text-[#1E1B4B] mb-1">
                        Student Portrait Photograph
                      </h3>
                      <p className="text-xs text-[#5C3136] leading-relaxed mb-3.5">
                        Upload a clear passport-style portrait photo (JPG or PNG, max 5 MB).
                        Stored privately and visible only to you and authorized VVITU Admins.
                      </p>
                      <button
                        type="button"
                        onClick={() => profilePhotoInputRef.current?.click()}
                        disabled={uploadingProfilePhoto}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[linear-gradient(135deg,#D93D38_0%,#E65550_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
                      >
                        {uploadingProfilePhoto ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        {uploadingProfilePhoto
                          ? 'Uploading Photo...'
                          : studentAccount.profilePhotoUrl
                            ? 'Change Portrait Photo'
                            : 'Upload Portrait Photo'}
                      </button>
                    </div>

                    <form
                      onSubmit={handleSaveCardDetails}
                      className="p-5 rounded-2xl bg-[#F3F4FF]/70 border border-[#D8DAFA] space-y-4"
                    >
                      <div>
                        <h3 className="font-display font-bold text-sm text-[#1E1B4B]">
                          ID Card Branch &amp; Batch Details
                        </h3>
                        <p className="text-xs text-[#5A5680] mt-0.5">
                          Update your branch or academic batch span (e.g. 2025–29) displayed on
                          your card.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label
                            htmlFor="cardBranchSelect"
                            className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                          >
                            Branch / Department
                          </label>
                          <select
                            id="cardBranchSelect"
                            value={
                              DEPARTMENTS.includes(profileBranchInput)
                                ? profileBranchInput
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                setProfileBranchInput(e.target.value);
                              } else {
                                setProfileBranchInput('');
                              }
                            }}
                            className="w-full px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#D8DAFA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                          >
                            {DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                            <option value="__custom__">Custom Branch...</option>
                          </select>
                          {!DEPARTMENTS.includes(profileBranchInput) && (
                            <input
                              type="text"
                              value={profileBranchInput}
                              onChange={(e) => setProfileBranchInput(e.target.value)}
                              maxLength={VALIDATION_RULES.department.maxLength}
                              placeholder="e.g. B.Tech – CSE (AI & DS)"
                              className="mt-2 w-full px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#D8DAFA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                            />
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="cardBatchInput"
                            className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                          >
                            Academic Year / Batch
                          </label>
                          <input
                            id="cardBatchInput"
                            type="text"
                            maxLength={VALIDATION_RULES.batchPeriod.maxLength}
                            value={batchPeriodInput}
                            onChange={(e) => setBatchPeriodInput(e.target.value)}
                            placeholder="e.g. 2025–29"
                            className="w-full px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#D8DAFA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={savingCardMeta}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
                      >
                        {savingCardMeta ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        {savingCardMeta ? 'Saving...' : 'Save ID Card Details'}
                      </button>
                    </form>
                  </div>
                </div>
              </section>
            )}

            {section === 'submit' && (
              <div className="max-w-2xl">{renderSubmissionForm()}</div>
            )}

            {section === 'submissions' && renderSubmissionsList()}

            {section === 'status' && (
              <section className="bg-white border border-[#B2E2DA] rounded-2xl shadow-sm overflow-hidden">
                <div className="h-1.5 w-full bg-[linear-gradient(90deg,#0F9D78_0%,#168AAD_100%)]" />
                <div className="px-6 py-4 bg-[#E3F5F3]/75 border-b border-[#B2E2DA]/70 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                      Verification Status &amp; Audit Timeline
                    </h2>
                    <p className="text-xs text-[#433F6B] mt-0.5">
                      Real-time record of every submission event, student correction,
                      and Admin verification remark.
                    </p>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-white text-[#0F9D78] shadow-2xs flex items-center justify-center shrink-0">
                    <History className="w-5 h-5" />
                  </span>
                </div>
                <div className="p-6 space-y-5">
                  {records.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-[#E3F5F3]/60 border border-dashed border-[#0F9D78]/45 text-center text-xs text-[#433F6B]">
                      No verification status events recorded yet.
                    </div>
                  ) : (
                    <div className="border border-[#B2E2DA] rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#E3F5F3] border-b border-[#B2E2DA] text-[#1E1B4B]">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Timestamp</th>
                            <th className="py-3 px-4 font-semibold">Roll No.</th>
                            <th className="py-3 px-4 font-semibold">Status</th>
                            <th className="py-3 px-4 font-semibold">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3F5F3]">
                          {records.map((rec) => (
                            <tr key={rec.id} className="hover:bg-[#E3F5F3]/45">
                              <td className="py-3 px-4 text-[#5A5680] tabular-nums whitespace-nowrap">
                                {formatTimestamp(rec.createdAt)}
                              </td>
                              <td className="py-3 px-4 font-mono font-semibold text-[#5146D8]">
                                {rec.rollNumber}
                              </td>
                              <td className="py-3 px-4">
                                <StatusBadge status={rec.newStatus} />
                              </td>
                              <td className="py-3 px-4 text-[#312E59]">{rec.remarks}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {section === 'profile' && (() => {
              const hasPasswordProvider = user.providerData.some(
                (p) => p.providerId === 'password',
              );
              const hasGoogleProvider = user.providerData.some(
                (p) => p.providerId === 'google.com',
              );

              const handleBindRollSubmit = async (e: React.FormEvent) => {
                e.preventDefault();
                setBindRollMsg(null);
                const normalized = normalizeRollNumber(bindRollInput);
                if (!isValidRollNumberFormat(normalized)) {
                  setBindRollMsg({
                    type: 'error',
                    text: 'Student ID / Roll Number must be 3–20 characters (uppercase letters, digits, hyphens).',
                  });
                  return;
                }
                setBindingRoll(true);
                try {
                  const updated = await bindStudentRollNumber(normalized);
                  setBindRollMsg({
                    type: 'success',
                    text: `Student ID ${updated.rollNumber} linked to your VVITU Student Profile.`,
                  });
                  setBindRollInput('');
                } catch (err) {
                  setBindRollMsg({
                    type: 'error',
                    text: formatFirebaseAuthError(err),
                  });
                } finally {
                  setBindingRoll(false);
                }
              };

              const handleLinkPasswordSubmit = async (e: React.FormEvent) => {
                e.preventDefault();
                setLinkPasswordMsg(null);
                if (newLinkPassword.length < 8) {
                  setLinkPasswordMsg({
                    type: 'error',
                    text: 'Password must be at least 8 characters long.',
                  });
                  return;
                }
                if (newLinkPassword !== confirmLinkPassword) {
                  setLinkPasswordMsg({
                    type: 'error',
                    text: 'Passwords do not match. Please re-enter carefully.',
                  });
                  return;
                }
                setLinkingPassword(true);
                try {
                  await linkStudentPassword(newLinkPassword);
                  setLinkPasswordMsg({
                    type: 'success',
                    text: 'Password linked! You can now sign in with either Student ID + Password or Continue with Google.',
                  });
                  setNewLinkPassword('');
                  setConfirmLinkPassword('');
                } catch (err) {
                  setLinkPasswordMsg({
                    type: 'error',
                    text: formatFirebaseAuthError(err),
                  });
                } finally {
                  setLinkingPassword(false);
                }
              };

              return (
                <section className="bg-white border border-[#F3BDDA] rounded-2xl shadow-sm max-w-2xl overflow-hidden">
                  <div className="h-1.5 w-full bg-[linear-gradient(90deg,#D94F91_0%,#5146D8_100%)]" />
                  <div className="px-6 py-4 bg-[#FCEAF3]/75 border-b border-[#F3BDDA]/70 flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl bg-[linear-gradient(135deg,#D94F91_0%,#5146D8_100%)] text-white flex items-center justify-center shadow-sm">
                      <ShieldCheck className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                        Student Account Profile
                      </h2>
                      <p className="text-xs text-[#433F6B]">
                        Verified campus identity credentials &amp; sign-in methods
                      </p>
                    </div>
                  </div>
                  <div className="p-6 space-y-6">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="p-3.5 rounded-xl bg-[#EDEBFF] border border-[#5146D8]/20">
                        <dt className="text-[#5A5680] mb-1">Student ID / Roll Number</dt>
                        <dd className="font-mono font-bold text-[#5146D8] text-sm">
                          {studentAccount.rollNumber || 'Not linked yet'}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FFF0E5] border border-[#E87936]/25">
                        <dt className="text-[#5A5680] mb-1">ID Verification Status</dt>
                        <dd className="mt-0.5">
                          <StatusBadge status={effectiveAccountStatus} />
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FCEAF3] border border-[#D94F91]/25">
                        <dt className="text-[#5A5680] mb-1">Full Name</dt>
                        <dd className="font-semibold text-[#1E1B4B] text-sm">
                          {studentAccount.fullName || user.displayName || 'VVITU Student'}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#E3F5F3] border border-[#0F9D78]/25">
                        <dt className="text-[#5A5680] mb-1">Registered Email</dt>
                        <dd className="font-semibold text-[#1E1B4B] text-sm break-all">
                          {user.email}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#EAF1FF] border border-[#2563EB]/20">
                        <dt className="text-[#5A5680] mb-1">Department</dt>
                        <dd className="font-semibold text-[#1E1B4B] text-sm">
                          {studentAccount.department || 'Specified on ID submission'}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FFF6D9] border border-[#E0A526]/30">
                        <dt className="text-[#5A5680] mb-1">Academic Year</dt>
                        <dd className="font-semibold text-[#1E1B4B] text-sm">
                          {studentAccount.academicYear || 'Specified on ID submission'}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#E3F5F3] border border-[#0F9D78]/25">
                        <dt className="text-[#5A5680] mb-1">Account Sign-In Status</dt>
                        <dd className="font-semibold text-[#065F46] text-sm">
                          {isGoogleAuthenticatedUser(user)
                            ? 'Verified via Google'
                            : user.emailVerified
                              ? 'Verified'
                              : 'Unverified'}
                        </dd>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FCEAF3] border border-[#D94F91]/20">
                        <dt className="text-[#5A5680] mb-1">Account Reference ID</dt>
                        <dd className="font-mono text-[#312E59] truncate">{user.uid}</dd>
                      </div>
                    </dl>

                    {!studentAccount.rollNumber && (
                      <div className="p-4 rounded-xl bg-[#F3F4FF] border border-[#5146D8]/25 space-y-3">
                        <div>
                          <h3 className="font-display font-bold text-sm text-[#1E1B4B]">
                            Link Your Student ID / Roll Number
                          </h3>
                          <p className="text-xs text-[#5A5680] mt-0.5">
                            Bind your VVITU Roll Number once to enable Student ID + Password
                            sign-in on this dashboard.
                          </p>
                        </div>

                        {bindRollMsg && (
                          <div
                            className={`p-3 rounded-xl text-xs border ${
                              bindRollMsg.type === 'success'
                                ? 'bg-[#EAF8F4] border-[#0F9D78]/35 text-[#065F46]'
                                : 'bg-[#FCEFF6] border-[#D94F91]/40 text-[#9F1239]'
                            }`}
                          >
                            {bindRollMsg.text}
                          </div>
                        )}

                        <form
                          onSubmit={handleBindRollSubmit}
                          className="flex flex-col sm:flex-row gap-2.5"
                        >
                          <div className="relative flex-1">
                            <BadgeCheck className="w-4 h-4 text-[#5146D8] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              required
                              maxLength={VALIDATION_RULES.rollNumber.maxLength}
                              value={bindRollInput}
                              onChange={(e) => setBindRollInput(e.target.value.toUpperCase())}
                              placeholder="e.g. CS2024-001"
                              className="w-full pl-9 pr-3 py-2 text-xs font-mono uppercase text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={bindingRoll}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-all cursor-pointer"
                          >
                            {bindingRoll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Link Student ID
                          </button>
                        </form>
                      </div>
                    )}

                    {/* Linked Sign-In Methods */}
                    <div className="p-4 rounded-xl bg-[#F3F4FF]/70 border border-[#E0E2FA] space-y-3">
                      <div>
                        <h3 className="font-display font-bold text-sm text-[#1E1B4B]">
                          Portal Sign-In Methods
                        </h3>
                        <p className="text-xs text-[#5A5680] mt-0.5">
                          Both login methods open this exact Student Dashboard and preserve
                          your submissions.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-white border border-[#E0E2FA]">
                          <div className="font-semibold text-[#1E1B4B] mb-0.5">
                            Option 1: Student ID + Password
                          </div>
                          <div
                            className={
                              hasPasswordProvider && studentAccount.rollNumber
                                ? 'text-[#0F9D78] font-medium'
                                : 'text-[#5A5680]'
                            }
                          >
                            {hasPasswordProvider && studentAccount.rollNumber
                              ? `Active (${studentAccount.rollNumber})`
                              : !hasPasswordProvider
                                ? 'Set a password below to enable'
                                : 'Link Student ID above to enable'}
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-white border border-[#E0E2FA]">
                          <div className="font-semibold text-[#1E1B4B] mb-0.5">
                            Option 2: Continue with Google
                          </div>
                          <div
                            className={
                              hasGoogleProvider
                                ? 'text-[#0F9D78] font-medium'
                                : 'text-[#5A5680]'
                            }
                          >
                            {hasGoogleProvider
                              ? 'Connected via Google'
                              : 'Available with matching Google account'}
                          </div>
                        </div>
                      </div>

                      {!hasPasswordProvider && (
                        <form
                          onSubmit={handleLinkPasswordSubmit}
                          className="pt-3 border-t border-[#E0E2FA] space-y-3"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E1B4B]">
                            <KeyRound className="w-3.5 h-3.5 text-[#D94F91]" />
                            Set a Password for Student ID Login
                          </div>

                          {linkPasswordMsg && (
                            <div
                              className={`p-3 rounded-xl text-xs border ${
                                linkPasswordMsg.type === 'success'
                                  ? 'bg-[#EAF8F4] border-[#0F9D78]/35 text-[#065F46]'
                                  : 'bg-[#FCEFF6] border-[#D94F91]/40 text-[#9F1239]'
                              }`}
                            >
                              {linkPasswordMsg.text}
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="relative">
                              <Lock className="w-3.5 h-3.5 text-[#6C63A8] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type={showLinkPassword ? 'text' : 'password'}
                                required
                                minLength={8}
                                value={newLinkPassword}
                                onChange={(e) => setNewLinkPassword(e.target.value)}
                                placeholder="New password (min 8 chars)"
                                className="w-full pl-8 pr-9 py-2 text-xs text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowLinkPassword((prev) => !prev)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C63A8] hover:text-[#5146D8] cursor-pointer"
                                aria-label={
                                  showLinkPassword ? 'Hide password' : 'Show password'
                                }
                              >
                                {showLinkPassword ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>

                            <input
                              type={showLinkPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={confirmLinkPassword}
                              onChange={(e) => setConfirmLinkPassword(e.target.value)}
                              placeholder="Confirm password"
                              className="w-full px-3 py-2 text-xs text-[#1E1B4B] bg-white border border-[#E0E2FA] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5146D8]/20 focus:border-[#5146D8]"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={linkingPassword}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[linear-gradient(135deg,#D94F91_0%,#5146D8_100%)] hover:brightness-110 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-all cursor-pointer"
                          >
                            {linkingPassword && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            Enable Student ID + Password Login
                          </button>
                        </form>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => logout()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FCEFF6] hover:bg-[#D94F91] text-[#9F1239] hover:text-white border border-[#D94F91]/35 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out of Student Portal
                    </button>
                  </div>
                </section>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Hidden input for secure student portrait upload */}
      <input
        ref={profilePhotoInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        onChange={handleProfilePhotoSelected}
        className="sr-only"
        aria-label="Upload student portrait photograph"
      />
    </div>
  );
}
