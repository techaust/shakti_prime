'use client';

import type { DuplicatePairDto, DuplicateRowDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { DUPLICATE_SIGNALS } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { differingFirst, type PairFact, type PairSide } from '../../screens/pairs';
import { oneOf } from '../../screens/words';

const listed = new Intl.ListFormat('en-IN');

/** Why two records were put forward: "They have the same phone number and the same village." */
export function useReasonWords(): (row: Pick<DuplicateRowDto, 'signals'>) => string {
  const t = useTranslations('pairs');
  return ({ signals }) => {
    const known = signals.flatMap((s) => (oneOf(DUPLICATE_SIGNALS, s) ? [t(`signals.${s}`)] : []));
    return known.length === 0 ? '' : t('have', { list: listed.format(known) });
  };
}

/** What tells the two apart, line by line, what differs first (D1, D2). */
export function usePairFacts(
  companies: Readonly<Record<number, string>>,
): (pair: DuplicatePairDto) => PairFact[] {
  const t = useTranslations('pairs');
  return ({ pair, facts }) => {
    const leads = pair.kind === 'lead';
    const both = (key: PairFact['key'], say: (side: PairSide) => string): PairFact => ({
      key,
      first: say({ side: pair.first, facts: facts.first }),
      second: say({ side: pair.second, facts: facts.second }),
    });
    const count = (n: number) => (n === 0 ? t('none') : String(n));
    const papers = facts.first.papers !== null || facts.second.papers !== null;
    return differingFirst([
      ...(leads
        ? [
            both('lead', ({ side }) =>
              [side.pipelineName, side.stageName].filter((part) => part !== null).join(', '),
            ),
          ]
        : []),
      both('added', ({ side }) =>
        side.addedByName === null
          ? formatDate(side.addedAt)
          : t('addedBy', { when: formatDate(side.addedAt), name: side.addedByName }),
      ),
      both(
        'lookedAfterBy',
        ({ side, facts: more }) => (leads ? side.ownerName : more.lookedAfterBy) ?? t('nobody'),
      ),
      both('leads', ({ side }) => count(side.holds.leads)),
      both('quotes', ({ side }) => count(side.holds.quotes)),
      both('orders', ({ side }) => count(side.holds.orders)),
      ...(papers ? [both('papers', ({ facts: more }) => count(more.papers ?? 0))] : []),
      both('lastContact', ({ facts: more }) =>
        more.lastContactAt === null ? t('noContact') : formatDate(more.lastContactAt),
      ),
      both('phone', ({ side }) =>
        side.phoneLast4 === null
          ? t('notRecorded')
          : t('endsIn', { digits: side.phoneLast4 }),
      ),
      both('village', ({ side }) => side.village ?? t('notRecorded')),
      both('company', ({ side }) =>
        side.entityIds.map((id) => companies[id] ?? String(id)).join(', '),
      ),
    ]);
  };
}
