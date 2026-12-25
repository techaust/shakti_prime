import type { ScheduleConflictDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { isClash, newClashes } from '../../screens/schedule';

/** People by id, as the board and the forms name them. */
export type Names = Readonly<Record<string, string>>;

/**
 * The clashes of a visit, or of the people who join a crew with its visits to come (`of`), each in
 * a sentence: whom, and with what, as `findScheduleConflicts()` found it. One said already is not
 * said again: a person's leave meets every visit of their crew that day. Those that were not `before`
 * lead, and say that they are new.
 */
export function useConflictWords(
  names: Names,
  of: 'visit' | 'crew' = 'visit',
): (
  conflicts: readonly ScheduleConflictDto[],
  before?: readonly ScheduleConflictDto[],
) => string[] {
  const t = useTranslations('schedule');
  const words = useTranslations(of === 'crew' ? 'schedule.crews.clashes' : 'schedule.conflicts');
  const sentence = (clash: ScheduleConflictDto): string => {
    const { kind, personId, projectNo, unavailabilityKind, neededMin, gapMin } = clash;
    // The customer, as every screen names a visit; its number when their details were removed.
    const name = clash.customerName ?? projectNo;
    const person = names[personId] ?? t('someone');
    switch (kind) {
      case 'double_booking':
        // Another company's visit has no name here: the person is busy, and no more is said.
        return name === null ? words('busy', { person }) : words('busyFor', { person, name });
      case 'cannot_go':
        return words('cannotGo', { person });
      case 'no_sign_in':
        return words('noSignIn', { person });
      case 'travel_time':
        return words('travel', { person, needed: neededMin ?? 0, gap: gapMin ?? 0 });
      case 'asked_away':
        return words('askedAway', { person });
      case 'unavailable':
        return words(unavailabilityKind ?? 'other', { person });
    }
  };
  return (conflicts, before = []) => {
    const fresh = new Set(newClashes(conflicts, before).map(sentence));
    const rest = [...new Set(conflicts.map(sentence))].filter((said) => !fresh.has(said));
    return [...[...fresh].map((clash) => words('new', { clash })), ...rest];
  };
}

/** The clashes of a visit in one text. */
export function useClashText(
  names: Names,
): (conflicts: readonly ScheduleConflictDto[], before?: readonly ScheduleConflictDto[]) => string {
  const words = useConflictWords(names);
  return (conflicts, before) => words(conflicts, before).join(' ');
}

/** The first clash of a visit in the few words that its card on the board has room for. */
export function useShortClash(): (conflicts: readonly ScheduleConflictDto[]) => string | undefined {
  const t = useTranslations('schedule.clash');
  return (conflicts) => {
    const first = conflicts.find(isClash);
    if (first === undefined) return undefined;
    if (first.kind === 'travel_time') {
      return t('short', { minutes: (first.neededMin ?? 0) - (first.gapMin ?? 0) });
    }
    if (first.kind === 'cannot_go') return t('gone');
    if (first.kind === 'no_sign_in') return t('noSignIn');
    return t(first.kind === 'unavailable' ? 'away' : 'busy');
  };
}
