'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { reactivateUser } from '../../actions/admin';
import { useAct } from './use-act';

/**
 * Opens a sign-in that was closed: of somebody back on the staff list, and from a person's own page.
 * Drawn for one opening.
 */
export function ReactivateQuestion({
  userId,
  name,
  left = false,
  returnFocusTo,
  onClose,
  onDone,
}: {
  userId: string;
  name: string;
  /** No staff list has them, which is said, since HR puts them back on one. */
  left?: boolean;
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
      detail={left ? `${t('intro')} ${t('left')}` : t('intro')}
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
