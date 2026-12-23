import type { ExpenseClaimProgressDto, ExpenseClaimState } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';

export const STATE_TONE: Readonly<Record<ExpenseClaimState, StatusTone>> = {
  draft: 'neutral',
  submitted: 'warning',
  manager_approved: 'info',
  approved: 'success',
  rejected: 'danger',
  reimbursed: 'success',
};

/** FN5: a claim's steps past its draft, each with its day, and a rejection with its reason. */
export function ClaimProgress({ progress }: { progress: ExpenseClaimProgressDto | undefined }) {
  const t = useTranslations('expenses.progress');
  if (progress === undefined) return null;
  const steps = [
    progress.managerApprovedAt === null
      ? null
      : t('managerApproved', { date: formatDate(progress.managerApprovedAt) }),
    progress.approvedAt === null ? null : t('approved', { date: formatDate(progress.approvedAt) }),
    progress.rejectedAt === null
      ? null
      : t('rejected', {
          date: formatDate(progress.rejectedAt),
          reason: progress.rejectionReason ?? '',
        }),
    progress.reimbursedAt === null
      ? null
      : t('reimbursed', { date: formatDate(progress.reimbursedAt) }),
  ].filter((step): step is string => step !== null);
  if (steps.length === 0) return null;
  return (
    <ul className="flex flex-col text-sm">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ul>
  );
}
