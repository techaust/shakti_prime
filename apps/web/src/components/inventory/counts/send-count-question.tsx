'use client';

import { toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { submitStockCount } from '../../../actions/stock-counts';
import { FailureWords } from '../../screens/save-failure';
import { useCommand } from '../../screens/use-command';

/** Asks before a finished count goes to the manager, after which nothing of it changes. */
export function SendCountQuestion({
  entityId,
  countId,
  hubName,
  onClose,
}: {
  entityId: number;
  countId: string;
  hubName: string;
  onClose: () => void;
}) {
  const t = useTranslations('inventory.counts.sheet');
  const router = useRouter();
  const submit = useCommand(submitStockCount);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('sendTitle', { hub: hubName })}
      detail={t('sendDetail')}
      confirmLabel={t('submit')}
      keepLabel={t('sendKeep')}
      pending={submit.pending}
      {...(submit.failure === undefined
        ? {}
        : { error: <FailureWords failure={submit.failure} /> })}
      failed={t('sendFailed')}
      onConfirm={() => {
        submit.run({ entityId, countId }, () => {
          toast.success(t('submitted'));
          onClose();
          router.refresh();
        });
      }}
    />
  );
}
