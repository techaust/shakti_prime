import {
  CancelSlotInput,
  ConfirmSlotInput,
  DomainError,
  DoneSlotInput,
  MoveSlotInput,
  newId,
  PlannedSlotAsRead,
  ProposeSlotInput,
  ScheduleSlotDto,
  SlotAsRead,
  StepVisitsAsRead,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { isAgent } from '../../command/run-command';
import {
  emitVisitPeopleChanged,
  peopleOfVisitsAlone,
  visitPeopleChanged,
} from '../../projects/visit-people';
import { transition } from '../../state-machines/define-machine';
import { scheduleSlotMachine } from '../../state-machines/machines/schedule-slot';
import { recordReversal } from '../agents/demotion';
import { requireEntity } from '../crm/opportunity-shared';
import {
  auditClashes,
  checkVisit,
  holdVisitProject,
  lockCrews,
  lockSlot,
  lockSlotOfHeldProject,
  overrideFor,
  requireOpenStep,
  SLOT_AUDIT_FIELDS,
  slotActor,
  slotAudit,
  slotDto,
  slotState,
  stepHasVisit,
  stepVisits,
  visitHolders,
  writeSlot,
  type SlotRow,
} from './schedule-shared';
import { lockVisitPicks } from './visit-shared';

/**
 * The visits of the scheduling board through the `schedule_slot` machine (J5,
 * docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). Before every save that sets a time or
 * the people (propose, confirm, move) the conflicts are named by `findScheduleConflicts()`; a
 * person saves over them only with a reason, audited with them. A scheduler or the Orchestrator
 * proposes; every later step is a person's (`peopleOnly`, and the database's guard).
 */

/**
 * F3 (docs/runs/phase4/f3-field-jobs.md point 1): the people of a confirmed visit, its engineer or
 * each member of its crew, put on its project when they are not on it already
 * (`app.slot_assign_people()`), so the person on the visit reads the project, its steps, its site
 * and its dispatch through the one `own` predicate. Nobody is taken off. The project's audit row
 * records its whole set of people before and after, as J1's assign does.
 */
export async function assignVisitPeople(
  ctx: CommandContext,
  slot: { id: string; entityId: number; projectId: string; state: string },
): Promise<void> {
  if (slot.state !== 'confirmed') return;
  const [row] = (await ctx.tx.execute(
    sql`select app.slot_assign_people(${slot.id}::uuid) as people`,
  )) as unknown as { people: { before: string[]; after: string[] } | null }[];
  const people = row?.people;
  if (people === null || people === undefined || people.after.length === people.before.length) {
    return;
  }
  ctx.audit({
    aggregateType: 'project',
    aggregateId: slot.projectId,
    entityId: slot.entityId,
    before: { assigneeIds: people.before },
    after: { assigneeIds: people.after },
  });
}

/**
 * `projects.slot.propose`: a visit to an open step of a project in progress (for a PM Surya Ghar
 * project, a stage of its subsidy flow with work at the site), by an engineer of the company or
 * one of its crews. Nothing is booked until a person confirms it.
 *
 * An agent proposes no visit for a step that has one, also when a person approves its suggestion
 * later (the approval names the agent's action, `agentActionId`), since a visit may have been
 * booked or picked by the customer in between. A person may: some work takes two days. The form
 * sends the visits it showed for the step (`seen`), and one booked, moved or cancelled meanwhile is
 * told instead of a second one being booked unknowingly. The project's picks are held first
 * (`lockVisitPicks()`), so two bookings, or a booking and a customer's pick, at the same moment are
 * read one after the other.
 */
export const proposeSlot = defineCommand({
  name: 'projects.slot.propose',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  input: ProposeSlotInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    await lockVisitPicks(ctx.tx, input.projectId);
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    transition(scheduleSlotMachine, { state: null, startsAt: null }, 'propose', {
      actor: slotActor(ctx),
      now: ctx.now,
      params: { startsAt },
    });
    await holdVisitProject(ctx.tx, input.entityId, input.projectId);
    await requireOpenStep(ctx.tx, input.entityId, input.projectId, input);
    const fromAgent = isAgent(ctx.principal) || input.agentActionId !== null;
    if (fromAgent && (await stepHasVisit(ctx.tx, input.entityId, input.projectId, input))) {
      throw new DomainError('conflict', 'the step has a visit', { reason: 'slot_step_has_visit' });
    }
    if (input.seen !== undefined) {
      // Read under the hold on the project's picks, so two bookings of one step are told in turn.
      const visits = await stepVisits(ctx.tx, input.entityId, input.projectId, input);
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { visits: visits.map((v) => ({ ...v, startsAt: v.startsAt.toISOString() })) },
        dto: StepVisitsAsRead,
        by: lastChangeOf(visits),
      });
    }
    const id = newId();
    const { conflicts, travelMin } = await checkVisit(ctx, {
      slotId: id,
      entityId: input.entityId,
      projectId: input.projectId,
      engineerId: input.engineerId,
      crewId: input.crewId,
      startsAt,
      endsAt,
    });
    const overrideReason = overrideFor(ctx, conflicts, input);
    const [row] = await ctx.tx
      .insert(schema.scheduleSlots)
      .values({
        id,
        entityId: input.entityId,
        projectId: input.projectId,
        milestoneId: input.milestoneId,
        subsidyStage: input.subsidyStage,
        engineerId: input.engineerId,
        crewId: input.crewId,
        startsAt,
        endsAt,
        travelMin,
        state: 'proposed',
        stateChangedAt: ctx.now,
        proposedBy: ctx.principal.id,
        overrideReason,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'visit insert returned no row');
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: row.id,
      entityId: row.entityId,
      after: {
        ...slotAudit(row, conflicts),
        projectId: row.projectId,
        milestoneId: row.milestoneId,
        ...(row.subsidyStage === null ? {} : { subsidyStage: row.subsidyStage }),
      },
    });
    await visitPeopleChanged(ctx, row.entityId, [row.id]);
    return slotDto(row, conflicts);
  },
});

