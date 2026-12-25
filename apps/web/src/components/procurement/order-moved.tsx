'use client';

import type { AsReadChange } from '@shakti/contracts';
import { ChangedFacts, type ChangedFact } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { getPurchaseOrder } from '../../actions/purchase-orders';
import { formatDate } from '../../screens/format';
import type { DraftLine } from '../../screens/order-draft';
import {
  followed,
  movedLines,
  savedDraft,
  storedRate,
  type DraftBoxes,
  type SavedDraft,
} from '../../screens/order-moved';
import { formatRate } from '../../screens/procurement';
import { quantityWords } from '../../screens/quantity-words';
import { settle } from '../screens/settle';
import { lastChangeWords } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

/**
 * Reads again a draft whose save was refused because a colleague had changed it. What is told, what
 * the next save sends and what the boxes follow are all of this one reading. Fails when it cannot
 * be read, and the form then says the refusal itself.
 */
export async function readMoved(
  was: SavedDraft,
  hubs: readonly { id: string }[],
  { asRead, attempt }: CommandFailure,
): Promise<{ now: SavedDraft; told: ReactNode; follow: (boxes: DraftBoxes) => DraftBoxes }> {
  const answer = await settle(() => getPurchaseOrder({ purchaseOrderId: was.id }));
  if (!answer.ok) throw new Error(answer.error);
  const now = savedDraft(answer.data);
  return {
    now,
    told: <OrderMoved was={was} now={now} by={asRead} attempt={attempt} />,
    follow: (boxes) => {
      const next = followed(boxes, was, now);
      // A hub no longer in use is no choice, so the person is asked for one.
      return hubs.some((hub) => hub.id === next.hubId) ? next : { ...next, hubId: '' };
    },
  };
}

/** What a colleague changed of a draft while its form was open: by whom and when, and each change. */
function OrderMoved({
  was,
  now,
  by,
  attempt,
}: {
  was: SavedDraft;
  now: SavedDraft;
  by: AsReadChange | undefined;
  attempt: number;
}) {
  const t = useTranslations('procurement.orderForm');
  const common = useTranslations('common');
  const changed = useTranslations('common.changed');
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  const line = (of: DraftLine | null) => {
    if (of === null) return t('movedNoLine');
    const qty = qtyWords(of.qty, of.unit);
    return of.savedRate === undefined
      ? qty
      : t('movedLine', { qty, rate: formatRate(storedRate(of.savedRate)) });
  };
  const fact = (id: string, label: string, before: ReactNode, after: ReactNode): ChangedFact[] =>
    before === after
      ? []
      : [
          {
            id,
            label,
            values: { was: before ?? common('notSet'), now: after ?? common('notSet') },
          },
        ];
  const day = (iso: string | null) => (iso === null ? null : formatDate(iso));
  return (
    <ChangedFacts
      attempt={attempt}
      title={changed('heading')}
      detail={[...(by === undefined ? [] : lastChangeWords(changed, by)), changed('next')].join(
        ' ',
      )}
      wasLabel={changed('was')}
      nowLabel={changed('now')}
      facts={[
        ...fact('hub', t('hub'), was.hubName, now.hubName),
        ...fact('expected', t('expected'), day(was.expectedAt), day(now.expectedAt)),
        ...movedLines(was, now).map(({ itemId, name, was: before, now: after }) => ({
          id: itemId,
          label: name,
          values: { was: line(before), now: line(after) },
        })),
        ...fact('notes', t('notes'), was.notes, now.notes),
      ]}
    />
  );
}
