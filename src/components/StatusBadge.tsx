import { AlertCircle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type {
  AccountVerificationStatus,
  VerificationStatus,
} from '../types/verification';

interface StatusBadgeProps {
  status: VerificationStatus | AccountVerificationStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  switch (status) {
    case 'Approved':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#E3F5F3] text-[#065F46] border border-[#0F9D78]/35 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#0F9D78] shrink-0" />
          Approved
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FCEAF3] text-[#9F1239] border border-[#D94F91]/40 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5 text-[#D94F91] shrink-0" />
          Rejected
        </span>
      );
    case 'Details Mismatch':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FFF0E5] text-[#9A3412] border border-[#E87936]/45 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5 text-[#E87936] shrink-0" />
          Details Mismatch
        </span>
      );
    case 'Pending Admin Verification':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FFF6D9] text-[#78350F] border border-[#E0A526]/55 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
          Pending Admin Verification
        </span>
      );
    case 'Pending':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FFF6D9] text-[#78350F] border border-[#E0A526]/55 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
          Pending
        </span>
      );
  }
}