/**
 * `projects.slot.confirm`: a person books a proposed visit, its conflicts checked again as they
 * stand now (another visit may have been booked since it was proposed). The board sends the time and
 * the people it showed (`seen`), since the customer is told of them at once. People only (PRJ-04).
 */
export const confirmSlot = defineCommand({
  name: 'projects.slot.confirm',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ConfirmSlotInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS, 'assigneeIds'],
  async handler(ctx, input) {
    const row = await lockSlotOfHeldProject(ctx, input.entityId, input.slotId);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
        dto: SlotAsRead,
        by: lastChangeOf([row]),
      });
    }
    const moved = transition(
      scheduleSlotMachine,
      { state: slotState(row), startsAt: row.startsAt },
      'confirm',
      { actor: slotActor(ctx), now: ctx.now, params: {} },
    );
    await requireOpenStep(ctx.tx, row.entityId, row.projectId, row);
    const { conflicts } = await checkVisit(ctx, { ...row, slotId: row.id });
    const overrideReason = overrideFor(ctx, conflicts, input);
    const written = await writeSlot(ctx, row, {
      state: moved.to,
      stateChangedAt: ctx.now,
      confirmedAt: ctx.now,
      confirmedBy: ctx.principal.id,
      overrideReason: overrideReason ?? row.overrideReason,
    });
    await assignVisitPeople(ctx, written);
    // J9: the customer is told who comes and when (`visit_booked`, once per visit and time).
    ctx.emit({
      type: 'projects.visit.booked',
      entityId: written.entityId,
      aggregateType: 'schedule_slot',
      aggregateId: written.id,
      payload: { projectId: written.projectId, startsAt: written.startsAt.toISOString() },
    });
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { slotState: row.state },
      after: {
        slotState: written.state,
        ...(conflicts.length === 0
          ? {}
          : { overrideReason, conflicts: auditClashes(conflicts) }),
      },
    });
    return slotDto(written, conflicts);
  },
});

