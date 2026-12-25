'use client';

import type { ExpenseApprovalLineDto } from '@shakti/contracts';
import { useIsPhone } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { Section } from '@shakti/ui/section';
import { ReceiptText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Fragment, useState } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { PictureViewer } from '../files/picture-viewer';

/**
 * A claim's spends with the chosen one's receipt beside them, so that nobody opens a window to
 * compare a bill with its sum; on a phone the receipt opens under its spend. A spend over its limit
 * says by how much, on its own line.
 */
export function ClaimSpends({
  lines,
  total,
}: {
  lines: readonly ExpenseApprovalLineDto[];
  total: string;
}) {
  const t = useTranslations('finance.expenses');
  const phone = useIsPhone();
  const [pressed, setPressed] = useState<string | null>();
  // Beside the list a receipt stands from the start; under a spend it waits to be asked for.
  const chosenId = pressed === undefined ? (phone ? null : lines[0]?.id) : pressed;
  const chosen = lines.find((line) => line.id === chosenId);

  const about = (line: ExpenseApprovalLineDto) =>
    t('receiptOf', {
      category: t(`categories.${line.category}`),
      day: formatDate(line.spentOn),
      amount: formatRupees(line.amount),
    });
  const withReceipt = lines.filter((line) => line.receiptFileId !== null);
  const receipt = (line: ExpenseApprovalLineDto) => (
    <Section title={t('receipt')} note={about(line)} level={3}>
      {line.receiptFileId === null ? (
        <p className="text-text-muted">{t('noReceipt')}</p>
      ) : (
        <PictureViewer
          files={withReceipt.map((l) => ({ id: l.receiptFileId ?? '', alt: about(l) }))}
          shown={withReceipt.indexOf(line)}
          onShow={(index) => {
            setPressed(withReceipt[index]?.id);
          }}
        />
      )}
    </Section>
  );

  return (
    <div className="grid min-w-0 items-start gap-x-6 gap-y-7 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Section title={t('spends')}>
        <BesideRows label={t('spends')}>
          {lines.map((line) => {
            const open = line.id === chosenId;
            return (
              <Fragment key={line.id}>
                <BesideRow id={line.id} chosen={open}>
                  <button
                    type="button"
                    aria-expanded={phone ? open : undefined}
                    onClick={() => {
                      setPressed(phone && open ? null : line.id);
                    }}
                  >
                    <SpendWords line={line} />
                  </button>
                </BesideRow>
                {phone && open ? <li className="min-w-0 px-1 py-3">{receipt(line)}</li> : null}
              </Fragment>
            );
          })}
        </BesideRows>
        <p className="border-border flex justify-between gap-4 border-t px-3 pt-3 font-semibold">
          <span>{t('total')}</span>
          <span className="tabular-nums">{formatRupees(total)}</span>
        </p>
      </Section>
      {phone || chosen === undefined ? null : (
        <div className="min-w-0 md:sticky md:top-20">{receipt(chosen)}</div>
      )}
    </div>
  );
}

/** One spend: what it was for, its day and job, its sum and how that stands against its limit. */
function SpendWords({ line }: { line: ExpenseApprovalLineDto }) {
  const t = useTranslations('finance.expenses');
  const job =
    line.project === null
      ? t('overhead')
      : line.project.projectNo === null
        ? t('aJob')
        : t('job', { number: line.project.projectNo });
  return (
    <span className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="font-semibold">{t(`categories.${line.category}`)}</span>
        <span className="text-text-muted text-body-dense break-words">{line.description}</span>
        <span className="text-text-muted text-body-dense">
          <time dateTime={line.spentOn} className="whitespace-nowrap">
            {formatDate(line.spentOn)}
          </time>
          {`, ${job}`}
        </span>
        {line.receiptFileId === null ? null : (
          <span className="text-text-muted text-body-dense flex items-center gap-1">
            <ReceiptText aria-hidden className="size-3.5 shrink-0" />
            {t('receipt')}
          </span>
        )}
      </span>
      <span className="flex grow flex-col items-end gap-0.5 text-right">
        <span className="font-semibold tabular-nums">{formatRupees(line.amount)}</span>
        {line.overLimit && line.policyLimit !== null && line.overBy !== null ? (
          <span className="text-danger text-body-dense font-medium">
            {t('overBy', {
              over: formatRupees(line.overBy),
              limit: formatRupees(line.policyLimit),
            })}
          </span>
        ) : (
          <span className="text-text-muted text-body-dense">
            {line.policyLimit === null
              ? t('noLimit')
              : t('withinLimitOf', { limit: formatRupees(line.policyLimit) })}
          </span>
        )}
      </span>
    </span>
  );
}
