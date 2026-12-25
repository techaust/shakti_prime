'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { suspendUser } from '../../actions/admin';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';
import { useRefusal } from './use-act';

/** The longest reason `admin.user.suspend` keeps. */
const REASON_MAX = 200;

/**
 * Suspends somebody who left, in the words of Team members. HR may have put them back on a staff
 * list since the page was read: the press is then refused, and the question says so. Drawn for one
 * opening.
 */
export function SuspendQuestion({
  userId,
  name,
  onStaffElsewhere,
  returnFocusTo,
  onClose,
  onDone,
}: {
  userId: string;
  name: string;
  /** As the list they were pressed in says: whether a company has them on its staff list. */
  onStaffElsewhere: boolean;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('leaving.suspend');
  const common = useTranslations('leaving');
  const { run, pending, failure } = useCommand(suspendUser);
  const { seen, changed, otherFailure } = useAsRead({ onStaffElsewhere }, failure, {
    onStaffElsewhere: {
      label: t('staffList'),
      show: (on) => t(on ? 'onStaffList' : 'offStaffList'),
    },
  });
  const refusal = useRefusal(otherFailure);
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
      changed={changed}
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
        run({ userId, seen, ...(reason === '' ? {} : { reason }) }, () => {
          toast.success(t('done', { name }));
          onDone();
        });
      }}
    />
  );
}