/** Holds a move or a cancellation to the visit its board showed: whether booked, when and by whom. */
async function assertPlanAsRead(
  ctx: CommandContext,
  seen: PlannedSlotAsRead | undefined,
  row: SlotRow,
): Promise<void> {
  if (seen === undefined) return;
  await assertAsRead(ctx, {
    seen,
    now: { ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
    dto: PlannedSlotAsRead,
    by: lastChangeOf([row]),
  });
}

/**
 * `projects.slot.move`: a proposed or confirmed visit to another time, engineer or crew, as the
 * board's drag and drop or its keyboard moves it. It keeps its state, and one that a colleague
 * moved or booked since the board was read (`seen`) is not moved by it. People only.
 */
export const moveSlot = defineCommand({
  name: 'projects.slot.move',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  peopleOnly: true,
  input: MoveSlotInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS, 'assigneeIds'],
  async handler(ctx, input) {
    const row = await lockSlotOfHeldProject(ctx, input.entityId, input.slotId);
    await assertPlanAsRead(ctx, input.seen, row);
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const moved = transition(
      scheduleSlotMachine,
      { state: slotState(row), startsAt: row.startsAt },
      'move',
      { actor: slotActor(ctx), now: ctx.now, params: { startsAt } },
    );
    await requireOpenStep(ctx.tx, row.entityId, row.projectId, row);
    // The crew it is taken from is held too, since its people are told.
    await lockCrews(ctx.tx, [row.crewId, input.crewId]);
    const { conflicts, travelMin } = await checkVisit(ctx, {
      slotId: row.id,
      entityId: row.entityId,
      projectId: row.projectId,
      engineerId: input.engineerId,
      crewId: input.crewId,
      startsAt,
      endsAt,
    });
    const overrideReason = overrideFor(ctx, conflicts, input);
    const changed =
      startsAt.getTime() !== row.startsAt.getTime() ||
      endsAt.getTime() !== row.endsAt.getTime() ||
      input.engineerId !== row.engineerId ||
      input.crewId !== row.crewId;
    const peopleBefore = changed ? await peopleOfVisitsAlone(ctx, row.entityId, [row.id]) : null;
    const [peopleHad, peopleNow] = await Promise.all([
      visitHolders(ctx.tx, row),
      visitHolders(ctx.tx, input),
    ]);
    const written = await writeSlot(ctx, row, {
      state: moved.to,
      engineerId: input.engineerId,
      crewId: input.crewId,
      startsAt,
      endsAt,
      travelMin,
      overrideReason,
    });
    await assignVisitPeople(ctx, written);
    // J9: a confirmed visit moved to another time, engineer or crew is told to the customer again.
    if (
      written.state === 'confirmed' &&
      (written.startsAt.getTime() !== row.startsAt.getTime() ||
        written.engineerId !== row.engineerId ||
        written.crewId !== row.crewId)
    ) {
      ctx.emit({
        type: 'projects.visit.booked',
        entityId: written.entityId,
        aggregateType: 'schedule_slot',
        aggregateId: written.id,
        payload: { projectId: written.projectId, startsAt: written.startsAt.toISOString() },
      });
    }
    // Whoever a booked visit was taken from is told it is theirs no more, in place of a visit they
    // still expect; whoever it was given to is told of the booking.
    const left = peopleHad.filter((id) => !peopleNow.includes(id));
    if (written.state === 'confirmed' && left.length > 0) {
      ctx.emit({
        type: 'projects.visit.people_changed',
        entityId: written.entityId,
        aggregateType: 'schedule_slot',
        aggregateId: written.id,
        payload: {
          projectId: written.projectId,
          startsAt: row.startsAt.toISOString(),
          left,
          joined: [],
        },
      });
    }
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: row.id,
      entityId: row.entityId,
      before: slotAudit(row),
      after: slotAudit(written, conflicts),
    });
    // A visit that has passed holds nobody's leave on the board, so one given another time tells of
    // its people again, whoever they are, as one given to somebody else does.
    if (peopleBefore !== null) {
      emitVisitPeopleChanged(ctx, written.entityId, [
        ...peopleBefore,
        ...(await peopleOfVisitsAlone(ctx, written.entityId, [written.id])),
      ]);
    }
    return slotDto(written, conflicts);
  },
});

