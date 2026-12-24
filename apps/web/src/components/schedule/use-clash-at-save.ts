'use client';

import type { QuestionReason } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { clashAtSave } from '../../screens/schedule';

/** The longest reason to go over a clash (`overrideReason`). */
const REASON_MAX = 300;

/**
 * A question whose save may be refused for a clash the check before it did not name (approved leave
 * the schedule does not hold yet, `clashAtSave()`): it then stays open and asks the reason too.
 * `clashing` says that a clash is known before the question is asked.
 */
export function useClashAtSave(
  words: 'schedule.visit.confirm' | 'schedule.form',
  clashing = false,
) {
  const t = useTranslations(words);
  const [refused, setRefused] = useState(false);
  const asks = clashing || refused;
  const reason: QuestionReason = {
    label: t('reason'),
    helper: t('reasonHelper'),
    missingText: t('reasonMissing'),
    required: true,
    maxLength: REASON_MAX,
  };
  return {
    question: {
      ...(asks ? { reason } : {}),
      onFailed: (failure: { error: string }) => {
        if (clashAtSave(failure)) setRefused(true);
      },
    },
    /** What the command is given: the reason once one is asked, else none. */
    overrideReason: (given: string) => (asks ? given : null),
  };
}
