import {
  DomainError,
  newId,
  SUBSIDY_GATE_KEYS,
  type SubsidyGateKey,
  type SubsidyStage,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { transition, type Actor } from '../../state-machines/define-machine';
import {
  projectSuryaGharMachine,
  type ProjectSuryaGharRecord,
} from '../../state-machines/machines/project-surya-ghar';
import type { SubsidyApplicationRow } from '../../queries/projects/subsidy';
import { requireEntity } from '../crm/opportunity-shared';
import { istDay } from '../../projects/schedule';
import type { ProjectRow } from './project-shared';

/*
 * J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1): what the subsidy
 * commands share, and the hook J1's project making calls to open a PM Surya Ghar project's flow.
 */

/** The keys the opening of a flow records in its audit row, on the project's own commands too. */
export const SUBSIDY_OPEN_AUDIT_FIELDS = ['subsidyStage', 'subsidyGates'] as const;

/** The record of a flow before it exists, for the machine's `create`. */
const NEW_FLOW: ProjectSuryaGharRecord = {
  state: null,
  loadEnhancementRequired: false,
  documentsComplete: true,
  gateApproved: false,
  sanctionedLoadKw: null,
  dcrSerialsValidated: false,
  subsidyCredited: false,
};

/**
 * Opens a PM Surya Ghar project's flow (the machine's `create` and its effect `open_gates`): the
 * application at the survey and its three gates, through `app.open_subsidy_flow()`, which the
 * platform's drafting (`projects.draft`) and a Project Manager (`projects.write` for the company)
 * may call. Records the opening; the calling command emits `projects.subsidy.opened`. Undefined
 * when the flow was open already. J1's drafting and making of a project call it for every PM
 * Surya Ghar project.
 */
export async function openSubsidyFlow(
  ctx: CommandContext,
  p: { entityId: number; projectId: string; actor: Actor },
): Promise<string | undefined> {
  transition(projectSuryaGharMachine, NEW_FLOW, 'create', {
    actor: p.actor,
    now: ctx.now,
    params: {},
  });
  const id = newId();
  const [row] = (await ctx.tx.execute(
    sql`select app.open_subsidy_flow(${p.projectId}::uuid, ${id}::uuid) as opened`,
  )) as unknown as { opened: boolean }[];
  if (row?.opened !== true) return undefined;
  ctx.audit({
    aggregateType: 'subsidy_application',
    aggregateId: id,
    entityId: p.entityId,
    before: null,
    after: { subsidyStage: 'survey', subsidyGates: [...SUBSIDY_GATE_KEYS] },
  });
  return id;
}

/** A PM Surya Ghar project and its open flow, the application locked for this transaction. */
export interface LockedFlow {
  project: ProjectRow;
  application: SubsidyApplicationRow;
}

/** Refuses a standard project: its steps are J1's checklist, with no subsidy flow. */
export function requireSuryaGhar(project: ProjectRow): void {
  if (project.flow !== 'surya_ghar') {
    throw new DomainError('conflict', 'a standard project has no subsidy flow', {
      reason: 'subsidy_flow_standard',
    });
  }
}

/**
 * The project as the caller reads it (not found otherwise) and its application locked as the
 * caller may write it: a project of another company, a standard one, or one whose flow is not
 * open yet is refused with its reason.
 */
export async function lockFlow(
  ctx: CommandContext,
  entityId: number,
  projectId: string,
): Promise<LockedFlow> {
  requireEntity(ctx, entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select()
    .from(p)
    .where(and(eq(p.id, projectId), eq(p.entityId, entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  requireSuryaGhar(project);
  const a = schema.subsidyApplications;
  const [application] = await ctx.tx
    .select()
    .from(a)
    .where(and(eq(a.projectId, projectId), eq(a.entityId, entityId)))
    .limit(1)
    .for('update');
  if (!application) {
    throw new DomainError('not_found', 'the subsidy flow is not open', {
      reason: 'subsidy_flow_missing',
    });
  }
  return { project, application };
}

/** The flow has ended (completed or cancelled): nothing of it changes any more. */
export function requireRunning(application: SubsidyApplicationRow): void {
  if (application.state === 'completed' || application.state === 'cancelled') {
    throw new DomainError('conflict', 'the subsidy flow has ended', {
      reason: 'subsidy_flow_closed',
    });
  }
}

/** The flow's stage as the machine reads it. */
export function stageOf(application: SubsidyApplicationRow): SubsidyStage {
  return application.state as SubsidyStage;
}

/** Two loads are the same to the paisa of a kW (`numeric(8, 2)`). */
export function sameLoad(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Number(a).toFixed(2) === Number(b).toFixed(2);
}

/** The constraint and guard names the subsidy triggers raise, as catalogue reasons. */
export const SUBSIDY_CONSTRAINT_REASONS = {
  sanctioned_load_locked: 'sanctioned_load_locked',
  sanctioned_load_missing: 'sanctioned_load_missing',
  subsidy_flow_closed: 'subsidy_flow_closed',
  subsidy_flow_standard: 'subsidy_flow_standard',
  subsidy_load_decided: 'subsidy_load_decided',
  subsidy_gate_open: 'subsidy_gate_open',
  subsidy_gate_not_at_stage: 'subsidy_gate_not_at_stage',
  subsidy_gate_own_submission: 'subsidy_gate_own_submission',
  subsidy_documents_missing: 'documents_missing',
  sanctioned_load_under_review: 'sanctioned_load_under_review',
  subsidy_date_in_future: 'subsidy_date_in_future',
  subsidy_modules_missing: 'subsidy_modules_missing',
  subsidy_modules_not_dcr: 'subsidy_modules_not_dcr',
} as const;

/** The day PM Surya Ghar began: nothing of its flow was handed in, answered or paid before it. */
export const SURYA_GHAR_BEGAN = '2024-02-13';

/**
 * Refuses a day after today in India (`subsidy_date_in_future`), or before the scheme began
 * (`subsidy_date_too_early`, a year mistyped), named by the field it was typed in, as
 * `crm.consent.record` refuses a consent given in the future.
 */
export function requirePastDay(
  ctx: CommandContext,
  days: Readonly<Record<string, string | null | undefined>>,
): void {
  const today = istDay(ctx.now);
  for (const [field, day] of Object.entries(days)) {
    if (day !== null && day !== undefined && day > today) {
      throw new DomainError('validation_failed', 'a subsidy date is after today', {
        reason: 'subsidy_date_in_future',
        issues: [{ path: field, message: 'after today' }],
      });
    }
    if (day !== null && day !== undefined && day < SURYA_GHAR_BEGAN) {
      throw new DomainError('validation_failed', 'a subsidy date is before the scheme began', {
        reason: 'subsidy_date_too_early',
        issues: [{ path: field, message: 'before the scheme began' }],
      });
    }
  }
}

/** The day on the application that a gate's approval is dated by. */
export const ANSWER_DAY = {
  portal_registration: 'registeredOn',
  feasibility: 'feasibilityApprovedOn',
  net_metering: 'netMeterInstalledOn',
} as const satisfies Record<SubsidyGateKey, string>;

/**
 * Refuses the day of an answer that comes before the day its papers were handed in
 * (`subsidy_answer_before_sent`), named by the field it was typed in.
 */
export function requireAnswerAfter(
  field: string,
  answeredOn: string | null | undefined,
  handedInOn: string | null,
): void {
  if (answeredOn == null || handedInOn === null || answeredOn >= handedInOn) return;
  throw new DomainError('validation_failed', 'an answer before the papers were handed in', {
    reason: 'subsidy_answer_before_sent',
    issues: [{ path: field, message: 'before the day handed in' }],
  });
}

/** `requireAnswerAfter()` of each day of the details that is an answer's, against its own gate. */
export async function requireAfterHandIn(
  ctx: CommandContext,
  applicationId: string,
  days: Readonly<Record<string, string | null | undefined>>,
): Promise<void> {
  if (!Object.values(ANSWER_DAY).some((field) => days[field] != null)) return;
  const g = schema.subsidyGates;
  const gates = await ctx.tx
    .select({ gate: g.gate, handedInOn: g.handedInOn })
    .from(g)
    .where(eq(g.applicationId, applicationId));
  for (const { gate, handedInOn } of gates) {
    const field = ANSWER_DAY[gate as SubsidyGateKey];
    requireAnswerAfter(field, days[field], handedInOn);
  }
}
