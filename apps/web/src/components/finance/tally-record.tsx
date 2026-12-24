import type {
  LinkedVoucherDto,
  ReconCandidateDto,
  ReconQueueItemDto,
  TallyVoucherType,
} from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatRupees } from '../../screens/format';
import { dayValues } from './day';
import type { AskedWords } from './tally-record-questions';

/** What a record from Tally is called by: its kind and its number there. */
interface Named {
  type: TallyVoucherType;
  voucherNo: string;
}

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
  return {
    nameOf,
    /** What the question before a match says of this record and this order. */
    match(
      v: ReconQueueItemDto,
      order: Pick<ReconCandidateDto, 'soNo' | 'customerName'>,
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
          })} ${t('match.effect', { type: v.type })}`,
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
          })} ${t('undo.effect', { type: v.type, applied: formatRupees(v.applied) })}`,
          confirm: t('undo.confirmButton'),
          done: t('undo.done'),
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