/**
 * `projects.slot.cancel`: a visit not done, with the person's reason. People only. A cancelled
 * visit holds no confirmation (`schedule_slots_confirmed_check`), so a confirmed one gives up who
 * confirmed it and when, which its audit row keeps.
 */
export const cancelSlot = defineCommand({
  name: 'projects.slot.cancel',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CancelSlotInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS],
  async handler(ctx, input) {
    const row = await lockSlot(ctx, input.entityId, input.slotId);
    await assertPlanAsRead(ctx, input.seen, row);
    const moved = transition(
      scheduleSlotMachine,
      { state: slotState(row), startsAt: row.startsAt },
      'cancel',
      { actor: slotActor(ctx), now: ctx.now, params: { reason: input.reason } },
    );
    const written = await writeSlot(ctx, row, {
      state: moved.to,
      stateChangedAt: ctx.now,
      cancelReason: input.reason,
      confirmedAt: null,
      confirmedBy: null,
    });
    // F5: the people on a confirmed visit are told it is off (`visit_cancelled`), and so is the
    // customer (the milestone `visit_cancelled`).
    if (row.state === 'confirmed') {
      ctx.emit({
        type: 'projects.visit.cancelled',
        entityId: written.entityId,
        aggregateType: 'schedule_slot',
        aggregateId: written.id,
        payload: {
          projectId: written.projectId,
          cancelledBy: ctx.principal.id,
          // Listed though its time may have come: the customer can have been told a later one.
          visits: [{ slotId: written.id, startsAt: written.startsAt.toISOString() }],
        },
      });
    }
    // AG2: a person cancelling a visit the Orchestrator proposed on its own, before anyone
    // confirmed it, demotes it (AU1); a confirmed visit is the person's (no way back to proposed).
    if (row.state === 'proposed') {
      await recordReversal(ctx, 'projects.slot.propose', written.entityId, written.id);
    }
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: row.id,
      entityId: row.entityId,
      before: {
        slotState: row.state,
        ...(row.confirmedAt === null
          ? {}
          : { confirmedAt: row.confirmedAt.toISOString(), confirmedById: row.confirmedBy }),
      },
      after: { slotState: written.state, cancelReason: written.cancelReason },
    });
    await visitPeopleChanged(ctx, row.entityId, [row.id]);
    return slotDto(written);
  },
});

/**
 * `projects.slot.done`: the record that a confirmed visit took place, once it has started, by the
 * person on it (its engineer or a member of its crew, with `projects.write`) or a scheduler, with
 * a note. It completes no step: `projects.milestone.complete` stays the only way. People only.
 */
export const doneSlot = defineCommand({
  name: 'projects.slot.done',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: DoneSlotInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS],
  async handler(ctx, input) {
    const row = await lockSlot(ctx, input.entityId, input.slotId);
    const moved = transition(
      scheduleSlotMachine,
      { state: slotState(row), startsAt: row.startsAt },
      'done',
      { actor: slotActor(ctx), now: ctx.now, params: {} },
    );
    const written = await writeSlot(ctx, row, {
      state: moved.to,
      stateChangedAt: ctx.now,
      doneAt: ctx.now,
      doneBy: ctx.principal.id,
      doneNote: input.note,
    });
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { slotState: row.state },
      after: { slotState: written.state, doneNote: written.doneNote },
    });
    await visitPeopleChanged(ctx, row.entityId, [row.id]);
    return slotDto(written);
  },
});
