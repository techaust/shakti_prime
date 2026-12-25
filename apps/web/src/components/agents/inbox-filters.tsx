'use client';

import type { InboxWaitingDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { kindOf, openOf, type inboxAddress } from '../../screens/inbox';
import { ListFilters } from '../shell/list-filters';

/** The kinds that wait, each with its count, and the companies of a person with several. */
export function InboxFilters({
  counts,
  kinds,
  companies,
  group,
  company,
}: {
  counts: InboxWaitingDto['groups'];
  kinds: readonly InboxWaitingDto['groups'][number]['group'][];
  companies: Record<number, string> | undefined;
} & Pick<ReturnType<typeof inboxAddress>, 'group' | 'company'>) {
  const t = useTranslations('agentInbox');
  return (
    <ListFilters
      label={t('filters.label')}
      wraps
      startsOver={['item']}
      filters={[
        {
          param: 'kind',
          label: t('filters.kind'),
          all: t('filters.everyKind'),
          options: [...new Set([...kinds, ...(group === undefined ? [] : [group])])].map((g) => ({
            value: g,
            label: t('filters.kindCount', {
              kind: t(`kinds.${kindOf(g)}.heading`),
              count: openOf(counts, { group: g, company }),
            }),
          })),
        },
        ...(companies === undefined
          ? []
          : [
              {
                param: 'company',
                label: t('filters.company'),
                all: t('filters.everyCompany'),
                options: Object.entries(companies).map(([value, label]) => ({ value, label })),
              },
            ]),
      ]}
    />
  );
}
