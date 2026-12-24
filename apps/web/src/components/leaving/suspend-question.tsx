'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { suspendUser } from '../../actions/admin';
import { useAct } from './use-act';

/** The longest reason `admin.user.suspend` keeps. */
const REASON_MAX = 200;

/** Suspends somebody who left, in the words of Team members. Drawn for one opening. */
export function SuspendQuestion({
  userId,
  name,
  returnFocusTo,
  onClose,
  onDone,
}: {
  userId: string;
  name: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('leaving.suspend');
  const common = useTranslations('leaving');
  const { run, pending, refusal } = useAct(suspendUser);
  return (
    <Question
      open
      serious
      onOpenChange={onClose}
      title={t('title', { name })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      keepLabel={common('cancel')}
      pending={pending}
      error={refusal}
      reason={{
        label: t('reason'),
        helper: t('reasonHelper'),
        required: false,
        maxLength: REASON_MAX,
        missingText: '',
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={(reason) => {
        run({ userId, ...(reason === '' ? {} : { reason }) }, () => {
          toast.success(t('done', { name }));
          onDone();
        });
      }}
    />
  );
}
