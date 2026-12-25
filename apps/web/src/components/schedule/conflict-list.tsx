'use client';

import type { ScheduleConflictDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/** One key for each sentence shown: a person's leave that meets two visits of a crew is said once. */
const keyOf = (c: ScheduleConflictDto) =>
  [c.kind, c.personId, c.slotId ?? c.unavailabilityKind, c.neededMin, c.gapMin].join(':');

/**
 * The conflicts of a visit, or of the people joining a crew with its visits to come (`of`), each
 * named once in a sentence: who, and what it clashes with, as `findScheduleConflicts()` found them
 * (question 6 (a)).
 */
export function ConflictList({
  conflicts,
  nameOf,
  of = 'visit',
}: {
  conflicts: readonly ScheduleConflictDto[];
  /** A person's name by id. */
  nameOf: (personId: string) => string;
  of?: 'visit' | 'crew';
}) {
  const t = useTranslations('schedule.conflicts');
  if (conflicts.length === 0) return null;
  const crew = of === 'crew';
  const named = new Map(conflicts.map((c) => [keyOf(c), c]));
  const sentence = (c: ScheduleConflictDto): string => {
    const person = nameOf(c.personId);
    if (c.kind === 'double_booking') {
      // The server names another visit's project for the request's companies only.
      const { projectNo } = c;
      return projectNo === null
        ? t(crew ? 'crew.doubleBooking' : 'doubleBooking', { person })
        : t(crew ? 'crew.doubleBookingProject' : 'doubleBookingProject', { person, projectNo });
    }
    if (c.kind === 'unavailable') {
      return c.unavailabilityKind === null
        ? t(crew ? 'crew.awayNoKind' : 'awayNoKind', { person })
        : t(crew ? 'crew.away' : 'away', { person, kind: t(`kinds.${c.unavailabilityKind}`) });
    }
    return t(crew ? 'crew.travel' : 'travel', {
      person,
      needed: c.neededMin ?? 0,
      gap: c.gapMin ?? 0,
    });
  };
  return (
    <div role="alert" className="border-warning bg-warning-soft rounded-md border p-3 text-sm">
      <p className="font-medium">{t(crew ? 'crew.heading' : 'heading', { count: named.size })}</p>
      <ul className="mt-1 list-disc pl-5">
        {[...named].map(([key, c]) => (
          <li key={key}>{sentence(c)}</li>
        ))}
      </ul>
    </div>
  );
}
