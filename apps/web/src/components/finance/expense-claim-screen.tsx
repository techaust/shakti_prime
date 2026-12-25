'use client';

import type { ExpenseApprovalClaimDto, ExpenseApprovalLineDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  toast,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import {
  accountsApproveExpenseClaim,
  managerApproveExpenseClaim,
} from '../../actions/expense-approval';
import { EXPENSE_STATE_TONE, expenseClaimsHref } from '../../screens/expense-approval';
import { formatDate, formatDateTime, formatRupees } from '../../screens/format';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';

// The reason dialog loads on first use.
const RejectClaimDialog = dynamic(() =>
  import('./expense-dialogs').then((m) => m.RejectClaimDialog),
);

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/**
 * `/finance/expenses/[id]` (FN5, docs/03-roadmap-appendix/phase5.md §8.1): one claim as its
 * approvers see it: its lines with their category, day, amount, job or overhead and receipt, each
 * line over its limit with the limit it had when sent and by how much it is over; who took each
 * step and when; and Approve (named for the step) and Reject for whoever may take them, never on
 * their own claim.
 */
export function ExpenseClaimScreen({
  claim,
  company,
}: {
  claim: ExpenseApprovalClaimDto;
  company: string;
}) {
  const t = useTranslations('finance.expenses');
  const router = useRouter();
  const manager = useCommand(managerApproveExpenseClaim);
  const accounts = useCommand(accountsApproveExpenseClaim);
  const receipt = useOpenFile();
  const [rejecting, setRejecting] = useState<{ returnFocusTo: ReturnFocusTo } | undefined>();
  const rejectButton = useRef<HTMLButtonElement>(null);
  const input = { id: claim.id, entityId: claim.entityId };

  function done(message: string) {
    toast.success(message);
    router.refresh();
  }

  const columns: DataGridColumn<ExpenseApprovalLineDto>[] = [
    {
      id: 'category',
      header: t('lineColumns.category'),
      primary: true,
      cell: (l) => (
        <span className="flex flex-col">
          <span>{t(`categories.${l.category}`)}</span>
          <span className="text-text-muted text-sm">{l.description}</span>
        </span>
      ),
    },
    { id: 'day', header: t('lineColumns.day'), cell: (l) => formatDate(l.spentOn) },
    {
      id: 'amount',
      header: t('lineColumns.amount'),
      numeric: true,
      cell: (l) => formatRupees(l.amount),
    },
    {
      id: 'for',
      header: t('lineColumns.for'),
      cell: (l) =>
        l.project === null
          ? t('overhead')
          : l.project.projectNo === null
            ? t('aJob')
            : t('job', { number: l.project.projectNo }),
    },
    {
      id: 'limit',
      header: t('lineColumns.limit'),
      cell: (l) =>
        l.overLimit && l.policyLimit !== null && l.overBy !== null ? (
          <StatusBadge tone="warning">
            {t('overBy', { over: formatRupees(l.overBy), limit: formatRupees(l.policyLimit) })}
          </StatusBadge>
        ) : (
          <span className="text-text-muted">
            {l.policyLimit === null
              ? t('noLimit')
              : t('withinLimitOf', { limit: formatRupees(l.policyLimit) })}
          </span>
        ),
    },
    {
      id: 'receipt',
      header: <span className="sr-only">{t('lineColumns.receipt')}</span>,
      align: 'end',
      cell: (l) =>
        l.receiptFileId === null ? null : (
          <Button
            variant="ghost"
            size="sm"
            pending={receipt.opening}
            aria-label={t('openReceiptLabel', {
              category: t(`categories.${l.category}`),
              day: formatDate(l.spentOn),
            })}
            onClick={() => {
              if (l.receiptFileId !== null) receipt.open(l.receiptFileId);
            }}
          >
            {t('openReceipt')}
          </Button>
        ),
    },
  ];

  const actions = (
    <>
      <Button asChild variant="secondary">
        <Link href={expenseClaimsHref(claim.entityId, 'waiting')}>{t('backToList')}</Link>
      </Button>
      {claim.can.managerApprove ? (
        <Button
          pending={manager.pending}
          onClick={() => {
            manager.run(input, () => {
              done(t('managerApproved'));
            });
          }}
        >
          {t('approveManager')}
        </Button>
      ) : null}
      {claim.can.accountsApprove ? (
        <Button
          pending={accounts.pending}
          onClick={() => {
            accounts.run(input, () => {
              done(t('accountsApproved'));
            });
          }}
        >
          {t('approveAccounts')}
        </Button>
      ) : null}
      {claim.can.reject ? (
        <Button
          ref={rejectButton}
          variant="secondary"
          onClick={() => {
            setRejecting({ returnFocusTo: () => [rejectButton.current] });
          }}
        >
          {t('reject')}
        </Button>
      ) : null}
    </>
  );

  const step = (s: { by: string; at: string } | null) =>
    s === null ? t('notYet') : t('stepBy', { name: s.by, when: formatDateTime(s.at) });

  return (
    <PageLayout
      width="detail"
      title={t('claimTitle', { person: claim.person })}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={EXPENSE_STATE_TONE[claim.state]}>
            {t(`states.${claim.state}`)}
          </StatusBadge>
          <span>{t('sentOn', { date: formatDate(claim.submittedAt), company })}</span>
          {claim.mine ? <span>{t('yoursNote')}</span> : null}
        </span>
      }
      actions={actions}
    >
      <FailureMessage failure={manager.failure ?? accounts.failure ?? receipt.failure} />
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label={t('fields.total')}>{formatRupees(claim.total)}</Fact>
        <Fact label={t('fields.sent')}>{formatDateTime(claim.submittedAt)}</Fact>
        <Fact label={t('fields.manager')}>{step(claim.managerApproval)}</Fact>
        <Fact label={t('fields.accounts')}>{step(claim.accountsApproval)}</Fact>
        {claim.rejection === null ? null : (
          <Fact label={t('fields.rejected')}>
            {t('rejectedBy', {
              name: claim.rejection.by,
              when: formatDateTime(claim.rejection.at),
              reason: claim.rejection.reason,
            })}
          </Fact>
        )}
        {claim.reimbursedAt === null ? null : (
          <Fact label={t('fields.paid')}>{formatDate(claim.reimbursedAt)}</Fact>
        )}
      </dl>
      <DataGrid
        caption={t('linesCaption')}
        columns={columns}
        rows={claim.lines}
        rowKey={(l) => l.id}
        empty={<EmptyState message={t('noLines')} />}
      />
      {rejecting === undefined ? null : (
        <RejectClaimDialog
          claim={claim}
          returnFocusTo={rejecting.returnFocusTo}
          onClose={() => {
            setRejecting(undefined);
          }}
          onDone={() => {
            setRejecting(undefined);
            done(t('rejected'));
          }}
        />
      )}
    </PageLayout>
  );
}
