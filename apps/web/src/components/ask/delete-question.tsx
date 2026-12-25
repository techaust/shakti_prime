'use client';

import { loadQuestionDialog, Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { ErrorFact } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/** All that the question needs, so that it is there when the signal has gone by then. */
export const loadWhole = loadQuestionDialog;

/** The question before an earlier one is deleted for good. */
export function DeleteQuestion({
  open,
  pending,
  failure,
  onClose,
  onDelete,
}: {
  open: boolean;
  pending: boolean;
  failure: CommandFailure | undefined;
  onClose: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('ask.delete');
  return (
    <Question
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t('title')}
      detail={t('detail')}
      confirmLabel={t('deleteForGood')}
      keepLabel={t('keepIt')}
      serious
      pending={pending}
      error={failure === undefined ? undefined : <ErrorFact reason={failure.error} />}
      failed={t('failed')}
      onConfirm={onDelete}
    />
  );
}
