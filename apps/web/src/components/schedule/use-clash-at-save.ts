'use client';

import type { ScheduleConflictDto, SeenAway } from '@shakti/contracts';
import type { QuestionReason } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { seenAwayIn } from '../../screens/schedule';
import type { CommandFailure } from '../screens/use-command';
import { useClashText, type Names } from './use-conflict-words';

/** The longest reason to go over a clash (`overrideReason`). */
const REASON_MAX = 300;

/**
 * A question whose save may find a clash the check before it did not name: approved leave the
 * schedule does not hold yet. It then stays open, names every clash the save found and asks the
 * reason; the reason goes with the time away that was shown, so that none is saved over unseen.
 * `known` are the clashes named before the question is asked.
 */
export function useClashAtSave(
  words: 'schedule.visit.confirm' | 'schedule.form',
  names: Names,
  known: readonly ScheduleConflictDto[] = [],
) {
  const t = useTranslations(words);
  const [found, setFound] = useState<readonly ScheduleConflictDto[] | undefined>();
  const conflicts = found ?? known;
  const asks = conflicts.length > 0;
  const text = useClashText(names)(conflicts);
  const reason: QuestionReason = {
    label: t('reason'),
    helper: t('reasonHelper'),
    missingText: t('reasonMissing'),
    required: true,
    maxLength: REASON_MAX,
  };
  return {
    /** The clashes in words; none when there are none. */
    clashes: asks ? text : undefined,
    question: {
      ...(asks ? { reason } : {}),
      onFailed: (failure: CommandFailure) => {
        if (failure.conflicts !== undefined) setFound(failure.conflicts);
      },
    },
    /** What the command is given: the reason once one is asked, and what it was given for. */
    given: (typed: string): { overrideReason: string | null; seenAway: SeenAway[] } =>
      asks
        ? { overrideReason: typed, seenAway: seenAwayIn(conflicts) }
        : { overrideReason: null, seenAway: [] },
  };
}

/** The detail of a question, led by the clashes it goes over. */
export const withClashes = (clashes: string | undefined, detail: string): string =>
  clashes === undefined ? detail : `${clashes} ${detail}`;
