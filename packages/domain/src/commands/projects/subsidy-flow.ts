import {
  CancelSubsidyInput,
  CreditSubsidyInput,
  DomainError,
  SubsidyFlowDto,
  SubsidyProjectInput,
  UpdateSubsidyApplicationInput,
  type SubsidyStage,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readGates, readSubsidyFlow, stageMissingDocuments } from '../../queries/projects/subsidy';
import { dcrRule } from '../../sizing/rules';
import { transition } from '../../state-machines/define-machine';
import {
  projectSuryaGharMachine,
  type ProjectSuryaGharEvent,
  type ProjectSuryaGharRecord,
} from '../../state-machines/machines/project-surya-ghar';
import { lockProject, personActor, writeProject } from './project-shared';
import {
  lockFlow,
  openSubsidyFlow,
  requireRunning,
  requireSuryaGhar,
  sameLoad,
  stageOf,
  SUBSIDY_CONSTRAINT_REASONS,
  SUBSIDY_OPEN_AUDIT_FIELDS,
  type LockedFlow,
} from './subsidy-shared';

/*
 * J4 PM Surya Ghar (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): the project's stages
 * through the `project_surya_ghar` machine, one command per event, and the application's facts as
 * typed from the portal and the bill (question 3 (a)). Every command locks the application as the
 * caller may write it, fires the machine as the caller, writes the stage, records the change and
 * emits `projects.subsidy.stage_moved`; `app.subsidy_applications_guard()` holds the same lines
 * for any other path. People only: no agent moves a subsidy flow in Phase 4.
 */

/** The DCR facts of the order's solar modules (until J8 checks each serial, question 5 (a)). */
async function modulesAreDcr(
  ctx: CommandContext,
  flow: LockedFlow,
): Promise<{ ok: true } | { ok: false; reason: 'no_modules' | 'dcr_modules_required' }> {
  const rows = (await ctx.tx.execute(
    sql`select is_dcr, qty from app.subsidy_module_lines(${flow.project.id}::uuid)`,
  )) as unknown as { is_dcr: boolean; qty: string }[];
  const result = dcrRule({
    scheme: 'pm_surya_ghar',
    modules: rows.map((r) => ({ isDcr: r.is_dcr, quantity: Number(r.qty) })),
  });
  if (result.inBounds) return { ok: true };
  return { ok: false, reason: result.reasons.includes('no_modules') ? 'no_modules' : 'dcr_modules_required' };
}

/** The flow as the machine reads it for `event`, with only the facts that event's guard asks. */
async function stageRecord(
  ctx: CommandContext,
  flow: LockedFlow,
  event: ProjectSuryaGharEvent,
  creditedOn: string | null,
): Promise<{ record: ProjectSuryaGharRecord; missing: string[]; dcr: Awaited<ReturnType<typeof modulesAreDcr>> }> {
  const app = flow.application;
  const stage = stageOf(app);
  const missing =
    event === 'cancel' || event === 'subsidy.credited' || event === 'material.delivered'
      ? []
      : await stageMissingDocuments(ctx.tx, flow.project.id, stage);
  const gates = await readGates(ctx.tx, app.id);
  const dcr = event === 'material.delivered' ? await modulesAreDcr(ctx, flow) : { ok: true as const };
  return {
    record: {
      state: stage,
      loadEnhancementRequired: app.loadEnhancementRequired,
      documentsComplete: missing.length === 0,
      gateApproved: gates.some((g) => g.gate === stage && g.state === 'approved'),
      sanctionedLoadKw: app.sanctionedLoadKw,
      dcrSerialsValidated: dcr.ok,
      subsidyCredited: (creditedOn ?? app.subsidyCreditedOn) !== null,
    },
    missing,
    dcr,
  };
}

/** What a stage move records besides the stage. */
const STAGE_AUDIT_FIELDS = [
  'subsidyStage',
  'sanctionedLoadLocked',
  'subsidyCreditedOn',
  'cancelReason',
  'projectState',
] as const;

interface MoveOptions {
  reason?: string;
  creditedOn?: string;
}

