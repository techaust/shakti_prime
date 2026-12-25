import type { StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { CompanyMessage, MessageState } from '../../screens/messaging/message-state';
import { WrappingBadge } from '../screens/wrapping-badge';

const STATE_TONE: Record<MessageState, StatusTone> = {
  on: 'success',
  off: 'neutral',
  none: 'danger',
  waiting: 'warning',
  refused: 'danger',
  stopped: 'danger',
};

/** Whether a message reaches customers, in its badge's words. */
export function MessageStateBadge({ state }: Pick<CompanyMessage, 'state'>) {
  const t = useTranslations('whatsappTemplates');
  return <WrappingBadge tone={STATE_TONE[state]}>{t(`state.${state}`)}</WrappingBadge>;
}
