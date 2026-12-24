import type { ScheduleConflictDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/** People by id, as the board and the forms name them. */
export type Names = Readonly<Record<string, string>>;

/**
 * The clashes of a visit, or of the people who join a crew with its visits to come (`of`), each in
 * a sentence: whom, and with what, as `findScheduleConflicts()` found it. One said already is not
 * said again: a person's leave meets every visit of their crew that day.
 */
export function useConflictWords(
  names: Names,
  of: 'visit' | 'crew' = 'visit',
): (conflicts: readonly ScheduleConflictDto[]) => string[] {
  const t = useTranslations('schedule');
  const words = useTranslations(of === 'crew' ? 'schedule.crews.clashes' : 'schedule.conflicts');
  const sentence = (clash: ScheduleConflictDto): string => {
    const { kind, personId, projectNo, unavailabilityKind, neededMin, gapMin } = clash;
    const person = names[personId] ?? t('someone');
    switch (kind) {
      case 'double_booking':
        // Another company's visit has no number here: the person is busy, and no more is said.
        return projectNo === null
          ? words('busy', { person })
          : words('busyFor', { person, projectNo });
      case 'travel_time':
        return words('travel', { person, needed: neededMin ?? 0, gap: gapMin ?? 0 });
      case 'unavailable':
        return words(unavailabilityKind ?? 'other', { person });
    }
  };
  return (conflicts) => [...new Set(conflicts.map(sentence))];
}

/** The clashes of a visit in one text. */
export function useClashText(names: Names): (conflicts: readonly ScheduleConflictDto[]) => string {
  const words = useConflictWords(names);
  return (conflicts) => words(conflicts).join(' ');
}

/** The first clash of a visit in the few words that its card on the board has room for. */
export function useShortClash(): (conflicts: readonly ScheduleConflictDto[]) => string | undefined {
  const t = useTranslations('schedule.clash');
  return ([first]) => {
    if (first === undefined) return undefined;
    if (first.kind === 'travel_time') {
      return t('short', { minutes: (first.neededMin ?? 0) - (first.gapMin ?? 0) });
    }
    return t(first.kind === 'unavailable' ? 'away' : 'busy');
  };
}
