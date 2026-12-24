import {
  DOCUMENT_STEP_KEYS,
  DocumentRequirementKeySchema,
  DomainError,
  ORCHESTRATOR_ACTION_TYPES,
  type DocumentRequirementKey,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  confirmedVisits,
  lastAlertAt,
  projectSteps,
  within,
} from '../../commands/projects/sla-alerts';
import { currentStep, stepClock, type ClockStep, type ClockVisit } from '../../projects/sla';
import { addDays, istDay } from '../../projects/schedule';
import { suggestScheduleSlots } from '../../queries/projects/schedule-board';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type { OfferedTime, OrchestratorVisitFacts } from './facts';

// Which proposals one project gets (AG2, the run file's point 6), found from the records before
// any model call, as the Orchestrator reads them under its own grants and policies:
// - a visit, when the project's current step waits for one (J5's queue: a project in progress,
//   its first open step, no visit proposed or booked) and no suggestion of the agent for that
//   step still waits for a person; the slot finder's free times are offered to the model;
// - its documents, when the current or the next step lacks mandatory documents
//   (`app.project_missing_documents()`), the request can go out now (`app.documents_request_check()`
//   answers `queued`), and no request for that step was made in the last `documentChaseDays`;
// - its alert, when the step has run past its days (`stepClock()`) and was not alerted within
//   `slaRepeatDays`.
// For each, nothing of the agent's for the same step may still be open, or rejected or dismissed
// within `rejectedHoldDays`, so a person's no holds for those days.

export interface CandidateStep extends ClockStep {
  key: string;
  title: string | null;
}

export interface CandidateProject {
  projectId: string;
  entityId: number;
  state: string;
  flow: string;
  ownerId: string | null;
  createdAt: Date;
  stateChangedAt: Date;
  steps: readonly CandidateStep[];
}

/**
 * One suggestion of the agent's about the project that still waits for a person, or that a person
 * rejected (Needs approval) or dismissed (Suggest) within
 * `AGENT_DEFAULTS.orchestrator.rejectedHoldDays`.
 */
export interface OpenSuggestion {
  actionType: string;
  milestoneId: string | null;
  stepKey: string | null;
}

/** The mandatory documents not filed of a step of the project's flow. */
export interface MissingDocuments {
  milestoneId: string;
  stepKey: string;
  keys: readonly DocumentRequirementKey[];
}

export interface CandidateFacts {
  project: CandidateProject;
  confirmedVisits: readonly ClockVisit[];
  /** The steps with a visit proposed or booked (any not cancelled). */
  stepsWithVisit: ReadonlySet<string>;
  open: readonly OpenSuggestion[];
  /** When the current step was last alerted. */
  lastAlertAt: Date | undefined;
  /** The current step's, then the next open step's, where something is missing. */
  missing: readonly MissingDocuments[];
  /** `app.documents_request_check()`: whether a request can go out now (`queued`). */
  requestOutcome: string | null;
  /** The latest request of each step key. */
  lastRequestAt: ReadonlyMap<string, Date>;
}

export interface Candidates {
  visit?: { milestoneId: string; stepKey: string; stepTitle: string | null; daysWaited: number };
  documents?: { milestoneId: string; stepKey: string; missing: readonly DocumentRequirementKey[] };
  sla?: { milestoneId: string; stepKey: string; daysLate: number; daysWaited: number };
}

const openFor = (facts: CandidateFacts, actionType: string, milestoneId: string) =>
  facts.open.some((o) => o.actionType === actionType && o.milestoneId === milestoneId);

/** The proposals the project's records call for at `now`. Pure. */
export function findCandidates(facts: CandidateFacts, now: Date): Candidates {
  const { project } = facts;
  const found: Candidates = {};
  if (project.state !== 'active') return found;
  const step = currentStep(project.steps);
  if (step === undefined) return found;
  const d = AGENT_DEFAULTS.orchestrator;
  const clock = stepClock(project, project.steps, facts.confirmedVisits, now, d.stepSlaDays);
  const daysWaited = clock?.daysWaited ?? 0;

  if (
    !facts.stepsWithVisit.has(step.id) &&
    !openFor(facts, ORCHESTRATOR_ACTION_TYPES.visit, step.id)
  ) {
    found.visit = { milestoneId: step.id, stepKey: step.key, stepTitle: step.title, daysWaited };
  }

  if (facts.requestOutcome === 'queued') {
    const ask = facts.missing.find(
      (m) =>
        m.keys.length > 0 &&
        !within(facts.lastRequestAt.get(m.stepKey), now, d.documentChaseDays) &&
        !facts.open.some(
          (o) => o.actionType === ORCHESTRATOR_ACTION_TYPES.documents && o.stepKey === m.stepKey,
        ),
    );
    if (ask !== undefined) {
      found.documents = { milestoneId: ask.milestoneId, stepKey: ask.stepKey, missing: ask.keys };
    }
  }

  if (
    clock?.late === true &&
    !within(facts.lastAlertAt, now, d.slaRepeatDays) &&
    !openFor(facts, ORCHESTRATOR_ACTION_TYPES.sla, step.id)
  ) {
    found.sla = {
      milestoneId: step.id,
      stepKey: step.key,
      daysLate: clock.daysLate,
      daysWaited: clock.daysWaited,
    };
  }
  return found;
}

type ReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const OpenRow = z.object({
  action_type: z.string(),
  milestone_id: z.string().nullable(),
  step_key: z.string().nullable(),
});

