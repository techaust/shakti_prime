'use client';

import type { VendorDto, VendorQuoteDto } from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { archiveVendor, withdrawVendorQuote } from '../../actions/procurement';
import { useCommand } from '../screens/use-command';
import { useFailureWords } from './failure-words';
import type { OpenedForm } from './form-dialog';

/** The orders open with a vendor: their numbers, and whether there are more than these. */
export interface OpenOrders {
  numbers: readonly string[];
  more: boolean;
}

/**
 * Asks before a vendor leaves the list; its orders, quotes and people stay on record, and
 * those still open with it are named. One the undo of
 * an import archived is off it already: the question is whether it stays so (`undone`).
 */
export function ArchiveQuestion({
  vendor,
  undone = false,
  openOrders = { numbers: [], more: false },
  returnFocusTo,
  onClose,
  onDone,
}: OpenedForm & {
  vendor: Pick<VendorDto, 'id' | 'name'>;
  undone?: boolean;
  openOrders?: OpenOrders;
}) {
  const work = useTranslations('procurement.openWithVendor');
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
      detail={
        <>
          <span className="block">{t('intro')}</span>
          {undone || openOrders.numbers.length === 0 ? null : (
            <span className="text-text mt-2 block font-medium">
              {work(openOrders.more ? 'many' : 'some', {
                count: openOrders.numbers.length,
                numbers: openOrders.numbers.join(', '),
              })}
            </span>
          )}
        </>
      }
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
