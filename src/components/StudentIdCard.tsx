import React from 'react';
import { Camera, MapPin, User } from 'lucide-react';
import { ProtectedIdImage } from './ProtectedIdImage';

export interface StudentIdCardProps {
  fullName: string;
  branch: string;
  academicYear: string;
  rollNumber: string;
  place?: string;
  photoUrl?: string | null;
  previewImageSrc?: string | null;
  isSamplePreview?: boolean;
  compact?: boolean;
  onUploadPhoto?: () => void;
  uploadingPhoto?: boolean;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function VvitCrestLogo({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="30" fill="#FFFFFF" stroke="#FDECEF" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="25.5" fill="#FCE5E8" stroke="#D93D38" strokeWidth="1.5" />
      <path
        d="M17 20C17 18.8954 17.8954 18 19 18H45C46.1046 18 47 18.8954 47 20V33.5C47 42.3 39.8 48.2 32 51C24.2 48.2 17 42.3 17 33.5V20Z"
        fill="#D93D38"
      />
      <path
        d="M21.5 23.5L27.5 40.5L32 28.5L36.5 40.5L42.5 23.5"
        stroke="#FFFFFF"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="14" r="2" fill="#D93D38" />
    </svg>
  );
}

export function StudentIdCard({
  fullName,
  branch,
  academicYear,
  rollNumber,
  place = 'Nambur, Guntur, Andhra Pradesh, India',
  photoUrl,
  previewImageSrc,
  isSamplePreview = false,
  compact = false,
  onUploadPhoto,
  uploadingPhoto = false,
}: StudentIdCardProps) {
  const displayName = fullName.trim() || 'Student Name';
  const displayBranch = branch.trim() || 'Branch Not Set';
  const displayYear = academicYear.trim() || 'Academic Year';
  const displayRoll = rollNumber.trim() || 'UNLINKED';
  const initials = getInitials(displayName);

  const hasProtectedPhoto = Boolean(photoUrl && photoUrl.startsWith('/api/uploads/'));
  const hasDirectPreview = Boolean(previewImageSrc);

  return (
    <div
      className={`relative w-full ${
        compact ? 'max-w-[290px]' : 'max-w-[332px]'
      } mx-auto rounded-[22px] overflow-hidden bg-white border border-[#E65550]/45 shadow-lg shadow-[#D93D38]/15 select-none`}
    >
      {/* Top Coral-Red Header Band with Lanyard Slot */}
      <div className="bg-[linear-gradient(135deg,#D93D38_0%,#E95B55_100%)] px-4 pt-2.5 pb-3 text-center relative">
        <div
          className="w-12 h-2 rounded-full bg-white/85 mx-auto mb-2 shadow-inner"
          aria-hidden="true"
        />
        <div className="text-[10px] font-bold tracking-[0.22em] text-white/95 uppercase">
          {isSamplePreview ? 'VVITU Student ID Card Layout' : 'Student Identity Card'}
        </div>
      </div>

      {/* TOP SECTION: Portrait Photo + Full Name + Branch + Academic Year */}
      <div className="bg-[linear-gradient(180deg,#FDECEF_0%,#FFF6F7_58%,#FFFFFF_100%)] px-5 pt-5 pb-4 text-center">
        <div className="relative mx-auto w-28 h-34 sm:w-32 sm:h-38 rounded-2xl overflow-hidden border-[3px] border-[#D93D38] bg-white shadow-md shadow-[#D93D38]/15">
          {hasDirectPreview ? (
            <img
              src={previewImageSrc || ''}
              alt={`Portrait of ${displayName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          ) : hasProtectedPhoto ? (
            <ProtectedIdImage
              src={photoUrl || ''}
              alt={`Student portrait of ${displayName}`}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full bg-[linear-gradient(180deg,#FDECEF_0%,#FAD5DC_100%)] flex flex-col items-center justify-center p-2">
              <div className="w-12 h-12 rounded-full bg-white/90 border border-[#E65550]/35 flex items-center justify-center text-[#C9332E] font-display font-bold text-lg shadow-2xs mb-1">
                {displayName !== 'Student Name' ? (
                  initials
                ) : (
                  <User className="w-6 h-6 text-[#C9332E]" />
                )}
              </div>
              <span className="text-[10px] font-semibold text-[#9F2420] leading-tight">
                {isSamplePreview ? 'Student Photo' : 'No Portrait Uploaded'}
              </span>
            </div>
          )}

          {onUploadPhoto && (
            <button
              type="button"
              onClick={onUploadPhoto}
              disabled={uploadingPhoto}
              title="Upload or change portrait photo"
              className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-[#D93D38] hover:bg-[#B82D29] text-white shadow-md flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <h3 className="mt-3.5 font-display font-extrabold text-lg sm:text-[19px] leading-snug text-[#7A1815] tracking-tight break-words">
          {displayName}
        </h3>

        <div className="mt-2 space-y-1 text-xs">
          <div className="font-semibold text-[#3C1E22] bg-[#FDECEF] border border-[#F5BFC6] rounded-lg px-3 py-1 inline-block max-w-full">
            <span className="text-[#B82D29] font-bold">Branch:</span>{' '}
            <span>{displayBranch}</span>
          </div>
          <div className="text-[#5C3136] font-semibold">
            <span className="text-[#B82D29] font-bold">Academic Year:</span>{' '}
            <span className="tabular-nums">{displayYear}</span>
          </div>
        </div>
      </div>

      {/* Hairline Light-Pink Divider */}
      <div className="mx-5 h-px bg-[linear-gradient(90deg,transparent_0%,#F2B8C0_50%,transparent_100%)]" />

      {/* MIDDLE SECTION: Student Roll Number + Place */}
      <div className="bg-white px-5 py-3.5 text-center space-y-2.5">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#A83834] mb-1">
            Roll Number
          </div>
          <div className="inline-block font-mono font-extrabold text-base sm:text-[17px] tracking-wider text-[#B82D29] bg-[#FDECEF] border border-[#F2A7B0] rounded-xl px-4 py-1.5 shadow-2xs tabular-nums">
            {displayRoll}
          </div>
        </div>

        <div className="flex items-start justify-center gap-1.5 text-[11px] font-medium text-[#5C3136] pt-0.5">
          <MapPin className="w-3.5 h-3.5 text-[#D93D38] shrink-0 mt-0.5" />
          <span className="leading-snug">{place}</span>
        </div>
      </div>

      {/* BOTTOM SECTION: VVIT Logo, University Name & Branded Coral-Red Footer */}
      <div className="bg-[linear-gradient(135deg,#D93D38_0%,#E65550_55%,#C9332E_100%)] text-white px-4 py-3.5 border-t-2 border-[#FDECEF]">
        <div className="flex items-center gap-3">
          <VvitCrestLogo className="w-11 h-11 shrink-0 drop-shadow-sm" />
          <div className="min-w-0 text-left">
            <div className="font-display font-extrabold text-[11px] sm:text-xs leading-tight tracking-wide uppercase text-white">
              Vasireddy Venkatadri
            </div>
            <div className="font-display font-bold text-[10px] sm:text-[11px] leading-tight text-[#FDECEF] mt-0.5">
              International Technological University
            </div>
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/25 flex items-center justify-between gap-2 text-[9.5px] font-medium text-[#FDECEF] tracking-wide">
          <span>VVITU · Nambur, Guntur</span>
          <span>Andhra Pradesh, India</span>
        </div>
      </div>
    </div>
  );
}
