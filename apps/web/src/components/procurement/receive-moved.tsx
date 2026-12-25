'use client';

import type { ReceiveGoodsDto } from '@shakti/contracts';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '../../screens/format';
import { quantityWords } from '../../screens/quantity-words';
import type { MovedOn } from '../../screens/receive-moved';

export { movedOn } from '../../screens/receive-moved';

/** How an order that waits for nothing any more has ended. */
const endedAs = (state: string) =>
  state === 'received' || state === 'cancelled' || state === 'closed' ? state : 'changed';

/**
 * What somebody else received of an order, or took back, while its goods were being counted: by whom
 * and when, and line by line what was in when the page was opened and what is in now. Fetched only
 * once a receipt was refused for it, since hardly any is.
 */
export function ReceiveMoved({
  moved,
  order,
  waits,
  attempt,
}: {
  moved: MovedOn;
  order: ReceiveGoodsDto['order'];
  /** Whether goods may still come in on the order. */
  waits: boolean;
  attempt: number;
}) {
  const t = useTranslations('procurement.receive.moved');
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  return (
    <ChangedFacts
      attempt={attempt}
      title={t(waits ? 'title' : `ended.${endedAs(order.state)}`)}
      detail={
        <>
          {moved.receipts.map(({ id, grnNo, reversed, byName, at }) => (
            <span key={id} className="block">
              {t(
                reversed
                  ? byName === null
                    ? 'takenBack'
                    : 'takenBackBy'
                  : byName === null
                    ? 'saved'
                    : 'savedBy',
                { name: byName ?? '', number: grnNo, when: formatDateTime(at) },
              )}
            </span>
          ))}
          <span className="block">{t(waits ? 'next' : 'nothingWaits')}</span>
        </>
      }
      wasLabel={t('was')}
      nowLabel={t('now')}
      facts={moved.lines.map(({ id, item, was, now }) => {
        const unit = order.lines.find((l) => l.id === id)?.purchaseUnit ?? 'nos';
        return { id, label: item, values: { was: qtyWords(was, unit), now: qtyWords(now, unit) } };
      })}
    />
  );
}
