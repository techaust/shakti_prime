'use client';

import { useTranslations } from 'next-intl';
import { AGENT_ROLES, agentNameKey } from '../../screens/contract-values';

/** An assistant's plain name, or none for one this screen does not know. */
export function useAssistantName(): (agent: string | null) => string | null {
  const names = useTranslations('agents.names');
  return (asked) => {
    const agent = AGENT_ROLES.find((a) => a === asked);
    return agent === undefined ? null : names(agentNameKey(agent));
  };
}
