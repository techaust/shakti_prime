import { ORCHESTRATOR_ACTION_TYPES, type OrchestratorScanCursor } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { executeQuery } from '../../command/execute';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { loadAgentConfig } from '../config';
import { agentPrincipal, type AgentStepDeps } from '../runtime';
import { runOrchestrator } from './run';

// The Orchestrator's daily scan of one company (AG2, the run file's point 5): before the working
// day, the company's projects in progress, the longest unchanged first, at most
// `AGENT_DEFAULTS.orchestrator.projectsPerScan` a day, each run as the agent through
// `runOrchestrator()`. Every step is keyed by the day in India, the project and the action type
// (`scanEventId()`), so a project run twice the same day records nothing twice. A call out of time
// answers where it stopped (`next`), which the worker hands on to the next call.

export interface CompanyScan {
  /** Projects looked at in this call. */
  projects: number;
  /** Steps recorded (or answered from an earlier call the same day). */
  runs: number;
  /** Projects of the company the day has run, this call's included. */
  scanned: number;
  /** False when the time ran out before the company's projects were all looked at. */
  done: boolean;
  /** Where the next call starts when not done: after this project, or the first when null. */
  next: OrchestratorScanCursor | null;
}

/** Where a call starts in a company: after a project, with how many the day has run there. */
export interface ScanStart {
  after: OrchestratorScanCursor | null;
  scanned: number;
}

/**
 * The company's projects in progress after `after`, the longest unchanged first, at most `limit`,
 * as the agent reads them (keyset on `(updated_at, id)`, `projects_entity_state_updated_idx`).
 */
export function scanProjects(
  entityId: number,
  after: OrchestratorScanCursor | null,
  limit: number,
): Promise<OrchestratorScanCursor[]> {
  const principal = agentPrincipal('agent:orchestrator', entityId);
  return executeQuery(
    principal,
    { entityIds: [entityId] },
    async ({ tx }) => {
      if (limit <= 0) return [];
      const p = schema.projects;
      const rows = await tx
        .select({ id: p.id, updatedAt: sql<string>`${p.updatedAt}::text` })
        .from(p)
        .where(
          and(
            eq(p.entityId, entityId),
            eq(p.state, 'active'),
            after === null
              ? undefined
              : sql`(${p.updatedAt}, ${p.id}) > (${after.updatedAt}::text::timestamptz, ${after.id}::uuid)`,
          ),
        )
        .orderBy(asc(p.updatedAt), asc(p.id))
        .limit(limit);
      return rows.map((r) => ({ id: r.id, updatedAt: r.updatedAt }));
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
 * Runs the Orchestrator on the company's projects in progress from `start`, until `outOfTime()`
 * says to stop or the day's `projectsPerScan` is reached. A company where every one of its action
 * types is switched off is not read at all.
 */
export async function scanCompany(
  entityId: number,
  deps: AgentStepDeps & { outOfTime: () => boolean; day: string },
  start: ScanStart = { after: null, scanned: 0 },
): Promise<CompanyScan> {
  if (!(await switchedOn(entityId))) {
    return { projects: 0, runs: 0, scanned: start.scanned, done: true, next: null };
  }
  const left = AGENT_DEFAULTS.orchestrator.projectsPerScan - start.scanned;
  let projects = 0;
  let runs = 0;
  let last = start.after;
  for (const project of await scanProjects(entityId, start.after, left)) {
    if (deps.outOfTime()) {
      return { projects, runs, scanned: start.scanned + projects, done: false, next: last };
    }
    const result = await runOrchestrator({ entityId, projectId: project.id, day: deps.day }, deps);
    projects += 1;
    runs += Object.keys(result.runs).length;
    last = project;
  }
  return { projects, runs, scanned: start.scanned + projects, done: true, next: null };
}
