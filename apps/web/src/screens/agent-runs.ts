// G6 Admin › Agents › Runs and a run's trace (docs/runs/phase6/g6-phase6-exit.md point 10): the
// addresses and the reading of the list's address. Pure functions, so the pages and their tests
// share them.

import type { PermissionGrant } from '@shakti/contracts';

/**
 * What opening the runs and traces needs beside Admin › Agents' own control: the audit trail at a
 * company (the traces' policy) and the Executive's agent control, so a General Manager, who reads
 * the audit trail and stops agents but sets no autonomy, has no link and no page.
 */
export const AGENT_TRACES_REQUIRE: readonly PermissionGrant[] = [
  { key: 'audit.read', scope: 'entity' },
  { key: 'agents.autonomy.write', scope: 'entity' },
];

/** What the runs list shows: one company, an agent or every one, an outcome or every one. */
export interface RunsQuery {
  entityId: number | undefined;
  agent: string | undefined;
  outcome: string | undefined;
  cursor: string | undefined;
}

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

/**
 * The runs list's address read: the company named (one the viewer works for, else the fallback),
 * an agent and an outcome among those given (anything else is every one), and the page's cursor.
 */
export function runsQuery(
  params: Record<string, string | string[] | undefined>,
  options: {
    entityIds: readonly number[];
    fallbackEntityId: number | undefined;
    agents: readonly string[];
    outcomes: readonly string[];
  },
): RunsQuery {
  const company = Number(one(params.company));
  const agent = one(params.agent);
  const outcome = one(params.outcome);
  const cursor = one(params.cursor);
  return {
    entityId: options.entityIds.includes(company) ? company : options.fallbackEntityId,
    agent: agent !== undefined && options.agents.includes(agent) ? agent : undefined,
    outcome: outcome !== undefined && options.outcomes.includes(outcome) ? outcome : undefined,
    cursor: cursor !== undefined && /^[A-Za-z0-9_-]{1,200}$/.test(cursor) ? cursor : undefined,
  };
}

/** The runs list of a company, by agent and outcome, from a page's cursor. */
export function runsHref(
  entityId: number,
  filters: {
    agent?: string | undefined;
    outcome?: string | undefined;
    cursor?: string | undefined;
  } = {},
): string {
  const query = new URLSearchParams({ company: String(entityId) });
  if (filters.agent !== undefined) query.set('agent', filters.agent);
  if (filters.outcome !== undefined) query.set('outcome', filters.outcome);
  if (filters.cursor !== undefined) query.set('cursor', filters.cursor);
  return `/admin/agents/runs?${query.toString()}`;
}

/** A run's trace page. */
export function traceHref(entityId: number, runId: string): string {
  return `/admin/agents/runs/${runId}?company=${String(entityId)}`;
}

/** An agent's name key under `agents.names`: its key without the `agent:` prefix. */
export function agentNameKey(agent: string): string {
  return agent.replace(/^agent:/, '');
}
