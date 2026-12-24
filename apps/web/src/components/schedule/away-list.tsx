'use client';

import type { UnavailabilityListItemDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { LeaveIcon } from '@shakti/ui/icons';
import { keepDates } from '@shakti/ui/keep-dates';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { removeUnavailability } from '../../actions/schedule';
import { formatDate } from '../../screens/format';
import { daysBetween, istDay } from '../../screens/ist';
import { istTime, lastMinuteAway } from '../../screens/schedule';
import { ActButton } from '../projects/act-question';
import type { Names } from './use-conflict-words';

type Away = UnavailabilityListItemDto;

/** When somebody is away: the days, and the hours where they are not whole days. */
export function useAwayWhen(): (away: Pick<Away, 'startsAt' | 'endsAt'>) => string {
  const t = useTranslations('schedule.away');
  return ({ startsAt, endsAt }) => {
    const last = lastMinuteAway(endsAt);
    const [fromDay, toDay] = [formatDate(startsAt), formatDate(last)];
    const [from, to] = [istTime(startsAt), istTime(last)];
    if (from === '00:00' && to === '23:59') {
      return fromDay === toDay ? fromDay : t('days', { from: fromDay, to: toDay });
    }
    return fromDay === toDay
      ? t('hours', { day: fromDay, from, to })
      : t('daysHours', { fromDay, from, toDay, to });
  };
}

/**
 * The people away now and later, the soonest first (docs/runs/phase7/vs-visits.md, point 10). What
 * came from approved leave follows HR's record: it says so and is not removed here.
 */
export function AwayList({
  entityId,
  items,
  names,
  today,
}: {
  entityId: number;
  items: readonly Away[];
  names: Names;
  today: string;
}) {
  const t = useTranslations('schedule.away');
  const waiting = useTranslations('schedule.waiting');
  const someone = useTranslations('schedule')('someone');
  const when = useAwayWhen();
  if (items.length === 0) {
    return <EmptyState icon={<LeaveIcon />} title={t('emptyTitle')} message={t('empty')} />;
  }
  const personOf = (away: Away) => names[away.personId] ?? someone;
  const daysOf = (away: Away) =>
    daysBetween(istDay(new Date(away.startsAt)), istDay(new Date(lastMinuteAway(away.endsAt)))) + 1;
  return (
    <PlainTable
      caption={t('caption')}
      rows={items}
      rowKey={(away) => away.id}
      columns={[
        {
          id: 'person',
          header: t('person'),
          primary: true,
          cell: (away) => (
            <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
              <span className="font-semibold">{personOf(away)}</span>
              {away.note === null ? null : (
                <span className="text-text-muted text-body-dense font-normal">{away.note}</span>
              )}
            </span>
          ),
        },
        {
          id: 'why',
          header: t('why'),
          phonePlace: 'end',
          phoneLabel: null,
          cell: (away) => <StatusBadge>{t(`kinds.${away.kind}`)}</StatusBadge>,
        },
        {
          id: 'when',
          header: t('when'),
          numeric: true,
          phonePlace: 'line',
          phoneLabel: null,
          cell: (away) => (
            <span className="flex flex-col">
              <span>{keepDates(when(away))}</span>
              <span className="text-text-muted text-body-dense">
                {istDay(new Date(away.startsAt)) <= today
                  ? t('now')
                  : waiting('days', { count: daysOf(away) })}
              </span>
            </span>
          ),
        },
      ]}
      actions={{
        label: t('action'),
        cell: (away) =>
          away.approvedLeave ? (
            <span className="text-text-muted">
              {away.leaveRequestId === null ? (
                t('fromLeave')
              ) : (
                <Link
                  href="/hr/leave"
                  className="text-accent-text inline-flex min-h-6 items-center hover:underline"
                >
                  {t('fromLeave')}
                </Link>
              )}
            </span>
          ) : (
            <ActButton
              size="sm"
              variant="secondary"
              label={t('removeFor', { person: personOf(away) })}
              action={removeUnavailability}
              input={() => ({ entityId, unavailabilityId: away.id })}
              title={t('removeAsk.title', { person: personOf(away) })}
              detail={t('removeAsk.detail', {
                kind: t(`kinds.${away.kind}`),
                when: when(away),
                person: personOf(away),
              })}
              confirmLabel={t('removeAsk.submit')}
              done={t('removeAsk.done')}
            >
              {t('remove')}
            </ActButton>
          ),
      }}
    />
  );
}
