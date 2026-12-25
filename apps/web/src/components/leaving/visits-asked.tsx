'use client';

import type { VisitsInTheWayDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { CommandFailure } from '../screens/use-command';
import { dayWithName } from '../../screens/calendar-days';
import { istDay } from '../../screens/ist';
import { visitsShown } from '../../screens/leaving';
import { istTime, moveVisitHref } from '../../screens/schedule';

/** Which decision the visits stand in the way of. */
export type VisitsAskedFor = 'leave' | 'lastDay' | 'role' | 'project';

/**
 * The visits that a decision about a person would leave without them, in its question: how many, and
 * of each the customer, the village and the hour as far as the reader may read it. For whoever plans
 * visits each is a way to give it to somebody else, in a tab of its own, so that what was written in
 * the question stays. Nothing where none stands.
 */
export function VisitsAsked({
  of,
  visits,
  coming = false,
  unread,
  plans,
}: {
  of: VisitsAskedFor;
  visits: VisitsInTheWayDto | undefined;
  coming?: boolean;
  unread?: CommandFailure | undefined;
  /** The reader plans visits, and so may give them to somebody else. */
  plans: boolean;
}) {
  const t = useTranslations('visitsAsked');
  if (visits === undefined) {
    if (!coming && unread === undefined) return null;
    return (
      <span role="status" className="mt-2 block">
        {t(coming ? 'coming' : 'unread')}
      </span>
    );
  }
  const count = visitsShown(visits);
  if (count === 0) return null;
  return (
    <span className="mt-2 block">
      <strong className="text-text block font-medium">{t(`of.${of}`, { count })}</strong>
      <span role="list" className="block">
        {visits.visits.map((visit) => {
          const name = visit.customerName ?? t('noCustomer');
          const said = t('line', {
            name: visit.village === null ? name : t('place', { name, village: visit.village }),
            day: dayWithName(istDay(new Date(visit.startsAt))),
            time: istTime(visit.startsAt),
          });
          return (
            <span key={visit.id} role="listitem" className="block break-words">
              {plans ? (
                <Link
                  href={moveVisitHref(visit.entityId, visit.id)}
                  target="_blank"
                  className="text-accent-text font-medium underline-offset-4 hover:underline"
                >
                  {said}
                </Link>
              ) : (
                said
              )}
              {visit.state === 'proposed' ? ` ${t('offered')}` : null}
            </span>
          );
        })}
      </span>
      {visits.others === 0 ? null : (
        <span className="block">
          {t(visits.visits.length === 0 ? 'othersOnly' : 'others', { count: visits.others })}
        </span>
      )}
      <span className="mt-1 block">{t(plans ? 'givePlans' : 'give')}</span>
    </span>
  );
}
