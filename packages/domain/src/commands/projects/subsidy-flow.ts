import {
  CancelSubsidyInput,
  CreditSubsidyInput,
  DomainError,
  SubsidyFlowDto,
  SubsidyProjectInput,
  UpdateSubsidyApplicationInput,
  type DcrProblemsDto,
  type SubsidyStage,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { changedMeanwhile } from '../../command/changed-meanwhile';
import { defineCommand } from '../../command/define-command';
import { projectDcrProblems } from '../../queries/inventory/dispatch-gates';
import { readGates, readSubsidyFlow, stageMissingDocuments } from '../../queries/projects/subsidy';
import { dcrRule } from '../../sizing/rules';
import { transition } from '../../state-machines/define-machine';
import {
  projectSuryaGharMachine,
  type ProjectSuryaGharEvent,
  type ProjectSuryaGharRecord,
} from '../../state-machines/machines/project-surya-ghar';
import { requireEntity } from '../crm/opportunity-shared';
import { cancelVisitsToCome, ENDED_VISIT_AUDIT_FIELDS } from '../../projects/end-visits';
// J11 handover, warranty and the CMC register
import { recordHandover } from '../../projects/handover';
import { lockProject, personActor, projectChangedBy, writeProject } from './project-shared';
import {
  lockFlow,
  openSubsidyFlow,
  requireAfterHandIn,
  requirePastDay,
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

/** The DCR facts of the order's solar modules (question 5 (a)); J8 checks each serial after it. */
async function modulesAreDcr(
  ctx: CommandContext,
  flow: LockedFlow,
): Promise<{ ok: true } | { ok: false; because: 'no_modules' | 'dcr_modules_required' }> {
  const rows = (await ctx.tx.execute(
    sql`select is_dcr, qty from app.subsidy_module_lines(${flow.project.id}::uuid)`,
  )) as unknown as { is_dcr: boolean; qty: string }[];
  const result = dcrRule({
    scheme: 'pm_surya_ghar',
    modules: rows.map((r) => ({ isDcr: r.is_dcr, quantity: Number(r.qty) })),
  });
  if (result.inBounds) return { ok: true };
  return {
    ok: false,
    because: result.reasons.includes('no_modules') ? 'no_modules' : 'dcr_modules_required',
  };
}

/** The flow as the machine reads it for `event`, with only the facts that event's guard asks. */
async function stageRecord(
  ctx: CommandContext,
  flow: LockedFlow,
  event: ProjectSuryaGharEvent,
  creditedOn: string | null,
): Promise<{
  record: ProjectSuryaGharRecord;
  missing: string[];
  dcr: Awaited<ReturnType<typeof modulesAreDcr>>;
  serials: DcrProblemsDto | null;
}> {
  const app = flow.application;
  const stage = stageOf(app);
  const missing =
    event === 'cancel' || event === 'subsidy.credited' || event === 'material.delivered'
      ? []
      : await stageMissingDocuments(ctx.tx, flow.project.id, stage);
  const gates = await readGates(ctx.tx, app.id);
  const dcr =
    event === 'material.delivered' ? await modulesAreDcr(ctx, flow) : { ok: true as const };
  // J8: every solar module serial that went out on the order's departed and delivered dispatches
  // is DCR-valid, and at least one went out (app.project_dcr_problems()).
  const serials =
    event === 'material.delivered' && dcr.ok
      ? await projectDcrProblems(ctx, flow.project.id)
      : null;
  return {
    record: {
      state: stage,
      loadEnhancementRequired: app.loadEnhancementRequired,
      documentsComplete: missing.length === 0,
      gateApproved: gates.some((g) => g.gate === stage && g.state === 'approved'),
      sanctionedLoadKw: app.sanctionedLoadKw,
      dcrSerialsValidated: dcr.ok && (serials === null || serials.problems.length === 0),
      subsidyCredited: (creditedOn ?? app.subsidyCreditedOn) !== null,
    },
    missing,
    dcr,
    serials,
  };
}

/** What a stage move records besides the stage. */
const STAGE_AUDIT_FIELDS = [
  'subsidyStage',
  'sanctionedLoadLocked',
  'subsidyCreditedOn',
  'cancelReason',
  // The project's own row when the flow ends, as J1's moves record it.
  'projectState',
  'holdReason',
] as const;

interface MoveOptions {
  reason?: string;
  creditedOn?: string;
}

/** A stage move: the flow as it now reads, and the event the command emits for it. */
interface StageMoved {
  flow: SubsidyFlowDto;
  event: {
    entityId: number;
    aggregateType: 'project';
    aggregateId: string;
    payload: { accountId: string; fromStage: SubsidyStage; stage: SubsidyStage };
  };
  /** The project's own event when the flow ended it (J1's `projects.project.completed`/`cancelled`). */
  ended: {
    entityId: number;
    aggregateType: 'project';
    aggregateId: string;
    payload: { accountId: string };
  };
}

/**
 * Fires `event` on the project's flow and writes the new stage: the lock of the sanctioned load
 * at feasibility (set by the guard), the credit's date, a cancellation's reason; a flow that ends
 * ends its project too (`completed` or `cancelled`). Records the change; the command emits
 * `projects.subsidy.stage_moved` with what it answers.
 */
async function moveStage(
  ctx: CommandContext,
  input: { entityId: number; projectId: string },
  event: ProjectSuryaGharEvent,
  options: MoveOptions = {},
): Promise<StageMoved> {
  const flow = await lockFlow(ctx, input.entityId, input.projectId);
  const { record, missing, dcr, serials } = await stageRecord(
    ctx,
    flow,
    event,
    options.creditedOn ?? null,
  );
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
    if (
      error instanceof DomainError &&
      error.details?.reason === 'dcr_serials_unvalidated' &&
      !dcr.ok
    ) {
      // The order's panels are refused first (question 5 (a)).
      throw new DomainError('conflict', error.message, {
        reason:
          dcr.because === 'no_modules' ? 'subsidy_modules_missing' : 'subsidy_modules_not_dcr',
      });
    }
    if (
      error instanceof DomainError &&
      error.details?.reason === 'dcr_serials_unvalidated' &&
      serials !== null
    ) {
      // J8: no panel gone out yet is said as such, not as a serial left unchecked.
      if (
        serials.problems.length > 0 &&
        serials.problems.every((p) => p.reason === 'dcr_serials_none')
      ) {
        throw new DomainError('conflict', error.message, { reason: 'dcr_serials_none' });
      }
      // Then each serial that went out, named by its reason, item and serial number.
      throw new DomainError('conflict', error.message, {
        reason: 'dcr_serials_unvalidated',
        problems: serials.problems.map((p) => ({
          reason: p.reason,
          itemId: p.itemId,
          serialNo: p.serialNo,
        })),
      });
    }
    throw error;
  }
  const app = flow.application;
  const from = stageOf(app);
  const to = moved.to;
  const creditedOn =
    event === 'subsidy.credited' ? (options.creditedOn ?? null) : app.subsidyCreditedOn;
  const cancelReason = to === 'cancelled' ? (options.reason ?? null) : app.cancelReason;
  const a = schema.subsidyApplications;
  const [written] = await ctx.tx
    .update(a)
    .set({
      state: to,
      stateChangedAt: ctx.now,
      updatedBy: ctx.principal.id,
      cancelReason,
      subsidyCreditedOn: creditedOn,
    })
    .where(eq(a.id, app.id))
    .returning({ lockedAt: a.sanctionedLoadLockedAt });
  if (!written) {
    throw new DomainError('not_found', 'the subsidy flow is not open', {
      reason: 'subsidy_flow_missing',
    });
  }
  const ends = to === 'completed' || to === 'cancelled' ? to : undefined;
  if (ends !== undefined) {
    const project = await lockProject(ctx, flow.project.entityId, flow.project.id);
    const projectCancelReason = ends === 'cancelled' ? cancelReason : null;
    await writeProject(ctx, project, {
      state: ends,
      stateChangedAt: ctx.now,
      holdReason: null,
      cancelReason: projectCancelReason,
    });
    // The project's own change, as J1's moves record it.
    ctx.audit({
      aggregateType: 'project',
      aggregateId: project.id,
      entityId: project.entityId,
      before: {
        projectState: project.state,
        holdReason: project.holdReason,
        cancelReason: project.cancelReason,
      },
      after: { projectState: ends, holdReason: null, cancelReason: projectCancelReason },
    });
  }
  ctx.audit({
    aggregateType: 'subsidy_application',
    aggregateId: app.id,
    entityId: app.entityId,
    before: {
      subsidyStage: from,
      sanctionedLoadLocked: app.sanctionedLoadLockedAt !== null,
      subsidyCreditedOn: app.subsidyCreditedOn,
      cancelReason: app.cancelReason,
    },
    after: {
      subsidyStage: to,
      sanctionedLoadLocked: written.lockedAt !== null,
      subsidyCreditedOn: creditedOn,
      cancelReason,
    },
  });
  return {
    flow: await readSubsidyFlow(ctx.tx, app.entityId, flow.project.id),
    event: {
      entityId: app.entityId,
      aggregateType: 'project',
      aggregateId: flow.project.id,
      payload: { accountId: flow.project.accountId, fromStage: from, stage: to },
    },
    ended: {
      entityId: app.entityId,
      aggregateType: 'project',
      aggregateId: flow.project.id,
      payload: { accountId: flow.project.accountId },
    },
  };
}

/*
 * One command per stage event of the machine. `minScope` is the narrowest the guard accepts; the
 * row security decides the rows (an engineer moves the stages of a project they are on).
 */

/** `load.enhance`: the survey found the load too low; the DISCOM increases it first. */
export const enhanceSubsidyLoad = defineCommand({
  name: 'projects.subsidy.load.enhance',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'load.enhance');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/** `survey.complete`: the survey is done with its papers filed and no load increase needed. */
export const completeSubsidySurvey = defineCommand({
  name: 'projects.subsidy.survey.complete',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'survey.complete');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/** `load.sanctioned`: the DISCOM sanctioned the increased load. */
export const sanctionSubsidyLoad = defineCommand({
  name: 'projects.subsidy.load.sanction',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'load.sanctioned');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/**
 * `registration.approved`: the portal registration's gate is approved. Run by the gate's approval
 * (`projects.subsidy.gate.approve`, the effect `advance_project`) in the same change.
 */
export const approveSubsidyRegistration = defineCommand({
  name: 'projects.subsidy.registration.approve',
  permission: 'projects.gate.approve',
  minScope: 'entity',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'registration.approved');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/**
 * `feasibility.approved`: the feasibility gate is approved and the sanctioned load recorded; the
 * load is locked from here on (`lock_sanctioned_load`, set by the application's guard). Run by
 * the gate's approval.
 */
export const approveSubsidyFeasibility = defineCommand({
  name: 'projects.subsidy.feasibility.approve',
  permission: 'projects.gate.approve',
  minScope: 'entity',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'feasibility.approved');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/** `agreement.signed`: the customer's agreement is filed. */
export const signSubsidyAgreement = defineCommand({
  name: 'projects.subsidy.agreement.sign',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'agreement.signed');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/**
 * `material.delivered`: the material reached the site. Every solar module on the order must be a
 * DCR item (`dcrRule`, question 5 (a)), and every module serial that went out on the order's
 * departed and delivered dispatches DCR-valid, at least one (J8, `app.project_dcr_problems()`).
 */
export const deliverSubsidyMaterial = defineCommand({
  name: 'projects.subsidy.material.deliver',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  // J8: the guard's serial check, raced by a change of the serials.
  constraintReasons: {
    ...SUBSIDY_CONSTRAINT_REASONS,
    dcr_serials_unvalidated: 'dcr_serials_unvalidated',
  },
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'material.delivered');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/** `installation.complete`: installed, with the commissioning report filed. */
export const completeSubsidyInstallation = defineCommand({
  name: 'projects.subsidy.installation.complete',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'installation.complete');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/**
 * `qc.signoff`: the QC is signed off with `projects.qc.signoff`. J6's signed-off inspection is read
 * here once J6 is built; until then the permission alone signs off (a follow-up for J6).
 */
export const signoffSubsidyQc = defineCommand({
  name: 'projects.subsidy.qc.signoff',
  permission: 'projects.qc.signoff',
  minScope: 'entity',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'qc.signoff');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    return moved.flow;
  },
});

/** `net_meter.installed`: the net meter gate is approved. Run by the gate's approval. */
export const installSubsidyNetMeter = defineCommand({
  name: 'projects.subsidy.net_meter.install',
  permission: 'projects.gate.approve',
  minScope: 'entity',
  peopleOnly: true,
  input: SubsidyProjectInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'net_meter.installed');
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    // J11: the handover at the net meter's approval (question 11 (a)): warranties, kit and CMC.
    await recordHandover(ctx, input.projectId);
    return moved.flow;
  },
});

/**
 * `subsidy.credited`: the DBT subsidy reached the customer on the day given; the flow and its
 * project are completed. The handover, its kit and the CMC term came at the net meter's approval
 * (J11, `installSubsidyNetMeter`).
 */
export const creditSubsidy = defineCommand({
  name: 'projects.subsidy.credit',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CreditSubsidyInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS, ...ENDED_VISIT_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    // The company first: a request for another one is refused whatever it carries.
    requireEntity(ctx, input.entityId);
    requirePastDay(ctx, { creditedOn: input.creditedOn });
    const moved = await moveStage(ctx, input, 'subsidy.credited', {
      creditedOn: input.creditedOn,
    });
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    await cancelVisitsToCome(
      ctx,
      { id: input.projectId, entityId: input.entityId, endedAs: 'completed' },
      personActor(ctx),
      input.seenVisits,
    );
    ctx.emit({ type: 'projects.project.completed', ...moved.ended });
    return moved.flow;
  },
});

/** `cancel`: the flow and its project end, with the reason (a Project Manager's call). */
export const cancelSubsidy = defineCommand({
  name: 'projects.subsidy.cancel',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CancelSubsidyInput,
  output: SubsidyFlowDto,
  auditFields: [...STAGE_AUDIT_FIELDS, ...ENDED_VISIT_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveStage(ctx, input, 'cancel', { reason: input.reason });
    ctx.emit({ type: 'projects.subsidy.stage_moved', ...moved.event });
    await cancelVisitsToCome(
      ctx,
      { id: input.projectId, entityId: input.entityId, endedAs: 'cancelled' },
      personActor(ctx),
      input.seenVisits,
    );
    ctx.emit({ type: 'projects.project.cancelled', ...moved.ended });
    return moved.flow;
  },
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
      actor: personActor(ctx),
    });
    if (opened === undefined) {
      throw new DomainError('conflict', 'the subsidy flow is open', {
        reason: 'subsidy_flow_open',
      });
    }
    ctx.emit({
      type: 'projects.subsidy.opened',
      entityId: project.entityId,
      aggregateType: 'project',
      aggregateId: project.id,
      payload: { accountId: project.accountId },
    });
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
 * approved (`sanctioned_load_locked`), here and in the application's guard. It carries what its
 * form was opened on (`shown`) and is refused when any of it is another by now, with who changed
 * what. A day that changes is held to the rules of a day; one that stands is left as it is.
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
  unmaskedFields: [
    'portalApplicationNo',
    'consumerNo',
    'shown.portalApplicationNo',
    'shown.consumerNo',
  ],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const { project, application: app } = await lockFlow(ctx, input.entityId, input.projectId);
    requireRunning(app);
    // What another person saved while this form was open is never put back.
    const { shown } = input;
    const changed = APPLICATION_AUDIT_FIELDS.filter((key) =>
      key === 'sanctionedLoadKw' ? !sameLoad(shown[key], app[key]) : shown[key] !== app[key],
    );
    if (changed.length > 0) {
      throw await changedMeanwhile(
        ctx,
        'subsidy_details_changed',
        await projectChangedBy(ctx, project.id, 'details', changed),
        changed.map((field) => ({ how: 'changed', field })),
      );
    }
    if (
      app.sanctionedLoadLockedAt !== null &&
      !sameLoad(app.sanctionedLoadKw, input.sanctionedLoadKw)
    ) {
      throw new DomainError('conflict', 'the sanctioned load is locked', {
        reason: 'sanctioned_load_locked',
      });
    }
    // Frozen while the feasibility approval waits for its decision, so the approver locks the load
    // the gate was sent with; a return opens it again.
    if (!sameLoad(app.sanctionedLoadKw, input.sanctionedLoadKw)) {
      const g = schema.subsidyGates;
      const [review] = await ctx.tx
        .select({ id: g.id })
        .from(g)
        .where(
          and(
            eq(g.applicationId, app.id),
            eq(g.gate, 'feasibility'),
            inArray(g.state, ['submitted', 'approved']),
          ),
        )
        .limit(1);
      if (review !== undefined) {
        throw new DomainError('conflict', 'the sanctioned load is under review', {
          reason: 'sanctioned_load_under_review',
        });
      }
    }
    // Only the days that change: one stored before a rule of it was made never stops the others.
    const days = Object.fromEntries(
      (
        ['registeredOn', 'feasibilityApprovedOn', 'netMeterInstalledOn', 'inspectedOn'] as const
      ).flatMap((key) => (input[key] === app[key] ? [] : [[key, input[key]] as const])),
    );
    requirePastDay(ctx, days);
    await requireAfterHandIn(ctx, app.id, days);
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
        app.sanctionedLoadLockedAt !== null ||
        sameLoad(app.sanctionedLoadKw, input.sanctionedLoadKw)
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
