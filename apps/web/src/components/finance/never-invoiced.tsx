'use client';

import type { GoodsCreditedAsRead } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { neverInvoicedGoods } from '../../actions/reconciliation';
import { formatRupees } from '../../screens/format';
import { useAsRead } from '../screens/use-as-read';
import { useAsking } from './use-asking';
import { useNote } from './use-note';

/**
 * Accounts say of credited goods that they were never invoiced (`finance.order.never_invoiced`), with
 * why: no credit note is to come, and the customer owes nothing for them. What was paid of them
 * already waits under To give back.
 */
export function NeverInvoiced({
  entityId,
  creditedId,
  soNo,
  amount,
}: {
  entityId: number;
  creditedId: string;
  soNo: string;
  amount: string;
}) {
  const t = useTranslations('creditNotes.never');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(neverInvoicedGoods);
  const { seen, changed } = useAsRead<GoodsCreditedAsRead>({ amount }, failure, {
    amount: { label: t('amount'), show: (value) => formatRupees(value) },
  });
  const note = useNote(t('why'), t('whyHelper'), t('whyMissing'));
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('label', { order: soNo })}
        onClick={() => {
          note.startAnew();
          ask();
        }}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        title={t('question')}
        detail={t('detail', { amount: formatRupees(seen.amount), order: soNo })}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        changed={changed}
        error={note.short ?? (changed === undefined ? question.error : undefined)}
        reason={note.reason}
        onConfirm={(why) => {
          if (!note.enough(why)) return;
          run({ entityId, creditedId, note: why, seen }, ({ owedBack }) =>
            Number(owedBack) > 0 ? t('doneBack', { owed: formatRupees(owedBack) }) : t('done'),
          );
        }}
      />
    </>
  );
}
