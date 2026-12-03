import { ORCHESTRATOR_ACTION_TYPES } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq } from 'drizzle-orm';
import { executeQuery } from '../../command/execute';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { loadAgentConfig } from '../config';
import { agentPrincipal, type AgentStepDeps } from '../runtime';
import { runOrchestrator } from './run';

// The Orchestrator's daily scan of one company (AG2, the run file's point 5): before the working
// day, the company's projects in progress, the longest unchanged first, at most
// `AGENT_DEFAULTS.orchestrator.projectsPerScan` a day, each run as the agent through
// `runOrchestrator()`. Every step is keyed by the day in India, the project and the action type
// (`scanEventId()`), so a second call the same day (QStash's retry, or a call cut short by its
// time budget) answers the projects already run from their records and goes on with the rest.

export interface CompanyScan {
  /** Projects looked at. */
  projects: number;
  /** Steps recorded (or answered from an earlier call the same day). */
  runs: number;
  /** False when the time ran out before the company's projects were all looked at. */
  done: boolean;
}

/** The company's projects in progress the scan looks at today, as the agent reads them. */
export function scanProjects(entityId: number): Promise<string[]> {
  const principal = agentPrincipal('agent:orchestrator', entityId);
  return executeQuery(
    principal,
    { entityIds: [entityId] },
    async ({ tx }) => {
      const p = schema.projects;
      const rows = await tx
        .select({ id: p.id })
        .from(p)
        .where(and(eq(p.entityId, entityId), eq(p.state, 'active')))
        .orderBy(asc(p.updatedAt), asc(p.id))
        .limit(AGENT_DEFAULTS.orchestrator.projectsPerScan);
      return rows.map((r) => r.id);
    },
    { name: 'agents.orchestrator.scan_projects' },
  );
}

/** Whether the agent may work in the company at all: one of its action types switched on. */
async function switchedOn(entityId: number): Promise<boolean> {
  const principal = agentPrincipal('agent:orchestrator', entityId);
  return executeQuery(
    principal,
    { entityIds: [entityId] },
    async ({ tx }) => {
      for (const type of Object.values(ORCHESTRATOR_ACTION_TYPES)) {
        if ((await loadAgentConfig(tx, 'agent:orchestrator', type, entityId)).enabled) return true;
      }
      return false;
    },
    { name: 'agents.orchestrator.settings' },
  );
}

/**
 * Runs the Orchestrator on the company's projects in progress, until `outOfTime()` says to stop.
 * A company where every one of its action types is switched off is not read at all.
 */
export async function scanCompany(
  entityId: number,
  deps: AgentStepDeps & { outOfTime: () => boolean },
): Promise<CompanyScan> {
  if (!(await switchedOn(entityId))) return { projects: 0, runs: 0, done: true };
  let projects = 0;
  let runs = 0;
  for (const projectId of await scanProjects(entityId)) {
    if (deps.outOfTime()) return { projects, runs, done: false };
    const result = await runOrchestrator({ entityId, projectId }, deps);
    projects += 1;
    runs += Object.keys(result.runs).length;
  }
  return { projects, runs, done: true };
}
