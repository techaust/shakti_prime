// G6 Admin › Agents › Runs and a run's trace (docs/runs/phase6/g6-phase6-exit.md point 10): the
// addresses and how a run reads. Pure functions, so the pages and their tests share them.

import type { AgentRunRowDto, AgentRunSubjectDto, PermissionGrant } from '@shakti/contracts';
import type { Route } from 'next';
import { customerHref } from './customers';
import { projectHref } from './projects';

/**
 * What opening the runs and traces needs beside Admin › Agents' own control: the audit trail at a
 * company (the traces' policy) and the Executive's agent control, so a General Manager, who reads
 * the audit trail and stops agents but sets no autonomy, has no link and no page.
 */
export const AGENT_TRACES_REQUIRE: readonly PermissionGrant[] = [
  { key: 'audit.read', scope: 'entity' },
  { key: 'agents.autonomy.write', scope: 'entity' },
];

/** How a run's ending looks: it did its work, a check or a limit held it back, or it failed. */
export const RUN_TONE = {
  acted: 'success',
  proposed: 'info',
  shadowed: 'neutral',
  nothing_to_do: 'neutral',
  filtered: 'warning',
  switched_off: 'warning',
  cap_reached: 'warning',
  unavailable: 'danger',
  failed: 'danger',
} as const satisfies Record<AgentRunRowDto['outcome'], string>;

/** What a run was about, by the name people know it by. */
export function subjectName(subject: AgentRunSubjectDto): string {
  return subject.projectNo === null ? subject.name : `${subject.name}, ${subject.projectNo}`;
}

/** The page of what a run was about: the project's own, else the customer's, which holds their leads. */
export function subjectHref(entityId: number, subject: AgentRunSubjectDto): Route {
  return subject.type === 'project'
    ? projectHref(entityId, subject.id)
    : customerHref(subject.accountId, entityId);
}

/** A run's own page. */
export function traceHref(entityId: number, runId: string): Route {
  return `/admin/agents/runs/${runId}?company=${String(entityId)}` as Route;
}
