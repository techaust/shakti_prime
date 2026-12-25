'use client';

import type {
  AsReadChange,
  ItemPackDto,
  PurchaseOrderState,
  PurchasePacksAsRead,
} from '@shakti/contracts';
import { ChangedFacts, type ChangedFact } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { getPurchaseOrder } from '../../actions/purchase-orders';
import { formatDate } from '../../screens/format';
import type { DraftLine } from '../../screens/order-draft';
import {
  followed,
  movedLines,
  repacked,
  savedDraft,
  type DraftBoxes,
  type SavedDraft,
} from '../../screens/order-moved';
import { samePack, storedRate } from '../../screens/order-packs';
import { formatRate } from '../../screens/procurement';
import { quantityWords } from '../../screens/quantity-words';
import { settle } from '../screens/settle';
import { lastChangeWords } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import { usePackWords } from './pack-words';

/** What the form does once it is told: the draft as it is now, the notice, and its boxes. */
export interface Moved {
  /** None for a new order, of which only the packs of its items can have changed. */
  now: SavedDraft | undefined;
  told: ReactNode;
  follow: (boxes: DraftBoxes) => DraftBoxes;
}

/** The packs of now, as the refusal gives them; it read them through the command's own DTO. */
const packsOf = ({ asRead }: CommandFailure) =>
  (asRead?.now.packs ?? []) as PurchasePacksAsRead['packs'];

/**
 * Reads again a draft whose save was refused because a colleague had changed it, or how its items
 * are bought. What is told, what the next save sends and what the boxes follow are all of this one
 * reading; the pack of an item the draft has no line of is the refusal's. Fails when it cannot be
 * read, and the form then says the refusal itself.
 */
export async function readMoved(
  was: SavedDraft | undefined,
  hubs: readonly { id: string }[],
  /** The lines the form had. */
  lines: readonly DraftLine[],
  failure: CommandFailure,
): Promise<Moved> {
  const { asRead, attempt } = failure;
  const packs = packsOf(failure);
  // The lines of the draft are told with the draft; of the others only the pack can have changed.
  const repackedLines = (now: SavedDraft | undefined) =>
    lines.flatMap((line) => {
      const pack = packs.find((p) => p.itemId === line.itemId);
      const told = [was, now].some((draft) => draft?.lines.some((l) => l.itemId === line.itemId));
      return pack === undefined || told || samePack(pack, line) ? [] : [{ line, pack }];
    });
  if (was === undefined) {
    return {
      now: undefined,
      told: <OrderMoved packs={repackedLines(undefined)} by={asRead} attempt={attempt} />,
      follow: (boxes) => ({ ...boxes, lines: repacked(boxes.lines, packs) }),
    };
  }
  const answer = await settle(() => getPurchaseOrder({ purchaseOrderId: was.id }));
  if (!answer.ok) throw new Error(answer.error);
  const now = savedDraft(answer.data);
  return {
    now,
    told: (
      <OrderMoved
        draft={{ was, now, state: answer.data.state }}
        packs={repackedLines(now)}
        by={asRead}
        attempt={attempt}
      />
    ),
    follow: (boxes) => {
      const next = followed(boxes, was, now, packs);
      // A hub no longer in use is no choice, so the person is asked for one. One the draft was moved
      // to while the form was open is, also when it is newer than the form.
      const movedHere = now.hubId !== was.hubId && next.hubId === now.hubId;
      return movedHere || hubs.some((hub) => hub.id === next.hubId) ? next : { ...next, hubId: '' };
    },
  };
}

/**
 * What a colleague changed of an order while its form was open: by whom and when, and each change.
 * A draft that was approved or called off meanwhile can no longer be saved, which is said instead
 * of asking for another press.
 */
function OrderMoved({
  draft,
  packs,
  by,
  attempt,
}: {
  draft?: { was: SavedDraft; now: SavedDraft; state: PurchaseOrderState };
  packs: readonly { line: DraftLine; pack: ItemPackDto }[];
  by: AsReadChange | undefined;
  attempt: number;
}) {
  const t = useTranslations('procurement.orderForm');
  const common = useTranslations('common');
  const changed = useTranslations('common.changed');
  const packWords = usePackWords();
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  const line = (of: DraftLine | null, other: DraftLine | null) => {
    if (of === null) return t('movedNoLine');
    // An order still in the pack before says both: what was ordered, and how the item is bought now.
    const { before } = of;
    const { unit, qty: count, rate = '' } = before ?? { ...of, rate: of.savedRate };
    const qty = qtyWords(count, unit);
    const said = rate === '' ? qty : t('movedLine', { qty, rate: formatRate(storedRate(rate)) });
    if (before !== undefined) return t('movedPack', { line: said, pack: packWords(of) });
    // Six in a set or twelve: the unit alone would not tell them apart.
    return other !== null && other.unit === unit && !samePack(other, of)
      ? t('movedOf', { line: said, pack: packWords(of) })
      : said;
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
  const movedOf = ({ was, now }: { was: SavedDraft; now: SavedDraft }): ChangedFact[] => [
    ...fact('hub', t('hub'), was.hubName, now.hubName),
    ...fact('expected', t('expected'), day(was.expectedAt), day(now.expectedAt)),
    ...movedLines(was, now).map(({ itemId, name, was: before, now: after }) => ({
      id: itemId,
      label: name,
      values: { was: line(before, after), now: line(after, before) },
    })),
  ];
  const over = draft !== undefined && draft.state !== 'draft';
  return (
    <ChangedFacts
      attempt={attempt}
      title={changed('heading')}
      detail={[
        ...(by === undefined ? [] : lastChangeWords(changed, by)),
        over ? t('movedOver') : changed('next'),
      ].join(' ')}
      wasLabel={changed('was')}
      nowLabel={changed('now')}
      facts={[
        ...(draft === undefined ? [] : movedOf(draft)),
        ...packs.map(({ line: { itemId, name, ...pack }, pack: now }) => ({
          id: itemId,
          label: name,
          values: {
            was: t('movedBought', { pack: packWords(pack) }),
            now: t('movedBought', { pack: packWords(now) }),
          },
        })),
        ...(draft === undefined ? [] : fact('notes', t('notes'), draft.was.notes, draft.now.notes)),
      ]}
    />
  );
}