/**
 * Fires `event` on the project's flow and writes the new stage: the lock of the sanctioned load
 * at feasibility (set by the guard), the credit's date, a cancellation's reason; a flow that ends
 * ends its project too (`completed` or `cancelled`). Answers the flow.
 */
async function moveStage(
  ctx: CommandContext,
  input: { entityId: number; projectId: string },
  event: ProjectSuryaGharEvent,
  options: MoveOptions = {},
): Promise<SubsidyFlowDto> {
  const flow = await lockFlow(ctx, input.entityId, input.projectId);
  const { record, missing, dcr } = await stageRecord(ctx, flow, event, options.creditedOn ?? null);
  let moved;
  try {
    moved = transition(projectSuryaGharMachine, record, event, {
      actor: personActor(ctx),
      now: ctx.now,
      params: { reason: options.reason ?? null },
    });
  } catch (error) {
    if (error instanceof DomainError && error.details?.reason === 'documents_missing') {
      throw new DomainError(error.code, error.message, { ...error.details, missing });
    }
    if (error instanceof DomainError && error.details?.reason === 'dcr_serials_unvalidated' && !dcr.ok) {
      // Until J8 checks each serial, the order's panels are what is refused (question 5 (a)).
      throw new DomainError('conflict', error.message, {
        reason: dcr.reason === 'no_modules' ? 'subsidy_modules_missing' : 'subsidy_modules_not_dcr',
      });
    }
    throw error;
  }
  const app = flow.application;
  const to = moved.to as SubsidyStage;
  const ends = to === 'completed' || to === 'cancelled';
  const a = schema.subsidyApplications;
  const [written] = await ctx.tx
    .update(a)
    .set({
      state: to,
      stateChangedAt: ctx.now,
      updatedBy: ctx.principal.id,
      ...(to === 'cancelled' ? { cancelReason: options.reason ?? null } : {}),
      ...(event === 'subsidy.credited' ? { subsidyCreditedOn: options.creditedOn ?? null } : {}),
    })
    .where(eq(a.id, app.id))
    .returning({ lockedAt: a.sanctionedLoadLockedAt });
  if (!written) {
    throw new DomainError('not_found', 'the subsidy flow is not open', {
      reason: 'subsidy_flow_missing',
    });
  }
  const projectState = ends ? to : undefined;
  if (projectState !== undefined) {
    const project = await lockProject(ctx, flow.project.entityId, flow.project.id);
    await writeProject(ctx, project, {
      state: projectState,
      stateChangedAt: ctx.now,
      cancelReason: projectState === 'cancelled' ? (options.reason ?? null) : null,
    });
  }
  ctx.audit({
    aggregateType: 'subsidy_application',
    aggregateId: app.id,
    entityId: app.entityId,
    before: {
      subsidyStage: app.state,
      sanctionedLoadLocked: app.sanctionedLoadLockedAt !== null,
      subsidyCreditedOn: app.subsidyCreditedOn,
      cancelReason: app.cancelReason,
      ...(projectState !== undefined ? { projectState: flow.project.state } : {}),
    },
    after: {
      subsidyStage: to,
      sanctionedLoadLocked: written.lockedAt !== null,
      subsidyCreditedOn: event === 'subsidy.credited' ? (options.creditedOn ?? null) : app.subsidyCreditedOn,
      cancelReason: to === 'cancelled' ? (options.reason ?? null) : app.cancelReason,
      ...(projectState !== undefined ? { projectState } : {}),
    },
  });
  ctx.emit({
    type: 'projects.subsidy.stage_moved',
    entityId: app.entityId,
    aggregateType: 'project',
    aggregateId: flow.project.id,
    payload: { accountId: flow.project.accountId, fromStage: stageOf(app), stage: to },
  });
  return readSubsidyFlow(ctx.tx, app.entityId, flow.project.id);
}

/**
 * One command per stage event of the machine. `scope` is the narrowest the guard accepts; the
 * row security decides the rows (an engineer moves the stages of a project they are on).
 */
