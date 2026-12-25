import type { LinkedVoucherDto, ReconQueueItemDto, TallyVoucherType } from '@shakti/contracts';
import { fromPaise, toPaise } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatRupees } from '../../screens/format';
import { dayValues } from './day';
import type { AskedWords } from './tally-record-questions';

/** What a record from Tally is called by: its kind and its number there. */
interface Named {
  type: TallyVoucherType;
  voucherNo: string;
}

/** What an order says of itself for the match of a record. */
export interface TakingOrder {
  orderState: string;
  owed: string;
  /** The largest credit note it takes. */
  noteRoom: string;
}

/**
 * A record the command refuses for the order: a credit note larger than it has room for, or a receipt
 * for one that owes nothing. A receipt of more than it owes is matched, and what it leaves over waits
 * to be given back; so is a credit note for goods that came back, and what of them was paid.
 */
export const isTooMuch = (
  v: Pick<ReconQueueItemDto, 'type' | 'amount'>,
  { owed, noteRoom }: TakingOrder,
): boolean =>
  v.type === 'receipt'
    ? toPaise(owed) === 0n
    : v.type !== 'sales' && toPaise(v.amount) > toPaise(noteRoom);

/** The names of Tally's records as the money screens write them. */
export async function recordWords() {
  const t = await getTranslations('tallyWork');
  const nameOf = ({ type, voucherNo }: Named) =>
    t('recordName', { type, numbered: voucherNo === '' ? 'no' : 'yes', number: voucherNo });
  const whole = (v: Pick<ReconQueueItemDto, 'type' | 'voucherNo' | 'amount' | 'partyName'>) => ({
    record: nameOf(v),
    amount: formatRupees(v.amount),
    hasParty: v.partyName === null ? 'no' : 'yes',
    party: v.partyName ?? '',
  });
  /** What stands on an order once the record is matched to it, or why it cannot be. */
  const follows = (v: Pick<ReconQueueItemDto, 'type' | 'amount'>, order: TakingOrder): string => {
    if (v.type === 'sales') return t('toMatch.sale');
    const { owed } = order;
    const note = v.type === 'credit_note';
    if (isTooMuch(v, order)) {
      const { noteRoom } = order;
      if (!note || toPaise(noteRoom) === 0n) return t('toMatch.owesNothing');
      return toPaise(noteRoom) > toPaise(owed)
        ? t('toMatch.noteTooMuch', { room: formatRupees(noteRoom) })
        : t('toMatch.tooMuch', { owed: formatRupees(owed) });
    }
    if (note && order.orderState === 'cancelled') return t('toMatch.noteOfCancelled');
    const rest = toPaise(owed) - toPaise(v.amount);
    if (rest < 0n) {
      const sums = { owed: formatRupees(owed), over: formatRupees(fromPaise(-rest)) };
      if (!note) return t('toMatch.leavesOver', sums);
      return t(toPaise(owed) === 0n ? 'toMatch.noteAllPaid' : 'toMatch.noteLeavesOver', sums);
    }
    return rest === 0n
      ? t('toMatch.paysAll')
      : t('toMatch.leaves', { owed: formatRupees(owed), rest: formatRupees(fromPaise(rest)) });
  };
  return {
    nameOf,
    follows,
    /** What the question before a match says of this record and this order. */
    match(
      v: ReconQueueItemDto,
      order: TakingOrder & { soNo: string; customerName: string | null },
    ): { open: string; label: string; words: AskedWords } {
      return {
        open: t('match.open'),
        label: t('match.label', { record: nameOf(v), order: order.soNo }),
        words: {
          title: t('match.question', { order: order.soNo }),
          detail: `${t('match.detail', {
            ...whole(v),
            order: order.soNo,
            customer: order.customerName ?? t('customerHidden'),
          })} ${follows(v, order)}`,
          confirm: t('match.confirmButton'),
          done: t('match.done', { order: order.soNo }),
        },
      };
    },
    /** What the question before a match is undone says. */
    undo(v: LinkedVoucherDto): { open: string; more: string; words: AskedWords } {
      return {
        open: t('undo.open'),
        more: t('undo.more', { record: nameOf(v) }),
        words: {
          title: t('undo.question'),
          detail: `${t('undo.detail', {
            ...whole(v),
            hasOrder: v.soNo === null ? 'no' : 'yes',
            order: v.soNo ?? '',
          })} ${t(v.rest ? 'undo.effectRest' : 'undo.effect', {
            type: v.type,
            applied: formatRupees(v.applied),
            left: toPaise(v.over) === 0n ? 'no' : 'yes',
          })}`,
          confirm: t('undo.confirmButton'),
          done: t(v.rest ? 'undo.doneRest' : 'undo.done'),
        },
      };
    },
  };
}

/** A record in a list: who it is of, then its kind, number and day. */
export async function RecordCell({
  record,
}: {
  record: Named & { partyName: string | null; voucherDate: string };
}) {
  const t = await getTranslations('tallyWork');
  const { nameOf } = await recordWords();
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{record.partyName ?? t('noParty')}</span>
      <span className="text-text-muted text-body-dense font-normal">
        {t.rich('recordOfDay', { record: nameOf(record), ...dayValues(record.voucherDate) })}
      </span>
    </span>
  );
}

/** A record in one line: "Receipt RCT-0398 of 18-12-2026: ₹25,000.00, Cash received." */
export async function recordLine(v: ReconQueueItemDto): Promise<string> {
  const t = await getTranslations('tallyWork');
  const { nameOf } = await recordWords();
  return t('recordLine', {
    record: nameOf(v),
    day: formatDate(v.voucherDate),
    amount: formatRupees(v.amount),
    party: v.partyName ?? t('noParty'),
  });
}
