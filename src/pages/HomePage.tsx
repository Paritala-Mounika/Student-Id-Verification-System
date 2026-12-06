import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Lock,
  MapPin,
  Shield,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { PortalPage } from '../components/Navbar';
import { StudentIdCard } from '../components/StudentIdCard';

interface HomePageProps {
  onNavigate: (page: PortalPage) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="bg-[linear-gradient(180deg,#EDEBFF_0%,#EAF1FF_38%,#E3F5F3_72%,#FCEAF3_100%)]">
      {/* Hero Section: Soft Lavender to Soft Blue & Soft Mint radial gradient */}
      <section className="bg-[radial-gradient(ellipse_at_top_left,#EDEBFF_0%,#EAF1FF_46%,#E3F5F3_100%)] border-b border-[#D8DAFA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center animate-fade-up">
              <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-xl bg-white/90 border border-[#D8DAFA] shadow-2xs mb-4">
                <Sparkles className="w-3.5 h-3.5 text-[#D94F91]" />
                <span className="text-xs font-bold tracking-wider text-[#5146D8] uppercase">
                  Vasireddy Venkatadri International Technological University · VVITU
                </span>
              </div>
              <h1
                className="font-display font-extrabold text-[#1E1B4B] tracking-tight leading-[1.12] mb-5"
                style={{
                  fontSize: 'clamp(2.15rem, 3.6vw, 3.15rem)',
                  textWrap: 'balance',
                }}
              >
                VVITU – Student ID{' '}
                <span className="bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] bg-clip-text text-transparent">
                  Verification System
                </span>
              </h1>
              <p className="text-base sm:text-lg text-[#433F6B] leading-relaxed max-w-xl mb-8">
                Secure Campus Identity Verification Portal. Students submit their
                academic details and college ID card through a protected workflow, while
                VVITU Registrar administrators manually verify records with transparent
                remarks and persistent audit history.
              </p>

              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate('student')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_100%)] hover:brightness-110 text-white text-sm font-semibold rounded-xl shadow-md shadow-[#5146D8]/25 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Student Login
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-white/95 hover:bg-[#E3F5F3] text-[#168AAD] border border-[#168AAD]/40 hover:border-[#0F9D78] text-sm font-semibold rounded-xl shadow-2xs transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Admin Login
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-[#D8DAFA] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#433F6B]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#5146D8]" />
                  Manual Registrar Review
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#0F9D78]" />
                  Protected ID Card Storage
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#D94F91]" />
                  Persistent Audit History
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full rounded-2xl overflow-hidden border border-[#D8DAFA] bg-white/95 p-2 shadow-xl shadow-[#5146D8]/12">
                <div className="relative w-full aspect-[16/10] lg:aspect-auto lg:h-full min-h-[260px] lg:min-h-[420px] rounded-xl overflow-hidden bg-[#1E1B4B]">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-11-28_at_9.00.24_AM_985d0228.jpeg"
                    alt="Vasireddy Venkatadri International Technological University (VVIT) campus building"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                  <div
                    className="absolute inset-0 bg-[linear-gradient(180deg,rgba(30,27,75,0.06)_0%,rgba(30,27,75,0.22)_52%,rgba(30,27,75,0.84)_100%)]"
                    aria-hidden="true"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 text-white">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E3F5F3] bg-[#1E1B4B]/65 backdrop-blur-xs border border-white/20 px-2.5 py-1 rounded-lg mb-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Nambur, Guntur, Andhra Pradesh
                    </div>
                    <p className="font-display font-bold text-sm sm:text-base text-white leading-snug">
                      Vasireddy Venkatadri International Technological University
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Portal Quick-Colour Role Overview Strip */}
      <section className="bg-[linear-gradient(90deg,#FFF0E5_0%,#FFF6D9_35%,#E3F5F3_70%,#FCEAF3_100%)] border-b border-[#E5E0F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="text-left p-4 rounded-2xl bg-[#EDEBFF]/90 hover:bg-[#EDEBFF] border border-[#5146D8]/25 shadow-2xs transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5146D8]">
                Student Dashboard
              </div>
              <div className="font-display font-bold text-sm text-[#1E1B4B] mt-1">
                Submit &amp; Track ID Requests
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="text-left p-4 rounded-2xl bg-[#EAF1FF]/90 hover:bg-[#EAF1FF] border border-[#2563EB]/25 shadow-2xs transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                Admin Console
              </div>
              <div className="font-display font-bold text-sm text-[#1E1B4B] mt-1">
                Verify Pending Registrations
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="text-left p-4 rounded-2xl bg-[#E3F5F3]/95 hover:bg-[#E3F5F3] border border-[#0F9D78]/25 shadow-2xs transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F9D78]">
                ID Verification
              </div>
              <div className="font-display font-bold text-sm text-[#1E1B4B] mt-1">
                Side-by-Side Registry Check
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('about')}
              className="text-left p-4 rounded-2xl bg-[#FCEAF3]/95 hover:bg-[#FCEAF3] border border-[#D94F91]/25 shadow-2xs transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D94F91]">
                Audit &amp; Security
              </div>
              <div className="font-display font-bold text-sm text-[#1E1B4B] mt-1">
                Explore Role Architecture
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Core Workflow & Features: Soft Mint to Soft Lavender-Pink pastel flow */}
      <section className="bg-[linear-gradient(180deg,#EAF1FF_0%,#EDEBFF_52%,#FCEAF3_100%)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-bold tracking-wider text-[#168AAD] uppercase mb-2">
              Verification Workflow
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#1E1B4B] tracking-tight mb-3">
              Built for Accountability from Submission to Approval
            </h2>
            <p className="text-sm sm:text-base text-[#433F6B] leading-relaxed">
              Every VVITU verification request follows a structured review pipeline so
              students always see their current status and administrators have complete
              context before recording a decision.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Primary Feature Card */}
            <div className="lg:col-span-7 bg-white border border-[#D8DAFA] rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col">
              <div className="h-1.5 w-full bg-[linear-gradient(90deg,#5146D8_0%,#2563EB_100%)]" />
              <div className="p-6 sm:p-8 flex-1">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <span className="text-xs font-mono font-bold text-[#5146D8] bg-[#EDEBFF] px-2.5 py-1 rounded-lg">
                    01. STUDENT PORTAL SUBMISSION
                  </span>
                  <span className="w-9 h-9 rounded-xl bg-[#EDEBFF] text-[#5146D8] flex items-center justify-center">
                    <FileCheck2 className="w-5 h-5" />
                  </span>
                </div>
                <h3 className="font-display font-bold text-xl text-[#1E1B4B] mb-2.5">
                  Structured Academic Details &amp; Secure ID Upload
                </h3>
                <p className="text-sm text-[#433F6B] leading-relaxed mb-6">
                  Authenticated students enter their official roll number, full name,
                  department, and academic year alongside a clear image of their VVITU
                  college ID card with instant preview before submission.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#312E59]">
                  <div className="p-4 rounded-xl bg-[#E3F5F3] border border-[#0F9D78]/25">
                    <div className="font-semibold text-[#065F46] mb-1">
                      Validated File Handling
                    </div>
                    <p className="text-[#312E59]">
                      Accepts JPG, JPEG, and PNG ID card images up to 5 MB with server-side
                      signature verification.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FFF0E5] border border-[#E87936]/30">
                    <div className="font-semibold text-[#9A3412] mb-1">
                      Live Status &amp; Remarks
                    </div>
                    <p className="text-[#312E59]">
                      Track Pending, Approved, Rejected, or Details Mismatch outcomes and
                      read Admin remarks anytime.
                    </p>
                  </div>
                </div>
              </div>
              <div className="border-t border-[#D8DAFA] bg-[linear-gradient(135deg,#FDECEF_0%,#EDEBFF_55%,#EAF1FF_100%)] p-6 flex items-center justify-center">
                <StudentIdCard
                  fullName="Sample Student Name"
                  branch="B.Tech – CSE (AI & DS)"
                  academicYear="2025–29"
                  rollNumber="25BQ1A4201"
                  isSamplePreview
                  compact
                />
              </div>
            </div>

            {/* Secondary Feature Column */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="bg-white border border-[#BFE7E2] rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex-1 flex flex-col">
                <div className="h-44 border-b border-[#BFE7E2] bg-[linear-gradient(135deg,#E3F5F3_0%,#EAF1FF_55%,#EDEBFF_100%)] p-5 flex flex-col justify-center gap-3">
                  <div className="flex items-center justify-between gap-2 bg-white/95 border border-[#B2E2DA] rounded-xl px-3.5 py-2.5 shadow-2xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#5146D8]">
                        Submitted Profile
                      </div>
                      <div className="text-xs font-semibold text-[#1E1B4B]">
                        Roll No. · Branch · ID Photo
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-[#168AAD] bg-[#EAF1FF] px-2 py-0.5 rounded-md">
                      Student
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white/95 border border-[#B2E2DA] rounded-xl px-3.5 py-2.5 shadow-2xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#0F9D78]">
                        Official Registry Check
                      </div>
                      <div className="text-xs font-semibold text-[#1E1B4B]">
                        Approved · Rejected · Mismatch
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-[#065F46] bg-[#E3F5F3] px-2 py-0.5 rounded-md">
                      Registrar
                    </span>
                  </div>
                </div>
                <div className="p-6 flex-1">
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <span className="text-xs font-mono font-bold text-[#0F9D78] bg-[#E3F5F3] px-2.5 py-1 rounded-lg">
                      02. MANUAL ADMIN REVIEW
                    </span>
                    <span className="w-9 h-9 rounded-xl bg-[#E3F5F3] text-[#0F9D78] flex items-center justify-center">
                      <UserCheck className="w-5 h-5" />
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-[#1E1B4B] mb-2">
                    Side-by-Side Registry Comparison
                  </h3>
                  <p className="text-sm text-[#433F6B] leading-relaxed">
                    Administrators manually inspect the uploaded ID card alongside the
                    official Student Registry record before recording Approved, Rejected, or
                    Details Mismatch decisions.
                  </p>
                </div>
              </div>

              <div className="bg-[linear-gradient(135deg,#5146D8_0%,#2563EB_52%,#D94F91_100%)] text-white rounded-2xl p-6 shadow-md shadow-[#5146D8]/20">
                <div className="flex items-center justify-between gap-4 mb-3">
                  <span className="text-xs font-mono font-semibold text-white bg-white/15 px-2.5 py-1 rounded-lg">
                    03. AUDIT &amp; PROTECTION
                  </span>
                  <span className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center">
                    <Lock className="w-5 h-5" />
                  </span>
                </div>
                <h3 className="font-display font-bold text-lg text-white mb-2">
                  Role-Separated Access Control
                </h3>
                <p className="text-sm text-white/90 leading-relaxed mb-4">
                  Student submissions remain strictly scoped to the submitting account,
                  while university registry lookups and approval actions are enforced by
                  database security rules.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  Read System Architecture
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Supporting Capabilities Row with Individual Pastel Card Surfaces */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
            <div className="bg-[#FFF0E5] border border-[#F6C8A5] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
              <span className="w-10 h-10 rounded-xl bg-white text-[#E87936] shadow-2xs flex items-center justify-center mb-3.5">
                <ClipboardCheck className="w-5 h-5" />
              </span>
              <h3 className="font-display font-semibold text-base text-[#1E1B4B] mb-1.5">
                Zero Automated OCR Guesswork
              </h3>
              <p className="text-sm text-[#433F6B] leading-relaxed">
                Every approval or mismatch flag is explicitly verified and signed off by an
                authorized VVITU administrator.
              </p>
            </div>
            <div className="bg-[#FCEAF3] border border-[#F3BDDA] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
              <span className="w-10 h-10 rounded-xl bg-white text-[#D94F91] shadow-2xs flex items-center justify-center mb-3.5">
                <Shield className="w-5 h-5" />
              </span>
              <h3 className="font-display font-semibold text-base text-[#1E1B4B] mb-1.5">
                Authenticated Image Delivery
              </h3>
              <p className="text-sm text-[#433F6B] leading-relaxed">
                Uploaded ID cards are stored outside public web directories and served only
                to the owning student or verified Admin.
              </p>
            </div>
            <div className="bg-[#E3F5F3] border border-[#B2E2DA] rounded-2xl p-6 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
              <span className="w-10 h-10 rounded-xl bg-white text-[#0F9D78] shadow-2xs flex items-center justify-center mb-3.5">
                <CheckCircle2 className="w-5 h-5" />
              </span>
              <h3 className="font-display font-semibold text-base text-[#1E1B4B] mb-1.5">
                Immutable Verification Ledger
              </h3>
              <p className="text-sm text-[#433F6B] leading-relaxed">
                Every status transition and remark is permanently recorded in Firestore so
                decisions persist across sessions.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
