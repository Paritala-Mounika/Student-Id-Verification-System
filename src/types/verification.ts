import type { Timestamp } from 'firebase/firestore';

export type AcademicYear =
  | '1st Year'
  | '2nd Year'
  | '3rd Year'
  | '4th Year'
  | 'Postgraduate';

export type VerificationStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Details Mismatch';

export type AccountVerificationStatus =
  | 'Pending Admin Verification'
  | 'Approved'
  | 'Rejected'
  | 'Details Mismatch';

export type EnrollmentStatus = 'Active' | 'Graduated' | 'Suspended';

export const ACADEMIC_YEARS: AcademicYear[] = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  'Postgraduate',
];

export const DEPARTMENTS: string[] = [
  'B.Tech – CSE (AI & DS)',
  'B.Tech – CSE',
  'B.Tech – CSE (AI & ML)',
  'B.Tech – IT',
  'B.Tech – ECE',
  'B.Tech – EEE',
  'B.Tech – Mechanical',
  'B.Tech – Civil',
  'Computer Science & Engineering',
  'Electrical & Electronics Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Information Technology',
  'Business Administration',
  'Biotechnology',
  'Mathematics & Data Science',
];

export const VERIFICATION_STATUSES: VerificationStatus[] = [
  'Pending',
  'Approved',
  'Rejected',
  'Details Mismatch',
];

// Synced verbatim with firebase-blueprint.json
export const VALIDATION_RULES = {
  rollNumber: {
    minLength: 3,
    maxLength: 20,
    pattern: /^[A-Z0-9-]+$/,
  },
  studentName: {
    minLength: 2,
    maxLength: 100,
  },
  department: {
    minLength: 2,
    maxLength: 100,
  },
  email: {
    minLength: 5,
    maxLength: 120,
  },
  adminRemarks: {
    maxLength: 500,
  },
  batchPeriod: {
    maxLength: 25,
    pattern: /^[0-9A-Za-z\s\-–—]+$/,
  },
} as const;

export const ROOT_ADMIN_EMAIL = 'paritalamounika6@gmail.com';

export interface StudentRecord {
  rollNumber: string;
  fullName: string;
  department: string;
  academicYear: AcademicYear;
  email: string;
  enrollmentStatus: EnrollmentStatus;
  photoUrl?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'registrar' | 'super_admin';
  createdAt?: Timestamp;
}

export interface StudentAccount {
  uid: string;
  rollNumber?: string;
  email: string;
  fullName: string;
  department?: string;
  academicYear?: AcademicYear;
  batchPeriod?: string;
  profilePhotoUrl?: string;
  role: 'student';
  authProvider: 'google' | 'password';
  enrollmentStatus?: EnrollmentStatus;
  verificationStatus?: AccountVerificationStatus;
  verificationRemarks?: string;
  verificationUpdatedAt?: Timestamp;
  registeredAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface IdSubmission {
  id: string;
  studentUid: string;
  studentEmail: string;
  rollNumber: string;
  studentName: string;
  department: string;
  academicYear: AcademicYear;
  idCardImageUrl: string;
  idCardFileId: string;
  status: VerificationStatus;
  adminRemarks: string;
  reviewedByUid: string;
  reviewedByEmail: string;
  reviewedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VerificationRecord {
  id: string;
  submissionId: string;
  studentUid: string;
  rollNumber: string;
  studentName: string;
  previousStatus: 'None' | VerificationStatus | AccountVerificationStatus;
  newStatus: VerificationStatus | AccountVerificationStatus;
  remarks: string;
  actorUid: string;
  actorEmail: string;
  actorRole: 'student' | 'admin';
  createdAt?: Timestamp;
}

export const SAMPLE_STUDENT_RECORDS: Omit<StudentRecord, 'createdAt' | 'updatedAt'>[] = [
  {
    rollNumber: '20456789',
    fullName: 'Sarah E. Jenkins',
    department: 'Computer Science & Engineering',
    academicYear: '2nd Year',
    email: 'sarah.jenkins@university.edu',
    enrollmentStatus: 'Active',
  },
  {
    rollNumber: 'CS2024-001',
    fullName: 'Aarav Sharma',
    department: 'Computer Science & Engineering',
    academicYear: '3rd Year',
    email: 'aarav.sharma@university.edu',
    enrollmentStatus: 'Active',
  },
  {
    rollNumber: 'EC2023-042',
    fullName: 'Maya Patel',
    department: 'Electrical & Electronics Engineering',
    academicYear: '4th Year',
    email: 'maya.patel@university.edu',
    enrollmentStatus: 'Active',
  },
  {
    rollNumber: 'IT2025-018',
    fullName: 'Daniel O. Brooks',
    department: 'Information Technology',
    academicYear: '1st Year',
    email: 'daniel.brooks@university.edu',
    enrollmentStatus: 'Active',
  },
  {
    rollNumber: 'ME2022-109',
    fullName: 'Priya Nair',
    department: 'Mechanical Engineering',
    academicYear: '4th Year',
    email: 'priya.nair@university.edu',
    enrollmentStatus: 'Graduated',
  },
  {
    rollNumber: 'DS2025-007',
    fullName: 'Elena Vance',
    department: 'Mathematics & Data Science',
    academicYear: 'Postgraduate',
    email: 'elena.vance@university.edu',
    enrollmentStatus: 'Active',
  },
];