/** The project's records the finder reads, as the agent; undefined when it cannot see it. */
export async function readCandidateFacts(
  ctx: ReadContext,
  entityId: number,
  projectId: string,
): Promise<CandidateFacts | undefined> {
  const p = schema.projects;
  const [row] = await ctx.tx
    .select({
      id: p.id,
      state: p.state,
      flow: p.flow,
      ownerId: p.ownerId,
      createdAt: p.createdAt,
      stateChangedAt: p.stateChangedAt,
    })
    .from(p)
    .where(and(eq(p.id, projectId), eq(p.entityId, entityId)))
    .limit(1);
  if (row === undefined) return undefined;
  const steps = await projectSteps(ctx.tx, row.id);
  const project: CandidateProject = {
    projectId: row.id,
    entityId,
    state: row.state,
    flow: row.flow,
    ownerId: row.ownerId,
    createdAt: row.createdAt,
    stateChangedAt: row.stateChangedAt,
    steps,
  };
  const step = currentStep(steps);
  const s = schema.scheduleSlots;
  const [visits, live, openRows, alerted] = await Promise.all([
    confirmedVisits(ctx.tx, row.id),
    ctx.tx
      .select({ milestoneId: s.milestoneId })
      .from(s)
      .where(and(eq(s.projectId, row.id), ne(s.state, 'cancelled'))),
    ctx.tx.execute(
      sql`select action_type, milestone_id, step_key
            from app.orchestrator_open_steps(${entityId}::smallint, ${`{${row.id}}`}::uuid[],
                                             ${AGENT_DEFAULTS.orchestrator.rejectedHoldDays}::integer)`,
    ) as unknown as Promise<unknown[]>,
    step === undefined ? Promise.resolve(undefined) : lastAlertAt(ctx.tx, step.id),
  ]);

  // The current step and the next open one, where the flow asks for documents.
  const flowSteps: readonly string[] =
    (DOCUMENT_STEP_KEYS as Record<string, readonly string[] | undefined>)[row.flow] ?? [];
  const asked = steps
    .filter((m) => m.state === 'open')
    .slice(0, 2)
    .filter((m) => flowSteps.includes(m.key));
  const missing: MissingDocuments[] = [];
  for (const m of asked) {
    const keys = (await ctx.tx.execute(
      sql`select k from app.project_missing_documents(${row.id}::uuid, ${m.key}) k`,
    )) as unknown as { k: string }[];
    missing.push({
      milestoneId: m.id,
      stepKey: m.key,
      keys: z.array(DocumentRequirementKeySchema).parse(keys.map((k) => k.k)),
    });
  }
  let requestOutcome: string | null = null;
  const lastRequestAt = new Map<string, Date>();
  if (missing.some((m) => m.keys.length > 0)) {
    const [check] = (await ctx.tx.execute(
      sql`select app.documents_request_check(${row.id}::uuid) as outcome`,
    )) as unknown as { outcome: string | null }[];
    requestOutcome = check?.outcome ?? null;
    const r = schema.documentRequests;
    const requests = await ctx.tx
      .select({ stepKey: r.stepKey, at: sql<Date>`max(${r.requestedAt})` })
      .from(r)
      .where(eq(r.projectId, row.id))
      .groupBy(r.stepKey);
    for (const q of requests) lastRequestAt.set(q.stepKey, new Date(q.at));
  }

  return {
    project,
    confirmedVisits: visits,
    stepsWithVisit: new Set(live.flatMap((l) => l.milestoneId ?? [])),
    open: openRows.map((o) => {
      const parsed = OpenRow.parse(o);
      return {
        actionType: parsed.action_type,
        milestoneId: parsed.milestone_id,
        stepKey: parsed.step_key,
      };
    }),
    lastAlertAt: alerted,
    missing,
    requestOutcome,
    lastRequestAt,
  };
}

/**
 * The free times the visit proposal offers the model: J5's slot finder for the company's Field
 * Engineers, from tomorrow in India over `visitDaysAhead` days, each `visitMinutes` long (J9's),
 * read as the agent (`projects.schedule.write`), the first `slotsOffered` labelled `S1`…. None
 * when the finder finds no free time or the project has no site it reads.
 */
export async function offeredTimes(
  ctx: ReadContext,
  entityId: number,
  projectId: string,
  now: Date,
): Promise<OfferedTime[]> {
  const d = AGENT_DEFAULTS.orchestrator;
  let found;
  try {
    found = await suggestScheduleSlots(
      ctx,
      {
        entityId,
        projectId,
        firstDay: addDays(istDay(now), 1),
        days: d.visitDaysAhead,
        durationMin: WORKSHOP_DEFAULTS.projects.visitMinutes,
      },
      now,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === 'not_found') return [];
    throw error;
  }
  return found.suggestions.slice(0, d.slotsOffered).map((s, i) => ({
    label: `S${String(i + 1)}`,
    engineerId: s.engineerId,
    crewId: null,
    crewName: null,
    startsAt: new Date(s.startsAt),
    endsAt: new Date(s.endsAt),
    travelMin: s.travelMin,
  }));
}

/** The visit's facts for the prompt, from the candidate and the offered times. */
export function visitFacts(
  project: CandidateProject,
  visit: NonNullable<Candidates['visit']>,
  offers: readonly OfferedTime[],
): OrchestratorVisitFacts {
  return {
    entityId: project.entityId,
    projectId: project.projectId,
    milestoneId: visit.milestoneId,
    ownerId: project.ownerId,
    stepKey: visit.stepKey,
    stepTitle: visit.stepTitle,
    daysWaited: visit.daysWaited,
    offers,
  };
}
