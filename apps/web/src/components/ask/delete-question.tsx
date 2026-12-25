'use client';

import { QuestionDialog } from '@shakti/ui/question-dialog';
import { useTranslations } from 'next-intl';
import { ErrorFact } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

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
    <QuestionDialog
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
      onConfirm={onDelete}
    />
  );
}
