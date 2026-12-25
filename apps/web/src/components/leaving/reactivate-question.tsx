'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { reactivateUser } from '../../actions/admin';
import { useAct } from './use-act';

/** Opens the sign-in of somebody back on the staff list. Drawn for one opening. */
export function ReactivateQuestion({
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
  const t = useTranslations('leaving.reactivate');
  const common = useTranslations('leaving');
  const { run, pending, refusal } = useAct(reactivateUser);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('title', { name })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      keepLabel={common('cancel')}
      pending={pending}
      error={refusal}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={() => {
        run({ userId }, (user) => {
          toast.success(t(user.status === 'invited' ? 'doneInvited' : 'done', { name }));
          onDone();
        });
      }}
    />
  );
}
