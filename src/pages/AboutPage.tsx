import { ArrowRight, Database, FileLock2, ShieldCheck, UserCheck } from 'lucide-react';
import type { PortalPage } from '../components/Navbar';

interface AboutPageProps {
  onNavigate: (page: PortalPage) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[linear-gradient(135deg,#EAF1FF_0%,#EDEBFF_50%,#E3F5F3_100%)]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 animate-fade-up">
        <div className="mb-10 bg-white/95 border border-[#D8DAFA] rounded-2xl p-7 sm:p-9 shadow-sm">
          <p className="text-xs font-bold tracking-wider text-[#5146D8] uppercase mb-2">
            Vasireddy Venkatadri International Technological University
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#1E1B4B] tracking-tight mb-4">
            About{' '}
            <span className="bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] bg-clip-text text-transparent">
              VVITU – Student ID Verification System
            </span>
          </h1>
          <p className="text-base text-[#433F6B] leading-relaxed max-w-3xl">
            Designed as the Secure Campus Identity Verification Portal for VVITU, this
            system connects students and university registrar administrators in a
            transparent, auditable manual review workflow backed by Firebase
            Authentication, Cloud Firestore, and protected Express file storage.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
          <div className="bg-[#EDEBFF] border border-[#C9C5FA] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
            <div className="flex items-center gap-3 mb-3">
              <span className="w-10 h-10 rounded-xl bg-white text-[#5146D8] shadow-2xs flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </span>
              <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                Human-Verified Governance
              </h2>
            </div>
            <p className="text-sm text-[#433F6B] leading-relaxed">
              No automated optical character recognition or synthetic approvals are used.
              Administrators inspect the uploaded physical college ID card photograph
              alongside VVITU&apos;s official student record before approving, rejecting, or
              flagging a details mismatch.
            </p>
          </div>

          <div className="bg-[#E3F5F3] border border-[#B2E2DA] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
            <div className="flex items-center gap-3 mb-3">
              <span className="w-10 h-10 rounded-xl bg-white text-[#0F9D78] shadow-2xs flex items-center justify-center">
                <Database className="w-5 h-5" />
              </span>
              <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                Persistent Four-Collection Schema
              </h2>
            </div>
            <p className="text-sm text-[#433F6B] leading-relaxed">
              Data is persisted across four Firestore collections:{' '}
              <code className="font-mono text-xs bg-white/90 text-[#065F46] px-1.5 py-0.5 rounded">
                students
              </code>{' '}
              for official records,{' '}
              <code className="font-mono text-xs bg-white/90 text-[#065F46] px-1.5 py-0.5 rounded">
                admins
              </code>{' '}
              for authorized reviewers,{' '}
              <code className="font-mono text-xs bg-white/90 text-[#065F46] px-1.5 py-0.5 rounded">
                idSubmissions
              </code>{' '}
              for requests, and{' '}
              <code className="font-mono text-xs bg-white/90 text-[#065F46] px-1.5 py-0.5 rounded">
                verificationRecords
              </code>{' '}
              for immutable audit history.
            </p>
          </div>

          <div className="bg-[#FFF0E5] border border-[#F6C8A5] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
            <div className="flex items-center gap-3 mb-3">
              <span className="w-10 h-10 rounded-xl bg-white text-[#E87936] shadow-2xs flex items-center justify-center">
                <FileLock2 className="w-5 h-5" />
              </span>
              <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                Authenticated File Storage
              </h2>
            </div>
            <p className="text-sm text-[#433F6B] leading-relaxed">
              Student ID images are validated by binary file signature on the Node.js
              backend and stored securely with randomized UUID identifiers. Image retrieval
              requires a valid Firebase ID token belonging either to the uploader or an
              authorized Admin.
            </p>
          </div>

          <div className="bg-[#FCEAF3] border border-[#F3BDDA] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
            <div className="flex items-center gap-3 mb-3">
              <span className="w-10 h-10 rounded-xl bg-white text-[#D94F91] shadow-2xs flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <h2 className="font-display font-bold text-lg text-[#1E1B4B]">
                Strict Role Boundaries
              </h2>
            </div>
            <p className="text-sm text-[#433F6B] leading-relaxed">
              Firestore security rules enforce that students may only view and create their
              own submissions in Pending status, while only verified Administrators can read
              the full queue, access official student records, and issue status updates.
            </p>
          </div>
        </div>

        <div className="bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] text-white rounded-2xl p-8 shadow-lg shadow-[#5146D8]/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h2 className="font-display font-bold text-xl mb-1.5">
              Ready to access the VVITU Verification Portal?
            </h2>
            <p className="text-sm text-white/90">
              Submit an ID verification request as a student or review pending records in
              the Admin Portal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-[#EDEBFF] text-[#5146D8] text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              Student Portal
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F9D78] hover:bg-[#0A7B5D] text-white text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
