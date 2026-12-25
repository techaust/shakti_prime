'use client';

import type { ScheduleConflictDto, SeenClash } from '@shakti/contracts';
import type { QuestionReason } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isClash, seenClashesIn } from '../../screens/schedule';
import type { CommandFailure } from '../screens/use-command';
import { useClashText, type Names } from './use-conflict-words';

/** The longest reason to go over a clash (`overrideReason`). */
const REASON_MAX = 300;

/**
 * A question whose save may find a clash the check before it did not name: a visit a colleague
 * booked meanwhile, or approved leave the schedule does not hold yet. It then stays open, names every
 * clash the save found, what is new first, and asks the reason, which goes with the clashes that were
 * shown, so that none is saved over unseen. Leave only asked for is named the same way, and asks none.
 * `known` are the clashes named before the question is asked.
 */
export function useClashAtSave(
  words: 'schedule.visit.confirm' | 'schedule.form',
  names: Names,
  known: readonly ScheduleConflictDto[] = [],
) {
  const t = useTranslations(words);
  const [found, setFound] = useState<{
    conflicts: readonly ScheduleConflictDto[];
    before: readonly ScheduleConflictDto[];
  }>();
  const conflicts = found?.conflicts ?? known;
  const told = conflicts.length > 0;
  const asks = conflicts.some(isClash);
  const text = useClashText(names)(conflicts, found?.before);
  const reason: QuestionReason = {
    label: t('reason'),
    helper: t('reasonHelper'),
    missingText: t('reasonMissing'),
    required: true,
    maxLength: REASON_MAX,
  };
  return {
    /** The clashes, and leave asked for, in words; none when there are none. */
    clashes: told ? text : undefined,
    question: {
      ...(asks ? { reason } : {}),
      onFailed: (failure: CommandFailure) => {
        if (failure.conflicts !== undefined) {
          setFound({ conflicts: failure.conflicts, before: conflicts });
        }
      },
    },
    /** What the command is given: the reason once one is asked, and what it was given for. */
    given: (typed: string): { overrideReason: string | null; seenClashes: SeenClash[] } => ({
      overrideReason: asks ? typed : null,
      seenClashes: seenClashesIn(conflicts),
    }),
  };
}

/** The detail of a question, led by the clashes it goes over. */
export const withClashes = (clashes: string | undefined, detail: string): string =>
  clashes === undefined ? detail : `${clashes} ${detail}`;
