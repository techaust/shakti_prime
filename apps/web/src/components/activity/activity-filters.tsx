'use client';

import type { AuditPeopleDto } from '@shakti/contracts';
import { DateInput } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { startTransition, useId, useState } from 'react';
import { ACTION_FILTERS, ACTIVITY_PARAMS, auditWindow } from '../../screens/audit';
import { addressWith } from '../shell/list-filter-address';
import { ListFilters } from '../shell/list-filters';
import { OUTCOMES } from './outcome';

/**
 * The Activity log's filters: the dates, the result, what happened and who. Each applies at once
 * and is kept in the address. The dates apply once both are whole and at most 93 days apart; until
 * then the row says what is wrong and the list stays as it was.
 */
export function ActivityFilters({
  from,
  to,
  people,
}: {
  /** The dates the list is for, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Who did something in that time. */
  people: AuditPeopleDto;
}) {
  const t = useTranslations('activity');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const note = useId();
  const [dates, setDates] = useState<{ from: string | undefined; to: string | undefined }>({
    from,
    to,
  });
  // A date still being typed is not a mistake yet.
  const [typing, setTyping] = useState(false);
  const window = auditWindow(dates.from, dates.to);
  const problem = window.ok || typing ? undefined : window.problem;

  const box = (name: 'from' | 'to', initial: string) => (
    <label className="flex shrink-0 items-center gap-2">
      <span className="text-text-muted">{t(`filters.${name}`)}</span>
      <span className="flex w-32">
        <DateInput
          defaultValue={initial}
          invalid={problem === undefined ? undefined : true}
          aria-describedby={note}
          onValueChange={(value, text) => {
            const next = { ...dates, [name]: value };
            setDates(next);
            setTyping(value === undefined && text.length < 10);
            const read = auditWindow(next.from, next.to);
            if (!read.ok || next.from === undefined || next.to === undefined) return;
            const change = { from: next.from, to: next.to };
            startTransition(() => {
              router.replace(addressWith(pathname, params.toString(), change), { scroll: false });
            });
          }}
        />
      </span>
    </label>
  );

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {box('from', from)}
        {box('to', to)}
        <ListFilters
          label={t('filters.label')}
          wraps
          filters={[
            {
              param: ACTIVITY_PARAMS.outcome,
              label: t('filters.outcome'),
              all: t('filters.anyOutcome'),
              options: OUTCOMES.map((o) => ({ value: o, label: t(`outcome.${o}`) })),
            },
            {
              param: ACTIVITY_PARAMS.action,
              label: t('filters.action'),
              all: t('filters.anyAction'),
              options: ACTION_FILTERS.map((a) => ({
                value: a.command,
                label: t(`actions.${a.key}`),
              })),
            },
            {
              param: ACTIVITY_PARAMS.person,
              label: t('filters.person'),
              all: t('filters.anyPerson'),
              options: people.map((p) => ({ value: p.id, label: p.name })),
            },
          ]}
        />
      </div>
      <p id={note} role="status" className={problem === undefined ? 'sr-only' : 'text-danger'}>
        {t(`filters.${problem ?? 'dateHelper'}`)}
      </p>
    </div>
  );
}
