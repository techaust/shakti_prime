'use client';

import type { CustomerWorkDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { workTone } from '../../screens/customers-list';
import { useWaitWords } from '../leads/wait-badge';

/** One thing that is open with a customer, in the same few words on the list and on their page. */
export function useWorkWords(): (work: CustomerWorkDto) => string {
  const t = useTranslations('customerWork');
  const waits = useWaitWords();
  return (work) => {
    switch (work.kind) {
      case 'lead':
        // A lead that waits for nothing is told by where it stands.
        return work.waitsFor === null ? work.stageName : waits(work.waitsFor);
      case 'order':
        if (work.creditHeld) return t('order.held');
        return work.state === 'confirmed' || work.state === 'partially_dispatched'
          ? t(`order.${work.state}`)
          : t('order.draft');
      case 'project':
        return t(work.state === 'on_hold' ? 'project.on_hold' : 'project.active');
    }
  };
}

export function WorkBadge({ work }: { work: CustomerWorkDto }) {
  const words = useWorkWords()(work);
  return (
    <StatusBadge tone={workTone(work)} className="h-auto min-h-5 whitespace-normal">
      {words}
    </StatusBadge>
  );
}
