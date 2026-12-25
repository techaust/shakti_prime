import type { AgentRoleKey } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { agentRuns } from '../../actions/agent-runs';
import { AGENT_ROLES, AGENT_RUN_OUTCOME_VALUES, agentNameKey } from '../../screens/contract-values';
import { firstFailure } from '../../screens/result';
import { FailedRead } from '../integrations/failed-read';
import { addressWith } from '../shell/list-filter-address';
import { ListFilters, type ListFilter } from '../shell/list-filters';
import { RunsTable } from './runs-table';

/**
 * What the assistants did in one company in the last 30 days, or what one of them did
 * (docs/runs/phase7/vs-settings-systems.md point 7): the filters stand in the address and apply at
 * once, and so does how far back the list has gone, so a way back opens the same runs. The page checks who may read it; the read checks again.
 */
export async function AssistantRuns({
  agent,
  entityId,
  href,
  box,
  query,
}: {
  /** The one whose page this is; every assistant without it, with a filter for them. */
  agent?: AgentRoleKey;
  entityId: number;
  /** The page's own address with its company, which the choices below are added to. */
  href: Route;
  /** The box that chooses the company, for a person who works in several. */
  box: ReactNode;
  query: Record<string, string | string[] | undefined>;
}) {
  const t = await getTranslations('agents.runs');
  const agents = await getTranslations('agents');
  const outcome = AGENT_RUN_OUTCOME_VALUES.find((o) => o === query.outcome);
  const chosen = agent ?? AGENT_ROLES.find((a) => a === query.agent);
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const page = await agentRuns({
    entityId,
    ...(chosen === undefined ? {} : { agent: chosen }),
    ...(outcome === undefined ? {} : { outcome }),
    ...(cursor === undefined ? {} : { cursor }),
  });
  /** This list from another run on; from its newest without one. */
  const from = (run = '') => {
    const [path = '', search = ''] = href.split('?');
    const agentAsked = agent === undefined ? (chosen ?? '') : '';
    return addressWith(path, search, {
      agent: agentAsked,
      outcome: outcome ?? '',
      cursor: run,
    }) as Route;
  };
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
        <ListFilters label={t('filters')} wraps filters={filters} startsOver={['cursor']} />
      </div>
      {page.ok ? (
        <RunsTable rows={page.data.items} entityId={entityId} named={agent === undefined} />
      ) : (
        <FailedRead failure={firstFailure(page)} title={t('failed')} />
      )}
      {cursor === undefined && !(page.ok && page.data.nextCursor !== null) ? null : (
        <nav aria-label={t('pages')} className="flex flex-wrap justify-center gap-2">
          {cursor === undefined ? null : (
            <Button asChild variant="secondary">
              <Link href={from()}>{t('toNewest')}</Link>
            </Button>
          )}
          {page.ok && page.data.nextCursor !== null ? (
            <Button asChild variant="secondary">
              <Link href={from(page.data.nextCursor)}>{t('showEarlier')}</Link>
            </Button>
          ) : null}
        </nav>
      )}
    </>
  );
}
