'use client';

import type { VendorDto, VendorQuoteDto } from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { archiveVendor, withdrawVendorQuote } from '../../actions/procurement';
import { useCommand } from '../screens/use-command';
import { useFailureWords } from './failure-words';
import type { OpenedForm } from './form-dialog';

/**
 * Asks before a vendor leaves the list; its orders, quotes and people stay on record. One the undo of
 * an import archived is off it already: the question is whether it stays so (`undone`).
 */
export function ArchiveQuestion({
  vendor,
  undone = false,
  returnFocusTo,
  onClose,
  onDone,
}: OpenedForm & { vendor: Pick<VendorDto, 'id' | 'name'>; undone?: boolean }) {
  const t = useTranslations(undone ? 'procurement.keepArchived' : 'procurement.archiveVendor');
  const common = useTranslations('common');
  const words = useFailureWords();
  const { run, pending, failure } = useCommand(archiveVendor);
  return (
    <Question
      open
      serious={!undone}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('title', { name: vendor.name })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      pending={pending}
      error={words(failure)}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ vendorId: vendor.id }, () => {
          onDone(t('done', { name: vendor.name }));
        });
      }}
    />
  );
}

/** Asks before a quote stops counting; it stays on record. */
export function WithdrawQuestion({
  quote,
  returnFocusTo,
  onClose,
  onDone,
}: OpenedForm & { quote: Pick<VendorQuoteDto, 'id' | 'itemName'> }) {
  const t = useTranslations('procurement.withdrawQuote');
  const common = useTranslations('common');
  const words = useFailureWords();
  const { run, pending, failure } = useCommand(withdrawVendorQuote);
  return (
    <Question
      open
      serious
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('title', { item: quote.itemName })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      pending={pending}
      error={words(failure)}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ quoteId: quote.id }, () => {
          onDone(t('done', { item: quote.itemName }));
        });
      }}
    />
  );
}
