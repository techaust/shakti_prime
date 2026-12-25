'use client';

import type { SignOffPromotionInput } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { signOffPromotion } from '../../actions/agents';
import type { AgentNameKey } from '../../screens/contract-values';
import { AskButton } from '../integrations/ask';

/** An Executive lets one kind of work go on its own in one company, once its record has earned it. */
export function SignOff({
  input,
  agent,
  action,
  company,
  share,
  days,
}: {
  input: SignOffPromotionInput;
  agent: AgentNameKey;
  /** The kind of work, by its name. */
  action: string;
  company: string;
  /** When it goes back to asking by itself. */
  share: string;
  days: string;
}) {
  const t = useTranslations('systems.assistant');
  const names = useTranslations('agents.names');
  const name = names(agent);
  return (
    <AskButton
      label={t('letItLabel', { action })}
      title={t('letItTitle', { agent: name })}
      detail={t('letItDetail', { company, action, share, days })}
      confirmLabel={t('letIt')}
      keepLabel={t('keepAsking')}
      action={signOffPromotion}
      input={input}
      done={t('letItDone', { agent: name })}
    >
      {t('letIt')}
    </AskButton>
  );
}
