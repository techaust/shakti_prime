'use client';

import type { EmptyMobileDeviceDto, MobileDeviceDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { emptyMobileDevice } from '../../actions/field';
import { formatDateTime } from '../../screens/format';
import { useFailureSentence } from '../companies/failure-sentence';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

/**
 * The question before a phone is emptied: who it is for, what goes and does not come back, what the
 * phone last said was waiting on it, and that it hears only when it is opened with a signal. It
 * never says how much is lost, only what the phone said. It asks of the sign-in it was opened with:
 * a phone found meanwhile, whose person signed in on it again, is not emptied unseen. Drawn for one
 * opening.
 */
export function EmptyPhoneQuestion({
  phone,
  phoneName,
  name,
  returnFocusTo,
  onClose,
  onDone,
  onRefused,
}: {
  phone: MobileDeviceDto;
  phoneName: string;
  /** The person's. */
  name: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (order: EmptyMobileDeviceDto) => void;
  /** The page behind it is older than what the office says. */
  onRefused: () => void;
}) {
  const t = useTranslations('users.phones');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(emptyMobileDevice);
  const { seen, changed, otherFailure } = useAsRead({ signedInAt: phone.signedInAt }, failure, {
    signedInAt: { label: t('signedInFact'), show: formatDateTime },
  });
  const refusal = useFailureSentence(otherFailure);
  const live = phone.revokedAt === null;
  const { waiting } = phone;
  const lines: string[] = [
    t(live ? 'askUse' : 'askUseSignedOut', { name }),
    t('askRemoves'),
    waiting === null
      ? t('askNoReport')
      : t('askWaiting', {
          time: formatDateTime(waiting.reportedAt),
          changes: waiting.changes,
          photos: waiting.photos,
        }),
    phone.lastSeenAt === null
      ? t('askWhen')
      : `${t('askWhen')} ${t('askLastUsed', { time: formatDateTime(phone.lastSeenAt) })}`,
  ];
  return (
    <Question
      open
      serious
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('askTitle', { phone: phoneName })}
      detail={lines.map((line, i) => (
        <span key={i} className={i === 0 ? 'block' : 'mt-3 block'}>
          {keepDates(line)}
        </span>
      ))}
      confirmLabel={t(live ? 'signOutAndEmpty' : 'emptyPhone')}
      keepLabel={t('askKeep')}
      pending={pending}
      changed={changed}
      // Whom to turn to, when somebody the reader may see used the phone last.
      error={otherFailure?.name === undefined ? refusal : t('usedBy', { name: otherFailure.name })}
      onConfirm={() => {
        run(
          { id: phone.id, confirm: true, seen },
          (order) => {
            toast.success(t('emptyDone'));
            onClose();
            onDone(order);
          },
          { onFailed: onRefused },
        );
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
