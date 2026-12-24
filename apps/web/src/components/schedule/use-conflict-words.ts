import type { ScheduleConflictDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/** People by id, as the board and the forms name them. */
export type Names = Readonly<Record<string, string>>;

/** A clash as a sentence: whom, and with what, as `findScheduleConflicts()` found it. */
export function useConflictWords(names: Names): (conflict: ScheduleConflictDto) => string {
  const t = useTranslations('schedule');
  return ({ kind, personId, projectNo, unavailabilityKind, neededMin, gapMin }) => {
    const person = names[personId] ?? t('someone');
    switch (kind) {
      case 'double_booking':
        // Another company's visit has no number here: the person is busy, and no more is said.
        return projectNo === null
          ? t('conflicts.busy', { person })
          : t('conflicts.busyFor', { person, projectNo });
      case 'travel_time':
        return t('conflicts.travel', { person, needed: neededMin ?? 0, gap: gapMin ?? 0 });
      case 'unavailable':
        return t(`conflicts.${unavailabilityKind ?? 'other'}`, { person });
    }
  };
}

/** The first clash of a visit in the few words that its card on the board has room for. */
export function useShortClash(): (
  conflicts: readonly ScheduleConflictDto[],
) => string | undefined {
  const t = useTranslations('schedule.clash');
  return ([first]) => {
    if (first === undefined) return undefined;
    if (first.kind === 'travel_time') {
      return t('short', { minutes: (first.neededMin ?? 0) - (first.gapMin ?? 0) });
    }
    return t(first.kind === 'unavailable' ? 'away' : 'busy');
  };
}
