'use client';

import type { LeadRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { waitTone } from '../../screens/leads-list';
import { useNearTime } from '../calling/near-time';

/** The one thing a lead waits for, in the few words a row or a card has room for. */
export function useWaitWords(): (wait: LeadRowDto['waitsFor']) => string {
  const t = useTranslations('leadWaits');
  const near = useNearTime();
  return (wait) => {
    const when = wait?.at == null ? undefined : near(wait.at);
    switch (wait?.kind) {
      case undefined:
        return t('nothing');
      case 'owner':
        return t('owner');
      case 'first_call':
        return t(wait.late ? 'firstCallLate' : 'firstCall');
      case 'callback_due':
        return t('callbackDue');
      case 'call_set':
        return t('callSet', { when: when ?? '' });
      case 'follow_up':
        return when === undefined ? t('followUpNone') : t('followUp', { when });
      case 'quote_ready':
        return t('quoteReady');
      case 'sizing_missing':
        return t('sizeMissing');
      case 'quote_answer':
        return t('quoteAnswer');
      case 'quote_expiring':
        return t('quoteEnds', { when: when ?? '' });
      case 'order_held':
        return t('orderHeld');
    }
  };
}

/** What a lead waits for, coloured by whose it is to mend; plain words where nothing waits. */
export function WaitBadge({
  wait,
  own = false,
}: {
  wait: LeadRowDto['waitsFor'];
  /** The list is the reader's own leads, so a late call is theirs to make. */
  own?: boolean;
}) {
  const words = useWaitWords()(wait);
  if (wait === null) return <span className="text-text-muted text-body-dense">{words}</span>;
  return (
    <StatusBadge tone={waitTone(wait, own)} className="h-auto min-h-5 whitespace-normal">
      {words}
    </StatusBadge>
  );
}
