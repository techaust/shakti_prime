import type { AgentRoleKey } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { agentRuns } from '../../actions/agent-runs';
import { AGENT_ROLES, AGENT_RUN_OUTCOME_VALUES, agentNameKey } from '../../screens/contract-values';
import { firstFailure } from '../../screens/result';
import { FailedRead } from '../integrations/failed-read';
import { ListFilters, type ListFilter } from '../shell/list-filters';
import { RunsTable } from './runs-table';

/**
 * What the assistants did in one company in the last 30 days, or what one of them did
 * (docs/runs/phase7/vs-settings-systems.md point 7): the filters stand in the address and apply at
 * once. The page checks who may read it; the read checks again.
 */
export async function AssistantRuns({
  agent,
  entityId,
  box,
  query,
}: {
  /** The one whose page this is; every assistant without it, with a filter for them. */
  agent?: AgentRoleKey;
  entityId: number;
  /** The box that chooses the company, for a person who works in several. */
  box: ReactNode;
  query: Record<string, string | string[] | undefined>;
}) {
  const t = await getTranslations('agents.runs');
  const agents = await getTranslations('agents');
  const outcome = AGENT_RUN_OUTCOME_VALUES.find((o) => o === query.outcome);
  const chosen = agent ?? AGENT_ROLES.find((a) => a === query.agent);
  const asked = {
    entityId,
    ...(chosen === undefined ? {} : { agent: chosen }),
    ...(outcome === undefined ? {} : { outcome }),
  };
  const page = await agentRuns(asked);
  const filters: ListFilter[] = [
    ...(agent === undefined
      ? [
          {
            param: 'agent',
            label: t('agentFilter'),
            all: t('allAgents'),
            options: AGENT_ROLES.map((a) => ({
              value: a,
              label: agents(`names.${agentNameKey(a)}`),
            })),
          },
        ]
      : []),
    {
      param: 'outcome',
      label: t('outcomeFilter'),
      all: t('allOutcomes'),
      options: AGENT_RUN_OUTCOME_VALUES.map((o) => ({ value: o, label: agents(`outcome.${o}`) })),
    },
  ];
  return (
    <>
      <div className="flex flex-wrap items-start gap-2">
        {box}
        <ListFilters label={t('filters')} filters={filters} />
      </div>
      {page.ok ? (
        <RunsTable
          key={JSON.stringify(asked)}
          initial={page.data}
          asked={asked}
          named={agent === undefined}
        />
      ) : (
        <FailedRead failure={firstFailure(page)} title={t('failed')} />
      )}
    </>
  );
}
