'use client';

import { useTranslations } from 'next-intl';
import type { LeadAnswer } from './lead-questions';

/** The sentence once a question was answered, on every screen that asks one. */
export function useAnswerWords(): (
  answer: LeadAnswer,
  lead: { customerName: string },
  stageName: string,
  when: (value: string) => string,
) => string {
  const t = useTranslations('leadBoard');
  return (answer, { customerName: name }, stage, when) => {
    switch (answer.question) {
      case 'move':
        return t('moveDialog.done', { name, stage });
      case 'give':
        return t('assignDialog.done', { name, person: answer.ownerName });
      case 'callBack':
        return t('callBackDialog.done', { name, when: when(answer.dueAt) });
      case 'later':
        return t('nurtureDialog.done', { name });
      case 'lose':
        return t('loseDialog.done', { name });
      case 'win':
        return t('winDialog.done', { name });
      case 'reopen':
        return t('reopenDialog.done', { name });
    }
  };
}
