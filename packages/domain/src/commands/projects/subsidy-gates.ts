import {
  ApproveSubsidyGateInput,
  DomainError,
  RejectSubsidyGateInput,
  SubsidyFlowDto,
  SubsidyGateAsRead,
  SubsidyGateInput,
  type SubsidyGateKey,
  type SubsidyGateState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import {
  readSubsidyFlow,
  stageMissingDocuments,
  type SubsidyGateRow,
} from '../../queries/projects/subsidy';
import { transition } from '../../state-machines/define-machine';
import {
  subsidyGateMachine,
  type SubsidyGateEvent,
} from '../../state-machines/machines/subsidy-gate';
import { requireEntity } from '../crm/opportunity-shared';
import { personActor } from './project-shared';
// J10 DISCOM packs: the gate's `build_pack`.
import { requestDiscomPack } from '../../projects/discom-packs';
import {
  approveSubsidyFeasibility,
  approveSubsidyRegistration,
  installSubsidyNetMeter,
} from './subsidy-flow';
import {
  ANSWER_DAY,
  lockFlow,
  requireAnswerAfter,
  requirePastDay,
  requireRunning,
  sameLoad,
  SUBSIDY_CONSTRAINT_REASONS,
} from './subsidy-shared';

/*
 * J4 subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02, PRJ-03): the portal
 * registration, feasibility and net meter gates through the `subsidy_gate` machine. A gate is
 * submitted, at its stage, only with every mandatory document of the stage filed; approved or
 * rejected with `projects.gate.approve`, approved never by the person who submitted it; a
 * rejection's reason stays in the gate's history (`subsidy_gate_events`, written by the database
 * on every move) and the gate returns for resubmission. An approval moves the project past the
 * gated stage in the same change (the effect `advance_project`). People only.
 */

const GATE_AUDIT_FIELDS = [
  'subsidyGate',
  'subsidyGateState',
  'rejectionReason',
  'handedInOn',
] as const;

/** What an approval writes on the application, beside the gate itself. */
const ANSWER_AUDIT_FIELDS = [
  'registeredOn',
  'feasibilityApprovedOn',
  'netMeterInstalledOn',
] as const;

/**
 * The gate locked as the caller may move it, with its application's stage and its project. The
 * application is locked with it, the gate always first, so the details its papers go with (the load
 * above all) stand still until it is sent or answered.
 */
async function lockGate(
  ctx: CommandContext,
  entityId: number,
  gateId: string,
): Promise<{ gate: SubsidyGateRow; stage: string; accountId: string }> {
  requireEntity(ctx, entityId);
  const g = schema.subsidyGates;
  const [gate] = await ctx.tx
    .select()
    .from(g)
    .where(and(eq(g.id, gateId), eq(g.entityId, entityId)))
    .limit(1)
    .for('update');
  if (!gate) {
    throw new DomainError('not_found', 'subsidy gate not found', {
      reason: 'subsidy_gate_missing',
    });
  }
  const { application, project } = await lockFlow(ctx, entityId, gate.projectId);
  return { gate, stage: application.state, accountId: project.accountId };
}

/**
 * Fires `event` on the gate as the caller and writes its new state with who and when: the caller
 * as the submitter, with the day the papers were handed in when it is given (a gate sent again
 * without it keeps none), or as the one who decided and, for a rejection, why. Records the change
 * and emits the gate's event.
 */
async function moveGate(
  ctx: CommandContext,
  input: { entityId: number; gateId: string; reason?: string; handedInOn?: string | undefined },
  event: Exclude<SubsidyGateEvent, 'create'>,
): Promise<{ gate: SubsidyGateRow; to: SubsidyGateState; accountId: string }> {
  const { gate, stage, accountId } = await lockGate(ctx, input.entityId, input.gateId);
  const submitting = event === 'submit' || event === 'resubmit';
  // A send and an approval ask the stage's mandatory documents (an approval again, for one
  // unfiled since the gate was sent).
  const missing =
    submitting || event === 'approve'
      ? await stageMissingDocuments(ctx.tx, gate.projectId, gate.gate)
      : [];
  const moved = transition(
    subsidyGateMachine,
    {
      state: gate.state as SubsidyGateState,
      missingDocuments: missing,
      atStage: stage === gate.gate,
      submittedBy: gate.submittedBy,
    },
    event,
    { actor: personActor(ctx), now: ctx.now, params: { reason: input.reason ?? null } },
  );
  requirePastDay(ctx, { handedInOn: input.handedInOn });
  const to = moved.to;
  const handedInOn = submitting ? (input.handedInOn ?? null) : gate.handedInOn;
  const decision = submitting
    ? {
        submittedAt: ctx.now,
        submittedBy: ctx.principal.id,
        decidedAt: null,
        decidedBy: null,
        rejectionReason: null,
      }
    : {
        decidedAt: ctx.now,
        decidedBy: ctx.principal.id,
        rejectionReason: event === 'reject' ? (input.reason ?? null) : null,
      };
  const g = schema.subsidyGates;
  const written = await ctx.tx
    .update(g)
    .set({ state: to, stateChangedAt: ctx.now, handedInOn, ...decision })
    .where(and(eq(g.id, gate.id), eq(g.state, gate.state)))
    .returning({ id: g.id });
  if (written.length !== 1) {
    throw new DomainError('conflict', 'the gate changed', { reason: 'concurrent_change' });
  }
  ctx.audit({
    aggregateType: 'subsidy_gate',
    aggregateId: gate.id,
    entityId: gate.entityId,
    before: {
      subsidyGate: gate.gate,
      subsidyGateState: gate.state,
      rejectionReason: gate.rejectionReason,
      handedInOn: gate.handedInOn,
    },
    after: {
      subsidyGate: gate.gate,
      subsidyGateState: to,
      rejectionReason: decision.rejectionReason,
      handedInOn,
    },
  });
  return { gate, to, accountId };
}

/**
 * Locks the gate and holds an answer to the sending whose papers its page showed (`seen`): papers
 * returned and sent again since then are other papers, perhaps with another load, and are read first.
 */
async function requireSendingRead(
  ctx: CommandContext,
  { entityId, gateId, seen }: { entityId: number; gateId: string; seen: SubsidyGateAsRead },
): Promise<void> {
  const { gate } = await lockGate(ctx, entityId, gateId);
  await assertAsRead(ctx, {
    seen,
    now: { submittedAt: gate.submittedAt?.toISOString() ?? null },
    dto: SubsidyGateAsRead,
    by: { id: gate.submittedBy, at: gate.submittedAt },
  });
}

/**
 * Writes the day of an approval on the gate's application and nothing else of it, under the
 * application's lock: whatever somebody saved on it meanwhile stands. The load a feasibility answer
 * allows is the one the papers were sent with, frozen since then, so another is refused.
 */
async function recordAnswer(
  ctx: CommandContext,
  row: SubsidyGateRow,
  gate: SubsidyGateKey,
  answer: { answeredOn?: string | undefined; sanctionedLoadKw?: string | undefined },
): Promise<void> {
  if (answer.sanctionedLoadKw !== undefined && gate !== 'feasibility') {
    throw new DomainError('validation_failed', 'only the feasibility answer allows a load', {
      issues: [{ path: 'sanctionedLoadKw', message: 'not on this gate' }],
    });
  }
  if (answer.answeredOn === undefined && answer.sanctionedLoadKw === undefined) return;
  requirePastDay(ctx, { answeredOn: answer.answeredOn });
  requireAnswerAfter('answeredOn', answer.answeredOn, row.handedInOn);
  const { application: app } = await lockFlow(ctx, row.entityId, row.projectId);
  requireRunning(app);
  if (
    answer.sanctionedLoadKw !== undefined &&
    !sameLoad(app.sanctionedLoadKw, answer.sanctionedLoadKw)
  ) {
    throw new DomainError('conflict', 'the load is not the one the papers were sent with', {
      reason: 'sanctioned_load_under_review',
    });
  }
  const key = ANSWER_DAY[gate];
  if (answer.answeredOn === undefined || app[key] === answer.answeredOn) return;
  const a = schema.subsidyApplications;
  const written = await ctx.tx
    .update(a)
    .set({ [key]: answer.answeredOn, updatedBy: ctx.principal.id })
    .where(eq(a.id, app.id))
    .returning({ id: a.id });
  if (written.length !== 1) {
    throw new DomainError('not_found', 'the subsidy flow is not open', {
      reason: 'subsidy_flow_missing',
    });
  }
  ctx.audit({
    aggregateType: 'subsidy_application',
    aggregateId: app.id,
    entityId: app.entityId,
    before: { [key]: app[key] },
    after: { [key]: answer.answeredOn },
  });
}

/**
 * `projects.subsidy.gate.submit`: the gate goes to the portal or the DISCOM, at its stage, with
 * every mandatory document of the stage filed (`documents_missing` names what is missing), with
 * the gate's DISCOM pack asked for in the same change (J10).
 */
export const submitSubsidyGate = defineCommand({
  name: 'projects.subsidy.gate.submit',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyGateInput,
  output: SubsidyFlowDto,
  auditFields: [...GATE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveGate(ctx, input, 'submit');
    ctx.emit({
      type: 'projects.subsidy.gate_submitted',
      entityId: moved.gate.entityId,
      aggregateType: 'project',
      aggregateId: moved.gate.projectId,
      payload: {
        accountId: moved.accountId,
        gateId: moved.gate.id,
        gate: moved.gate.gate,
        resubmitted: false,
      },
    });
    // J10 DISCOM packs: the gate's pack (`build_pack`), asked for in the same change.
    await requestDiscomPack(ctx, moved.gate, 'submitted');
    return readSubsidyFlow(ctx.tx, moved.gate.entityId, moved.gate.projectId);
  },
});

/** `projects.subsidy.gate.resubmit`: a rejected gate goes again, with its documents filed again. */
export const resubmitSubsidyGate = defineCommand({
  name: 'projects.subsidy.gate.resubmit',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubsidyGateInput,
  output: SubsidyFlowDto,
  auditFields: [...GATE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const moved = await moveGate(ctx, input, 'resubmit');
    ctx.emit({
      type: 'projects.subsidy.gate_submitted',
      entityId: moved.gate.entityId,
      aggregateType: 'project',
      aggregateId: moved.gate.projectId,
      payload: {
        accountId: moved.accountId,
        gateId: moved.gate.id,
        gate: moved.gate.gate,
        resubmitted: true,
      },
    });
    // J10 DISCOM packs: a fresh pack for the gate sent again (`build_pack`).
    await requestDiscomPack(ctx, moved.gate, 'resubmitted');
    return readSubsidyFlow(ctx.tx, moved.gate.entityId, moved.gate.projectId);
  },
});

/**
 * `projects.subsidy.gate.approve`: the portal's or the DISCOM's approval, recorded by a holder of
 * `projects.gate.approve` who did not submit the gate (`subsidy_gate_own_submission`). The project
 * moves past the gated stage in the same change, by the stage's own command (registration,
 * feasibility, which locks the sanctioned load, or the net meter); if that move is refused (the
 * sanctioned load not recorded), nothing is approved. The day of the answer, when it is given, is
 * written on the application first, that one field with its own audit row; the load, when it is
 * given, is held against the one the gate was sent with, frozen since then
 * (`sanctioned_load_under_review`). It is of the sending the page showed (`requireSendingRead()`).
 */
export const approveSubsidyGate = defineCommand({
  name: 'projects.subsidy.gate.approve',
  permission: 'projects.gate.approve',
  minScope: 'entity',
  peopleOnly: true,
  input: ApproveSubsidyGateInput,
  output: SubsidyFlowDto,
  auditFields: [...GATE_AUDIT_FIELDS, ...ANSWER_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await requireSendingRead(ctx, input);
    const moved = await moveGate(ctx, input, 'approve');
    const gate = moved.gate.gate as SubsidyGateKey;
    await recordAnswer(ctx, moved.gate, gate, input);
    ctx.emit({
      type: 'projects.subsidy.gate_approved',
      entityId: moved.gate.entityId,
      aggregateType: 'project',
      aggregateId: moved.gate.projectId,
      payload: { accountId: moved.accountId, gateId: moved.gate.id, gate },
    });
    // The project moves past the gated stage by that stage's own command (`advance_project`).
    const project = { entityId: moved.gate.entityId, projectId: moved.gate.projectId };
    if (gate === 'portal_registration') return ctx.run(approveSubsidyRegistration, project);
    if (gate === 'feasibility') return ctx.run(approveSubsidyFeasibility, project);
    return ctx.run(installSubsidyNetMeter, project);
  },
});

/**
 * `projects.subsidy.gate.reject`: the portal or the DISCOM returned the gate, with its reason in
 * the person's words; the reason stays in the gate's history and the gate waits for resubmission.
 * It is of the sending the page showed (`requireSendingRead()`). Asking the customer for the papers
 * on WhatsApp comes with the document collection (J7).
 */
export const rejectSubsidyGate = defineCommand({
  name: 'projects.subsidy.gate.reject',
  permission: 'projects.gate.approve',
  minScope: 'entity',
  peopleOnly: true,
  input: RejectSubsidyGateInput,
  output: SubsidyFlowDto,
  auditFields: [...GATE_AUDIT_FIELDS],
  constraintReasons: SUBSIDY_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await requireSendingRead(ctx, input);
    const moved = await moveGate(ctx, input, 'reject');
    ctx.emit({
      type: 'projects.subsidy.gate_rejected',
      entityId: moved.gate.entityId,
      aggregateType: 'project',
      aggregateId: moved.gate.projectId,
      payload: {
        accountId: moved.accountId,
        gateId: moved.gate.id,
        gate: moved.gate.gate,
      },
    });
    return readSubsidyFlow(ctx.tx, moved.gate.entityId, moved.gate.projectId);
  },
});
