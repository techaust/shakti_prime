'use client';

import type {
  ExpenseReimbursementExportDto,
  ExpenseReimbursementPreviewDto,
} from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  exportExpenseReimbursement,
  exportExpensesToPay,
  reimburseExpenses,
} from '../../actions/expense-approval';
import { reimbursementCsv } from '../../screens/expense-approval';
import { formatCount, formatRupees } from '../../screens/format';
import { useCommand } from '../screens/use-command';
import { saveCsv } from './save-csv';
import { AskedQuestion } from './asked-question';
import { useAsking } from './use-asking';
import { isChanged, useChangeWords } from './use-change-words';
import { useFailureText } from './use-failure-text';

/** A month to be paid as the page shows it. */
type ShownMonth = Pick<
  ExpenseReimbursementPreviewDto,
  'entityId' | 'month' | 'claimCount' | 'total' | 'fingerprint'
>;

/** What the server holds a payment, or its list, to: the claims shown, their number and sum. */
const asShown = ({ entityId, month, fingerprint, claimCount, total }: ShownMonth) => ({
  entityId,
  month,
  shown: { fingerprint, claimCount, total },
});

/**
 * Pay a month's approved claims (`finance.expense.reimburse`). It asks first, naming the month, how
 * many claims and their sum, since a month marked paid stays so. The server pays exactly the claims
 * the page shows, once, or nothing when they changed meanwhile.
 */
export function PayMonth({
  preview,
  month,
}: {
  preview: ShownMonth;
  /** The month by its name: "November 2026". */
  month: string;
}) {
  const t = useTranslations('finance.expenses.pay');
  const common = useTranslations('common');
  const { ask, run, question } = useAsking(reimburseExpenses);
  const total = formatRupees(preview.total);
  return (
    <>
      <Button onClick={ask}>{t('open', { total })}</Button>
      <AskedQuestion
        {...question}
        title={t('question', { total, month })}
        detail={t('detail', {
          count: preview.claimCount,
          shown: formatCount(preview.claimCount),
        })}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run(asShown(preview), (paid) => t('done', { month, total: formatRupees(paid.total) }));
        }}
      />
    </>
  );
}

/** Saves a month's file under its name, with the claims' mark in it. */
function useSaveMonth() {
  const t = useTranslations('finance.expenses.payments');
  const categories = useTranslations('finance.expenses.categories');
  return (
    name: 'fileName' | 'toPayFileName',
    month: string,
    file: Pick<ExpenseReimbursementExportDto, 'rows' | 'fingerprint'>,
  ) => {
    saveCsv(
      t(name, { month, mark: file.fingerprint }),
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
  };
}

/**
 * The list to pay from, before the month is marked paid (`finance.expense.to_pay.export`): exactly
 * the claims the page shows. Its name holds the same mark as the paid month's file, so the two can
 * be laid side by side. When the claims changed meanwhile nothing is saved, the notice says what
 * changed as the payment does, and the page is read again.
 */
export function DownloadToPay({ preview }: { preview: ShownMonth }) {
  const t = useTranslations('finance.expenses.payments');
  const failureText = useFailureText();
  const changeWords = useChangeWords();
  const router = useRouter();
  const save = useSaveMonth();
  const { run, pending } = useCommand(exportExpensesToPay);
  return (
    <Button
      variant="secondary"
      pending={pending}
      onClick={() => {
        run(
          asShown(preview),
          (file) => {
            save('toPayFileName', preview.month, file);
          },
          {
            onFailed: (failure) => {
              const { moneyChanged: changed } = failure;
              toast.error(changed === undefined ? failureText(failure) : changeWords(changed));
              if (isChanged(failure.error)) router.refresh();
            },
          },
        );
      }}
    >
      <DownloadIcon aria-hidden />
      {t('downloadToPay')}
    </Button>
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
  const failureText = useFailureText();
  const save = useSaveMonth();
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
            save('fileName', fileMonth, file);
          },
          {
            onFailed: (failure) => {
              toast.error(failureText(failure));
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