function stageCommand(
  name: string,
  event: ProjectSuryaGharEvent,
  permission: 'projects.write' | 'projects.gate.approve' | 'projects.qc.signoff',
  minScope: 'own' | 'entity',
) {
  return defineCommand({
    name,
    permission,
    minScope,
    peopleOnly: true,
    input: SubsidyProjectInput,
    output: SubsidyFlowDto,
    auditFields: [...STAGE_AUDIT_FIELDS],
    constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
    handler: (ctx, input) => moveStage(ctx, input, event),
  });
}

/** `load.enhance`: the survey found the load too low; the DISCOM increases it first. */
export const enhanceSubsidyLoad = stageCommand(
  'projects.subsidy.load.enhance',
  'load.enhance',
  'projects.write',
  'own',
);

/** `survey.complete`: the survey is done with its papers filed and no load increase needed. */
export const completeSubsidySurvey = stageCommand(
  'projects.subsidy.survey.complete',
  'survey.complete',
  'projects.write',
  'own',
);

/** `load.sanctioned`: the DISCOM sanctioned the increased load. */
export const sanctionSubsidyLoad = stageCommand(
  'projects.subsidy.load.sanction',
  'load.sanctioned',
  'projects.write',
  'own',
);

/**
 * `registration.approved`: the portal registration's gate is approved. Run by the gate's approval
 * (`projects.subsidy.gate.approve`, the effect `advance_project`) in the same change.
 */
export const approveSubsidyRegistration = stageCommand(
  'projects.subsidy.registration.approve',
  'registration.approved',
  'projects.gate.approve',
  'entity',
);

/**
 * `feasibility.approved`: the feasibility gate is approved and the sanctioned load recorded; the
 * load is locked from here on (`lock_sanctioned_load`, set by the application's guard).
 */
export const approveSubsidyFeasibility = stageCommand(
  'projects.subsidy.feasibility.approve',
  'feasibility.approved',
  'projects.gate.approve',
  'entity',
);

/** `agreement.signed`: the customer's agreement is filed. */
export const signSubsidyAgreement = stageCommand(
  'projects.subsidy.agreement.sign',
  'agreement.signed',
  'projects.write',
  'own',
);

/**
 * `material.delivered`: the material reached the site. Until J8 validates each serial, every
 * solar module on the order must be a DCR item (`dcrRule`, question 5 (a)).
 */
export const deliverSubsidyMaterial = stageCommand(
  'projects.subsidy.material.deliver',
  'material.delivered',
  'projects.write',
  'own',
);

/** `installation.complete`: installed, with the commissioning report filed. */
export const completeSubsidyInstallation = stageCommand(
  'projects.subsidy.installation.complete',
  'installation.complete',
  'projects.write',
  'own',
);

/**
 * `qc.signoff`: the QC is signed off with `projects.qc.signoff`. J6's signed-off inspection is read
 * here once J6 is built; until then the permission alone signs off (a follow-up for J6).
 */
export const signoffSubsidyQc = stageCommand(
  'projects.subsidy.qc.signoff',
  'qc.signoff',
  'projects.qc.signoff',
  'entity',
);

/** `net_meter.installed`: the net meter gate is approved. Run by the gate's approval. */
export const installSubsidyNetMeter = stageCommand(
  'projects.subsidy.net_meter.install',
  'net_meter.installed',
  'projects.gate.approve',
  'entity',
);

/**
 * `subsidy.credited`: the DBT subsidy reached the customer on the day given; the flow and its
 * project are completed. The handover kit and the CMC entry come with J11.
 */
export const creditSubsidy = defineCommand({
  name: 'projects.subsidy.credit',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CreditSubsidyInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  handler: (ctx, input) =>
    moveStage(ctx, input, 'subsidy.credited', { creditedOn: input.creditedOn }),
});

/** `cancel`: the flow and its project end, with the reason (a Project Manager's call). */
export const cancelSubsidy = defineCommand({
  name: 'projects.subsidy.cancel',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CancelSubsidyInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  handler: (ctx, input) => moveStage(ctx, input, 'cancel', { reason: input.reason }),
});

