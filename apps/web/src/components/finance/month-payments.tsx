'use client';

import type { ExpenseReimbursementPreviewDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { exportExpenseReimbursement, reimburseExpenses } from '../../actions/expense-approval';
import { reimbursementCsv } from '../../screens/expense-approval';
import { formatCount, formatRupees } from '../../screens/format';
import { useCommand } from '../screens/use-command';
import { saveCsv } from './save-csv';
import { useFailureText } from './use-failure-text';

/**
 * Pay a month's approved claims (`finance.expense.reimburse`). It asks first, naming the month, how
 * many claims and their sum, since a month marked paid stays so; the server pays every approved
 * claim of the month not yet paid, once.
 */
export function PayMonth({
  preview,
  month,
}: {
  preview: Pick<ExpenseReimbursementPreviewDto, 'entityId' | 'month' | 'claimCount' | 'total'>;
  /** The month by its name: "November 2026". */
  month: string;
}) {
  const t = useTranslations('finance.expenses.pay');
  const common = useTranslations('common');
  const router = useRouter();
  const failureText = useFailureText();
  const { run, pending, failure } = useCommand(reimburseExpenses);
  const [asking, setAsking] = useState(false);
  const total = formatRupees(preview.total);
  return (
    <>
      <Button
        onClick={() => {
          setAsking(true);
        }}
      >
        {t('open', { total })}
      </Button>
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('question', { total, month })}
        detail={t('detail', {
          count: preview.claimCount,
          shown: formatCount(preview.claimCount),
        })}
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        pending={pending}
        error={failureText(failure)}
        failed={common('openFailed')}
        onConfirm={() => {
          run({ entityId: preview.entityId, month: preview.month }, () => {
            setAsking(false);
            toast.success(t('done', { month }));
            router.refresh();
          });
        }}
      />
    </>
  );
}

/** The file of a paid month, made here from the audited export: in the header, or on its row. */
export function DownloadPayments({
  run: paid,
  month,
  fileMonth,
  onRow = false,
}: {
  run: { id: string; entityId: number };
  month: string;
  /** The month as the file's name holds it: `2026-11`. */
  fileMonth: string;
  onRow?: boolean;
}) {
  const t = useTranslations('finance.expenses.payments');
  const categories = useTranslations('finance.expenses.categories');
  const failureText = useFailureText();
  const { run, pending } = useCommand(exportExpenseReimbursement);
  return (
    <Button
      variant="secondary"
      {...(onRow ? { size: 'sm' } : {})}
      pending={pending}
      aria-label={onRow ? t('downloadLabel', { month }) : undefined}
      onClick={() => {
        run(
          { id: paid.id, entityId: paid.entityId },
          (file) => {
            saveCsv(
              t('fileName', { month: fileMonth }),
              reimbursementCsv(file, {
                person: t('file.person'),
                company: t('file.company'),
                submitted: t('file.submitted'),
                approved: t('file.approved'),
                total: t('file.total'),
                categories: t('file.categories'),
                category: (key) => categories(key),
              }),
            );
            toast.success(t('downloaded'));
          },
          {
            onFailed: (failure) => {
              toast.error(failureText(failure) ?? '');
            },
          },
        );
      }}
    >
      <DownloadIcon aria-hidden />
      {onRow ? t('download') : t('downloadList')}
    </Button>
  );
}
