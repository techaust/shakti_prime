'use client';

import type {
  ExpenseClaimDto,
  ExpenseClaimProgressDto,
  ExpenseLineDto,
  ExpenseProjectOptionDto,
} from '@shakti/contracts';
import { Button, DataGrid, EmptyState, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type ReactNode } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { ClaimProgress, STATE_TONE } from './claim-text';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/**
 * A claim its person has sent, to be read (My expenses): its spends with their receipts, where it
 * stands with each step's day, and why it was turned down. One turned down can be copied into a
 * new claim, receipts included; once a claim holds its receipts (`copiedTo`), that claim is shown
 * instead, so nobody is led to photograph the same bills again.
 */
export function ClaimView({
  claim,
  progress,
  company,
  jobs,
  copiedTo,
  onCopy,
  onOpenCopy,
  onClose,
}: {
  claim: ExpenseClaimDto;
  progress: ExpenseClaimProgressDto | undefined;
  /** The company's name, when the person claims in several. */
  company: string | undefined;
  jobs: readonly ExpenseProjectOptionDto[];
  /** The person's claim that holds its receipts now, when it was turned down and copied. */
  copiedTo: ExpenseClaimDto | undefined;
  onCopy: () => void;
  onOpenCopy: (claim: ExpenseClaimDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('expenses');
  const receipt = useOpenFile();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  function jobOf(line: ExpenseLineDto): string {
    if (line.projectId === null) return t('overhead');
    const job = jobs.find((p) => p.id === line.projectId);
    return job === undefined ? t('aJob') : t('job', { number: job.projectNo });
  }

  const columns: DataGridColumn<ExpenseLineDto>[] = [
    {
      id: 'spend',
      header: t('sentClaim.spend'),
      primary: true,
      cell: (l) => (
        <span className="flex flex-col">
          <span>{t(`categories.${l.category}`)}</span>
          <span className="text-text-muted text-sm">{l.description}</span>
        </span>
      ),
    },
    { id: 'day', header: t('spentOn'), cell: (l) => formatDate(l.spentOn) },
    {
      id: 'amount',
      header: t('sentClaim.amount'),
      numeric: true,
      cell: (l) => formatRupees(l.amount),
    },
    { id: 'for', header: t('sentClaim.for'), cell: jobOf },
    {
      id: 'receipt',
      header: <span className="sr-only">{t('receipt')}</span>,
      align: 'end',
      cell: (l) => {
        const fileId = l.receiptFileId;
        return fileId === null ? null : (
          <Button
            variant="ghost"
            size="sm"
            pending={receipt.opening}
            aria-label={t('openReceiptLabel', {
              spend: l.description,
              day: formatDate(l.spentOn),
            })}
            onClick={() => {
              receipt.open(fileId);
            }}
          >
            {t('openReceipt')}
          </Button>
        );
      },
    },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-6" aria-labelledby="expenses-sent-claim">
      <div className="flex flex-col gap-2">
        <h2
          id="expenses-sent-claim"
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold outline-none"
        >
          {t('sentClaim.title', { day: formatDate(claim.createdAt) })}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={STATE_TONE[claim.state]}>{t(`states.${claim.state}`)}</StatusBadge>
        </div>
        <ClaimProgress progress={progress} />
      </div>
      <FailureMessage failure={receipt.failure} />
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        <Fact label={t('columns.total')}>{formatRupees(claim.total)}</Fact>
        {claim.submittedAt === null ? null : (
          <Fact label={t('sentClaim.sentOn')}>{formatDate(claim.submittedAt)}</Fact>
        )}
        {company === undefined ? null : <Fact label={t('columns.company')}>{company}</Fact>}
      </dl>
      <DataGrid
        caption={t('sentClaim.spends')}
        columns={columns}
        rows={claim.lines}
        rowKey={(l) => l.id}
        empty={<EmptyState message={t('sentClaim.noSpends')} />}
      />
      {claim.state === 'rejected' ? (
        <p className="text-text-muted text-sm">
          {copiedTo === undefined
            ? t('sentClaim.copyHelp')
            : t('sentClaim.copiedHelp', {
                day: formatDate(copiedTo.createdAt),
                total: formatRupees(copiedTo.total),
              })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {claim.state !== 'rejected' ? null : copiedTo === undefined ? (
          <Button onClick={onCopy}>{t('copyClaim')}</Button>
        ) : (
          <Button
            onClick={() => {
              onOpenCopy(copiedTo);
            }}
          >
            {t('sentClaim.open')}
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          {t('backToList')}
        </Button>
      </div>
    </section>
  );
}