/**
 * `projects.subsidy.open`: a Project Manager opens the flow of a PM Surya Ghar project that has
 * none (one drafted before J4); a project drafted or made from now on has its flow from the start.
 */
export const openSubsidy = defineCommand({
  name: 'projects.subsidy.open',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...SUBSIDY_OPEN_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const project = await lockProject(ctx, input.entityId, input.projectId);
    requireSuryaGhar(project);
    const opened = await openSubsidyFlow(ctx, {
      entityId: project.entityId,
      projectId: project.id,
      accountId: project.accountId,
      actor: personActor(ctx),
    });
    if (opened === undefined) {
      throw new DomainError('conflict', 'the subsidy flow is open', { reason: 'subsidy_flow_open' });
    }
    return readSubsidyFlow(ctx.tx, project.entityId, project.id);
  },
});

const APPLICATION_AUDIT_FIELDS = [
  'portalApplicationNo',
  'consumerNo',
  'discom',
  'sanctionedLoadKw',
  'loadEnhancementRequired',
  'registeredOn',
  'feasibilityApprovedOn',
  'netMeterInstalledOn',
  'inspectedOn',
] as const;

/**
 * `projects.subsidy.application.update`: the portal's application number, the consumer number,
 * the DISCOM, the sanctioned load, whether the load must be increased (at the survey only) and the
 * dates the portal shows, as typed by hand. The sanctioned load never changes once feasibility is
 * approved (`sanctioned_load_locked`), here and in the application's guard.
 */
export const updateSubsidyApplication = defineCommand({
  name: 'projects.subsidy.application.update',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: UpdateSubsidyApplicationInput,
  output: SubsidyFlowDto,
  auditFields: [...APPLICATION_AUDIT_FIELDS],
  // The portal's application number and the consumer number are long numbers by design.
  unmaskedFields: ['portalApplicationNo', 'consumerNo'],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const { project, application: app } = await lockFlow(ctx, input.entityId, input.projectId);
    requireRunning(app);
    if (app.sanctionedLoadLockedAt !== null && !sameLoad(app.sanctionedLoadKw, input.sanctionedLoadKw)) {
      throw new DomainError('conflict', 'the sanctioned load is locked', {
        reason: 'sanctioned_load_locked',
      });
    }
    if (input.loadEnhancementRequired !== app.loadEnhancementRequired && app.state !== 'survey') {
      throw new DomainError('conflict', 'the load increase is decided at the survey', {
        reason: 'subsidy_load_decided',
      });
    }
    const values = {
      portalApplicationNo: input.portalApplicationNo,
      consumerNo: input.consumerNo,
      discom: input.discom,
      // Kept as stored once locked, so an equal value typed as `5` stays `5.00`.
      sanctionedLoadKw:
        app.sanctionedLoadLockedAt !== null || sameLoad(app.sanctionedLoadKw, input.sanctionedLoadKw)
          ? app.sanctionedLoadKw
          : input.sanctionedLoadKw,
      loadEnhancementRequired: input.loadEnhancementRequired,
      registeredOn: input.registeredOn,
      feasibilityApprovedOn: input.feasibilityApprovedOn,
      netMeterInstalledOn: input.netMeterInstalledOn,
      inspectedOn: input.inspectedOn,
    };
    const a = schema.subsidyApplications;
    const written = await ctx.tx
      .update(a)
      .set({ ...values, updatedBy: ctx.principal.id })
      .where(eq(a.id, app.id))
      .returning({ id: a.id });
    if (written.length !== 1) {
      throw new DomainError('not_found', 'the subsidy flow is not open', {
        reason: 'subsidy_flow_missing',
      });
    }
    const before = Object.fromEntries(
      APPLICATION_AUDIT_FIELDS.map((key) => [key, app[key]]),
    ) as Record<(typeof APPLICATION_AUDIT_FIELDS)[number], unknown>;
    ctx.audit({
      aggregateType: 'subsidy_application',
      aggregateId: app.id,
      entityId: app.entityId,
      before,
      after: values,
    });
    return readSubsidyFlow(ctx.tx, app.entityId, project.id);
  },
});
