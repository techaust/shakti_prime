'use client';

import type { ScheduleConflictDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/**
 * The conflicts of a visit, each named in a sentence: who, and what it clashes with, as
 * `findScheduleConflicts()` found them (question 6 (a)).
 */
export function ConflictList({
  conflicts,
  nameOf,
  projectOf,
}: {
  conflicts: readonly ScheduleConflictDto[];
  /** A person's name by id. */
  nameOf: (personId: string) => string;
  /** The project number of another visit, when the board shows it. */
  projectOf: (slotId: string) => string | undefined;
}) {
  const t = useTranslations('schedule.conflicts');
  if (conflicts.length === 0) return null;
  return (
    <div role="alert" className="border-warning bg-warning-soft rounded-md border p-3 text-sm">
      <p className="font-medium">{t('heading', { count: conflicts.length })}</p>
      <ul className="mt-1 list-disc pl-5">
        {conflicts.map((c) => {
          const person = nameOf(c.personId);
          const projectNo = c.slotId === null ? undefined : projectOf(c.slotId);
          const key = `${c.kind}:${c.personId}:${c.slotId ?? c.unavailabilityId ?? ''}`;
          if (c.kind === 'double_booking') {
            return (
              <li key={key}>
                {projectNo === undefined
                  ? t('doubleBooking', { person })
                  : t('doubleBookingProject', { person, projectNo })}
              </li>
            );
          }
          if (c.kind === 'unavailable') {
            return (
              <li key={key}>
                {c.unavailabilityKind === null
                  ? t('awayNoKind', { person })
                  : t('away', { person, kind: t(`kinds.${c.unavailabilityKind}`) })}
              </li>
            );
          }
          return (
            <li key={key}>
              {t('travel', { person, needed: c.neededMin ?? 0, gap: c.gapMin ?? 0 })}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
