'use client';

import type { AgentRoleKey } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { setKillSwitch } from '../../actions/agents';
import { agentNameKey } from '../../screens/contract-values';
import { AskButton, AskMore, AskQuestion, type AskItem } from '../integrations/ask';

/** Where a stop reaches: one company, or (null) every company of the group. */
interface Level {
  entityId: number | null;
  /** The company's name; nothing for the group. */
  company: string | undefined;
}

/**
 * Stops every assistant at the level being viewed, or lets them work again. It stands in the page's
 * header, on a phone in the bar at its foot, and never under More: one question, nothing to type.
 */
export function StopAllAssistants({ entityId, company }: Level) {
  const t = useTranslations('systems.assistants');
  const at = { where: company === undefined ? 'group' : 'company', company: company ?? '' };
  return (
    <AskButton
      // A stop is no everyday act: its words are in the danger colour, and the question is red.
      className="text-danger"
      serious
      title={t('stopAllTitle', at)}
      detail={t('stopAllDetail', at)}
      confirmLabel={t('stopAll', at)}
      keepLabel={t('letThemWork')}
      action={setKillSwitch}
      input={{ agent: null, entityId, enabled: false }}
      done={t('stoppedAll', at)}
    >
      {t('stopAll', at)}
    </AskButton>
  );
}

/** Lets every assistant at the level work again, from the band that says they are stopped. */
export function StartAllAssistants({ entityId, company }: Level) {
  const t = useTranslations('systems.assistants');
  const at = { where: company === undefined ? 'group' : 'company', company: company ?? '' };
  return (
    <AskButton
      variant="primary"
      title={t('startAllTitle', at)}
      detail={t('startAllDetail')}
      confirmLabel={t('startAll')}
      action={setKillSwitch}
      input={{ agent: null, entityId, enabled: true }}
      done={t('startedAll', at)}
    >
      {t('startAll')}
    </AskButton>
  );
}

/** Lets one assistant work again, from the band on its own page. */
export function StartAssistant({ agent, entityId }: Level & { agent: AgentRoleKey }) {
  const t = useTranslations('systems.assistants');
  const names = useTranslations('agents.names');
  const name = names(agentNameKey(agent));
  return (
    <AskButton
      variant="primary"
      title={t('startOneTitle', { agent: name })}
      detail={t('startOneDetail')}
      confirmLabel={t('startOne')}
      action={setKillSwitch}
      input={{ agent, entityId, enabled: true }}
      done={t('startedOne', { agent: name })}
    >
      {t('startOne')}
    </AskButton>
  );
}

/** More on one assistant's page: what its tab offers, and its stop, which asks. */
export function AssistantMore({
  agent,
  entityId,
  company,
  stop,
  links = [],
}: Level & {
  agent: AgentRoleKey;
  /** It works at this level and the person may stop it here. */
  stop: boolean;
  links?: readonly { id: string; label: string; href: string }[];
}) {
  const t = useTranslations('systems.assistants');
  const names = useTranslations('agents.names');
  const name = names(agentNameKey(agent));
  const at = {
    agent: name,
    where: company === undefined ? 'group' : 'company',
    company: company ?? '',
  };
  const items: AskItem[] = [
    ...links,
    ...(stop
      ? [
          {
            id: 'stop',
            label: t('stopOne'),
            serious: true,
            question: (by: Parameters<NonNullable<AskItem['question']>>[0]) => (
              <AskQuestion
                {...by}
                serious
                title={t('stopOneTitle', at)}
                detail={t('stopOneDetail', at)}
                confirmLabel={t('stopOne')}
                keepLabel={t('letItWork')}
                action={setKillSwitch}
                input={{ agent, entityId, enabled: false }}
                done={t('stoppedOne', { agent: name })}
              />
            ),
          },
        ]
      : []),
  ];
  return <AskMore label={t('more', { agent: name })} items={items} />;
}
