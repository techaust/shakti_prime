import type { ReceiptToPutAwayDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { quantityWords } from '../../screens/quantity-words';
import { PutAwayForm } from './put-away-form';

/**
 * The goods receipts that still stand in receiving (W8), each with one button that puts all of it
 * on its shelves, for whoever moves stock; anyone else is told what waits and who does it. On the
 * purchase order right after a receipt, and over the list the overview's figure opens.
 */
export async function ReceiptsToPutAway({
  receipts,
  more = false,
  canMove,
}: {
  receipts: readonly ReceiptToPutAwayDto[];
  /** Older receipts wait that are not among these. */
  more?: boolean;
  canMove: boolean;
}) {
  if (receipts.length === 0) return null;
  const t = await getTranslations('putAway');
  const words = quantityWords(await getTranslations('procurement.qty'));
  return (
    <>
      {receipts.map((receipt) => {
        const lines = receipt.lines.map((line) => ({
          receiptLineId: line.receiptLineId,
          itemName: line.itemName,
          qty: line.qty,
          shelfId: line.shelfId,
          words: words(line.qty, line.unit),
        }));
        const noShelves = receipt.shelves.length === 0;
        return (
          <Section
            // Drawn anew once something of it has moved, so the form shows what is left.
            key={`${receipt.receiptId}-${lines.map((line) => line.qty).join('-')}`}
            title={t('title', { count: lines.length })}
          >
            <p className="text-text-muted">
              {t('about', {
                number: receipt.grnNo,
                hub: receipt.hubName,
                date: formatDate(receipt.receivedAt),
              })}
            </p>
            {canMove && !noShelves ? (
              <PutAwayForm
                entityId={receipt.entityId}
                receiptId={receipt.receiptId}
                lines={lines}
                shelves={receipt.shelves}
              />
            ) : (
              <>
                <ul className="flex flex-col gap-1">
                  {lines.map((line) => (
                    <li key={line.receiptLineId} className="flex justify-between gap-4">
                      <span className="min-w-0 break-words">{line.itemName}</span>
                      <span className="shrink-0 tabular-nums">{line.words}</span>
                    </li>
                  ))}
                </ul>
                <NoticeBand
                  tone="plain"
                  title={canMove ? t('noShelves', { hub: receipt.hubName }) : t('who')}
                />
              </>
            )}
          </Section>
        );
      })}
      {more ? <p className="text-text-muted">{t('older')}</p> : null}
    </>
  );
}
