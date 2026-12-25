import {
  DomainError,
  PROJECT_ENDED_VISIT_REASONS,
  ScheduleSlotDto,
  SUBSIDY_STAGES,
  type ScheduleConflictDto,
  type SeenClash,
  STEP_VISITS_MAX,
  SubsidyVisitStageSchema,
  type SubsidyVisitStage,
  type UnavailabilityDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { isPerson } from '../../command/run-command';
import {
  findScheduleConflicts,
  travelFromPrevious,
  whoCannotGo,
  type AwayFact,
  type GeoPoint,
  type NotGoing,
  type VisitFact,
} from '../../projects/schedule';
import type { Actor } from '../../state-machines/define-machine';
import {
  SCHEDULE_SLOT_STATES,
  type ScheduleSlotMachineState,
} from '../../state-machines/machines/schedule-slot';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * What the scheduling board's commands share (J5, docs/03-roadmap-appendix/phase4.md §7.2): the
 * visit locked as the caller may write it, the people a visit holds, the facts the conflict check
 * reads, and the rule for saving over a conflict.
 */

export type SlotRow = typeof schema.scheduleSlots.$inferSelect;

/** Every key a visit command's audit row records besides ids (`apps/web/src/screens/audit.ts`). */
export const SLOT_AUDIT_FIELDS = [
  'slotState',
  'subsidyStage',
  'startsAt',
  'endsAt',
  'travelMin',
  'overrideReason',
  'conflicts',
  'cancelReason',
  'confirmedAt',
  'doneNote',
] as const;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** The actor a person's or agent's command fires the machine as. */
export function slotActor(ctx: CommandContext): Actor {
  return { kind: 'principal', principal: ctx.principal };
}

export function slotState(row: SlotRow): ScheduleSlotMachineState {
  const state = SCHEDULE_SLOT_STATES.find((s) => s === row.state);
  if (state === undefined) throw new DomainError('internal', `unknown visit state ${row.state}`);
  return state;
}

const ENDED_WITH_PROJECT: ReadonlySet<string> = new Set(Object.values(PROJECT_ENDED_VISIT_REASONS));

/**
 * The visit, locked for this transaction, as the caller reads it: one of another company or one
 * the caller cannot read is not found, and one that its project's end cancelled says so. Writing it
 * is then the update policy's call.
 */
export async function lockSlot(
  ctx: CommandContext,
  entityId: number,
  slotId: string,
): Promise<SlotRow> {
  requireEntity(ctx, entityId);
  const s = schema.scheduleSlots;
  const [row] = await ctx.tx
    .select()
    .from(s)
    .where(and(eq(s.id, slotId), eq(s.entityId, entityId)))
    .limit(1)
    .for('update');
  if (!row) throw new DomainError('not_found', 'visit not found', { reason: 'slot_missing' });
  // Said before what else changed of it: the end of its project is why it can go nowhere.
  if (row.state === 'cancelled' && ENDED_WITH_PROJECT.has(row.cancelReason ?? '')) {
    throw new DomainError('conflict', 'the visit was cancelled when its project ended', {
      reason: 'slot_ended_with_project',
    });
  }
  return row;
}

/**
 * Holds the project against its end (and its hold) until the visit is saved
 * (`app.hold_visit_project()`), so the state `requireOpenStep()` reads next stands. Taken before the
 * visit's own row and its people, as the end of a project takes them (`cancelVisitsToCome()`), so
 * neither ever waits for the other in a circle.
 */
export async function holdVisitProject(
  tx: RequestTx,
  entityId: number,
  projectId: string,
): Promise<void> {
  await tx.execute(sql`select app.hold_visit_project(${entityId}::smallint, ${projectId}::uuid)`);
}

/** The visit's project held (`holdVisitProject()`), then the visit locked (`lockSlot()`). */
export async function lockSlotOfHeldProject(
  ctx: CommandContext,
  entityId: number,
  slotId: string,
): Promise<SlotRow> {
  requireEntity(ctx, entityId);
  const s = schema.scheduleSlots;
  const [found] = await ctx.tx
    .select({ projectId: s.projectId })
    .from(s)
    .where(and(eq(s.id, slotId), eq(s.entityId, entityId)))
    .limit(1);
  // A visit never changes its project (`app.schedule_slots_guard()`).
  if (found) await holdVisitProject(ctx.tx, entityId, found.projectId);
  return lockSlot(ctx, entityId, slotId);
}

/** The visits that stand for one step or stage of a project: any but a cancelled one. */
const standsFor = (entityId: number, projectId: string, purpose: VisitPurpose) =>
  and(
    eq(schema.scheduleSlots.entityId, entityId),
    eq(schema.scheduleSlots.projectId, projectId),
    purpose.milestoneId !== null
      ? eq(schema.scheduleSlots.milestoneId, purpose.milestoneId)
      : eq(schema.scheduleSlots.subsidyStage, purpose.subsidyStage ?? ''),
    ne(schema.scheduleSlots.state, 'cancelled'),
  );

/**
 * The visits that stand for the step or stage, by their start: what the form that books another one
 * shows, and what its save is held to (`StepVisitsAsRead`).
 */
export function stepVisits(
  tx: RequestTx,
  entityId: number,
  projectId: string,
  purpose: VisitPurpose,
): Promise<SlotRow[]> {
  const s = schema.scheduleSlots;
  return tx
    .select()
    .from(s)
    .where(standsFor(entityId, projectId, purpose))
    .orderBy(asc(s.startsAt), asc(s.id))
    .limit(STEP_VISITS_MAX);
}

/** Whether a visit that is not cancelled stands for the step or stage. */
export async function stepHasVisit(
  tx: RequestTx,
  entityId: number,
  projectId: string,
  purpose: VisitPurpose,
): Promise<boolean> {
  const s = schema.scheduleSlots;
  const [found] = await tx
    .select({ id: s.id })
    .from(s)
    .where(standsFor(entityId, projectId, purpose))
    .limit(1);
  return found !== undefined;
}

/** Writes the visit's new values as the caller; a row the update policy refuses is not found. */
export async function writeSlot(
  ctx: CommandContext,
  row: SlotRow,
  values: Partial<Omit<SlotRow, 'id' | 'entityId' | 'createdAt' | 'createdBy'>>,
): Promise<SlotRow> {
  const [written] = await ctx.tx
    .update(schema.scheduleSlots)
    .set({ ...values, updatedBy: ctx.principal.id })
    .where(eq(schema.scheduleSlots.id, row.id))
    .returning();
  if (!written) throw new DomainError('not_found', 'visit not found', { reason: 'slot_missing' });
  return written;
}

/** The visit as its commands answer it, with the conflicts this save went over. */
export function slotDto(
  row: SlotRow,
  conflicts: readonly ScheduleConflictDto[] = [],
): ScheduleSlotDto {
  return ScheduleSlotDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    milestoneId: row.milestoneId,
    subsidyStage: row.subsidyStage,
    engineerId: row.engineerId,
    crewId: row.crewId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    travelMin: row.travelMin,
    state: row.state,
    proposedBy: row.proposedBy,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    confirmedBy: row.confirmedBy,
    doneAt: row.doneAt?.toISOString() ?? null,
    doneBy: row.doneBy,
    doneNote: row.doneNote,
    cancelReason: row.cancelReason,
    overrideReason: row.overrideReason,
    conflicts,
  });
}

/** What a visit is for: a step of its project, or a stage of its subsidy flow. */
export interface VisitPurpose {
  milestoneId: string | null;
  subsidyStage: string | null;
}

/** Whether a stage of the subsidy flow is still to be finished, for a flow now at `current`. */
export function subsidyVisitOpen(current: string, stage: SubsidyVisitStage): boolean {
  const at = SUBSIDY_STAGES.findIndex((s) => s === current);
  return at !== -1 && at <= SUBSIDY_STAGES.indexOf(stage);
}

/** The visit's project and step or stage, as the caller reads them; undefined when not found. */
async function purposeFacts(
  tx: RequestTx,
  entityId: number,
  projectId: string,
  purpose: VisitPurpose,
): Promise<{ projectState: string; open: boolean } | undefined> {
  const p = schema.projects;
  if (purpose.milestoneId !== null) {
    const m = schema.projectMilestones;
    const [step] = await tx
      .select({ projectState: p.state, state: m.state })
      .from(m)
      .innerJoin(p, eq(p.id, m.projectId))
      .where(
        and(eq(m.id, purpose.milestoneId), eq(m.projectId, projectId), eq(p.entityId, entityId)),
      )
      .limit(1);
    return step && { projectState: step.projectState, open: step.state === 'open' };
  }
  const stage = SubsidyVisitStageSchema.parse(purpose.subsidyStage);
  const a = schema.subsidyApplications;
  const [flow] = await tx
    .select({ projectState: p.state, state: a.state })
    .from(a)
    .innerJoin(p, eq(p.id, a.projectId))
    .where(and(eq(a.projectId, projectId), eq(p.entityId, entityId)))
    .limit(1);
  return flow && { projectState: flow.projectState, open: subsidyVisitOpen(flow.state, stage) };
}

/**
 * The visit's step and project as they stand: a visit is proposed, confirmed or moved only for an
 * open step of a project in progress, or for a stage its subsidy flow has not passed, so an
 * engineer is never sent to a project on hold, completed or cancelled, nor for a step already
 * done.
 */
export async function requireOpenStep(
  tx: RequestTx,
  entityId: number,
  projectId: string,
  purpose: VisitPurpose,
): Promise<void> {
  const step = await purposeFacts(tx, entityId, projectId, purpose);
  if (!step) {
    throw new DomainError('not_found', 'step not found', { reason: 'milestone_missing' });
  }
  if (step.projectState !== 'active') {
    throw new DomainError('conflict', 'the project is not in progress', {
      // Only a project on hold can be resumed; one that ended stays so.
      reason: step.projectState === 'on_hold' ? 'slot_project_on_hold' : 'slot_project_not_active',
    });
  }
  if (!step.open) {
    throw new DomainError('conflict', 'the step is closed', { reason: 'slot_step_closed' });
  }
}

/** A crew of the company still on the board, with its members; not found otherwise. */
export async function crewPeople(
  tx: RequestTx,
  entityId: number,
  crewId: string,
): Promise<string[]> {
  const c = schema.crews;
  const [crew] = await tx
    .select({ id: c.id, archivedAt: c.archivedAt })
    .from(c)
    .where(and(eq(c.id, crewId), eq(c.entityId, entityId)))
    .limit(1);
  if (crew?.archivedAt !== null) {
    throw new DomainError('not_found', 'crew not found', { reason: 'crew_missing' });
  }
  return crewMemberIds(tx, crewId);
}

/** The people in a crew, on the board or archived. */
async function crewMemberIds(tx: RequestTx, crewId: string): Promise<string[]> {
  const m = schema.crewMembers;
  const members = await tx
    .select({ personId: m.personId })
    .from(m)
    .where(eq(m.crewId, crewId))
    .orderBy(asc(m.personId));
  return members.map((r) => r.personId);
}

/** Whether every one of `people` holds a role in the company. */
export async function peopleOfCompany(
  tx: RequestTx,
  entityId: number,
  people: readonly string[],
): Promise<boolean> {
  if (people.length === 0) return true;
  const r = schema.userEntityRoles;
  const found = await tx
    .selectDistinct({ userId: r.userId })
    .from(r)
    .where(
      and(eq(r.entityId, entityId), sql`${r.userId} = any(${`{${people.join(',')}}`}::uuid[])`),
    );
  return found.length === new Set(people).size;
}

/**
 * Which of `people` can go on no visit of the company, and why: whoever left it, and whoever cannot
 * sign in yet (`app.people_not_going()`). Nobody new is sent; a visit they have keeps them, marked.
 */
export async function peopleNotGoing(
  tx: RequestTx,
  entityId: number,
  people: readonly string[],
): Promise<Map<string, NotGoing>> {
  if (people.length === 0) return new Map();
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, why
          from app.people_not_going(${entityId}::smallint,
                                    ${`{${[...new Set(people)].join(',')}}`}::uuid[])`,
  )) as unknown as { person_id: string; why: NotGoing }[];
  return new Map(rows.map((r) => [r.person_id, r.why]));
}

/**
 * Holds crews, in a fixed order, against a change of their people and their
 * archiving while a visit is saved for them, so that a visit is never given to a crew archived at
 * the same moment, nor missed by somebody who joins it then. Taken before the people are held.
 */
export async function lockCrews(tx: RequestTx, crewIds: readonly (string | null)[]): Promise<void> {
  for (const id of [...new Set(crewIds)].filter((crewId) => crewId !== null).sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`crew:${id}`}, 0))`);
  }
}

/**
 * Holds each person's schedule for the rest of the transaction, in a fixed order, so two visits
 * saved at once for one person cannot both pass the conflict check.
 */
export async function lockPeople(tx: RequestTx, people: readonly string[]): Promise<void> {
  for (const id of [...new Set(people)].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`schedule:${id}`}, 0))`);
  }
}

const pointOf = (lat: string | null, lng: string | null): GeoPoint | null =>
  lat === null || lng === null ? null : { lat: Number(lat), lng: Number(lng) };

/** The sites of the projects the caller reads (`app.schedule_site_points()`). */
export async function sitePoints(
  tx: RequestTx,
  projectIds: readonly string[],
): Promise<Map<string, GeoPoint | null>> {
  const points = new Map<string, GeoPoint | null>();
  if (projectIds.length === 0) return points;
  const rows = (await tx.execute(
    sql`select project_id::text as project_id, lat::text as lat, lng::text as lng
          from app.schedule_site_points(${`{${[...new Set(projectIds)].join(',')}}`}::uuid[])`,
  )) as unknown as { project_id: string; lat: string | null; lng: string | null }[];
  for (const r of rows) points.set(r.project_id, pointOf(r.lat, r.lng));
  return points;
}

/** Time away the schedule holds, with the company it was recorded in. */
export type ScheduledAway = AwayFact & { id: string; entityId: number };

/** A visit the schedule holds, with the company it is of. */
export type ScheduledVisit = VisitFact & { entityId: number };

/** The people's visits not cancelled and their time away (`app.schedule_busy()`), in every company. */
export async function busyFacts(
  tx: RequestTx,
  people: readonly string[],
  from: Date,
  to: Date,
): Promise<{ visits: ScheduledVisit[]; away: ScheduledAway[] }> {
  if (people.length === 0) return { visits: [], away: [] };
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, kind, item_id::text as item_id, entity_id, starts_at, ends_at,
               lat::text as lat, lng::text as lng, away_kind
          from app.schedule_busy(${`{${[...new Set(people)].join(',')}}`}::uuid[],
                                 ${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  )) as unknown as {
    person_id: string;
    kind: 'slot' | 'away';
    item_id: string;
    entity_id: number;
    starts_at: Date | string;
    ends_at: Date | string;
    lat: string | null;
    lng: string | null;
    away_kind: 'leave' | 'training' | 'other' | null;
  }[];
  const visits = new Map<string, ScheduledVisit & { personIds: string[] }>();
  const away: ScheduledAway[] = [];
  for (const r of rows) {
    const startsAt = new Date(r.starts_at);
    const endsAt = new Date(r.ends_at);
    if (r.kind === 'away') {
      away.push({
        id: r.item_id,
        personId: r.person_id,
        entityId: r.entity_id,
        startsAt,
        endsAt,
        // Another company's time away comes with no kind (`app.schedule_busy()`).
        kind: r.away_kind,
      });
      continue;
    }
    const known = visits.get(r.item_id);
    if (known) {
      if (!known.personIds.includes(r.person_id)) known.personIds.push(r.person_id);
    } else {
      visits.set(r.item_id, {
        id: r.item_id,
        entityId: r.entity_id,
        personIds: [r.person_id],
        startsAt,
        endsAt,
        point: pointOf(r.lat, r.lng),
      });
    }
  }
  return { visits: [...visits.values()], away };
}

/**
 * The conflicts with each other visit's project number and customer filled in, read under the
 * caller's own policies: a visit of the request's companies the caller reads names its project;
 * another company's visit stays unnamed (null), shown by its time alone.
 */
export async function nameConflictProjects(
  tx: RequestTx,
  conflicts: readonly ScheduleConflictDto[],
): Promise<ScheduleConflictDto[]> {
  const ids = [...new Set(conflicts.flatMap((c) => (c.slotId === null ? [] : [c.slotId])))];
  if (ids.length === 0) return [...conflicts];
  const s = schema.scheduleSlots;
  const p = schema.projects;
  const rows = await tx
    .select({ id: s.id, projectId: p.id, projectNo: p.projectNo })
    .from(s)
    .innerJoin(p, eq(p.id, s.projectId))
    .where(inArray(s.id, ids));
  const customers = await projectCustomers(
    tx,
    rows.map((r) => r.projectId),
  );
  const named = new Map(rows.map((r) => [r.id, r]));
  return conflicts.map((c) => {
    const other = c.slotId === null ? undefined : named.get(c.slotId);
    return {
      ...c,
      projectNo: other?.projectNo ?? null,
      customerName:
        other === undefined ? null : (customers.get(other.projectId)?.customerName ?? null),
    };
  });
}

/** The customer's name and the village of the projects named (`app.project_customers()`). */
export async function projectCustomers(
  tx: RequestTx,
  ids: readonly string[],
): Promise<Map<string, { customerName: string | null; village: string | null }>> {
  const found = new Map<string, { customerName: string | null; village: string | null }>();
  if (ids.length === 0) return found;
  const rows = (await tx.execute(
    sql`select project_id::text as project_id, account_name, village
          from app.project_customers(${`{${[...new Set(ids)].join(',')}}`}::uuid[])`,
  )) as unknown as { project_id: string; account_name: string | null; village: string | null }[];
  for (const r of rows)
    found.set(r.project_id, { customerName: r.account_name, village: r.village });
  return found;
}

/** A visit as the conflict check is asked about it. */
export interface VisitPlan {
  slotId: string;
  entityId: number;
  projectId: string;
  engineerId: string | null;
  crewId: string | null;
  startsAt: Date;
  endsAt: Date;
}

/**
 * Whoever is on a visit as it stands: its engineer, or its crew's members, whatever became of the
 * person or the crew since.
 */
export async function visitHolders(
  tx: RequestTx,
  visit: Pick<VisitPlan, 'engineerId' | 'crewId'>,
): Promise<string[]> {
  if (visit.engineerId !== null) return [visit.engineerId];
  return visit.crewId === null ? [] : crewMemberIds(tx, visit.crewId);
}

/**
 * The people a visit holds: its engineer, who works for the company and may sign in, or its crew's
 * members, whoever of them can go no more being a clash of the visit (`whoCannotGo()`).
 */
export async function visitPeople(
  tx: RequestTx,
  plan: Pick<VisitPlan, 'entityId' | 'engineerId' | 'crewId'>,
): Promise<string[]> {
  if (plan.engineerId !== null) {
    const why = (await peopleNotGoing(tx, plan.entityId, [plan.engineerId])).get(plan.engineerId);
    if (why !== undefined) {
      throw new DomainError('validation_failed', 'the engineer does not go for the company', {
        reason: why === 'left' ? 'schedule_slot_person_outside' : 'schedule_slot_person_no_sign_in',
      });
    }
    return [plan.engineerId];
  }
  if (plan.crewId !== null) return crewPeople(tx, plan.entityId, plan.crewId);
  throw new DomainError('validation_failed', 'a visit needs an engineer or a crew', {
    reason: 'slot_assignee_required',
  });
}

/**
 * The conflicts of a visit as planned for `people` (`findScheduleConflicts()`, the only place
 * they are named) and its travel from the visit before. The board's check calls it as it is; a
 * command holds the people first (`checkVisit()`) and passes `leave`, the approved leave the
 * schedule does not hold yet.
 */
export async function assessVisit(
  tx: RequestTx,
  plan: VisitPlan,
  people: readonly string[],
  leave: readonly AwayFact[] = [],
): Promise<{ conflicts: ScheduleConflictDto[]; travelMin: number | null }> {
  const point = (await sitePoints(tx, [plan.projectId])).get(plan.projectId) ?? null;
  const facts = await busyFacts(
    tx,
    people,
    new Date(plan.startsAt.getTime() - DAY_MS),
    new Date(plan.endsAt.getTime() + DAY_MS),
  );
  const slot: VisitFact = {
    id: plan.slotId,
    personIds: people,
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    point,
  };
  return {
    conflicts: await nameConflictProjects(tx, [
      ...whoCannotGo(people, await peopleNotGoing(tx, plan.entityId, people)),
      ...findScheduleConflicts(slot, facts.visits, [...facts.away, ...leave]),
    ]),
    travelMin: travelFromPrevious(slot, facts.visits),
  };
}

/**
 * Approved leave of a visit's people that meets it and is not on the schedule yet
 * (`app.leave_meeting_visit()`): the schedule holds the leave only of people who go on visits, and
 * this visit may be the first of somebody, whose leave its own event brings a moment later. Read
 * only as a visit or a crew is saved, by whoever saves it, so nobody can look up a person's leave
 * day by day with the board's check.
 */
export async function leaveMeeting(
  tx: RequestTx,
  plan: Pick<VisitPlan, 'entityId' | 'startsAt' | 'endsAt'>,
  people: readonly string[],
): Promise<AwayFact[]> {
  if (people.length === 0) return [];
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, away_kind
          from app.leave_meeting_visit(${plan.entityId}::smallint,
                                       ${`{${[...new Set(people)].join(',')}}`}::uuid[],
                                       ${plan.startsAt.toISOString()}::timestamptz,
                                       ${plan.endsAt.toISOString()}::timestamptz)`,
  )) as unknown as { person_id: string; away_kind: 'leave' | null }[];
  return rows.map((r) => ({
    id: null,
    personId: r.person_id,
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    kind: r.away_kind,
  }));
}

/**
 * The company's approved leave under way since before today, as the list of time away shows it: each
 * from today on (`app.leave_under_way()`). Its row, which holds the day the leave began, is read by
 * the person alone.
 */
export async function leaveUnderWay(tx: RequestTx, entityId: number): Promise<UnavailabilityDto[]> {
  const rows = (await tx.execute(
    sql`select away_id::text as id, person_id::text as person_id, starts_at, ends_at,
               created_by::text as created_by, created_at
          from app.leave_under_way(${entityId}::smallint)`,
  )) as unknown as {
    id: string;
    person_id: string;
    starts_at: Date | string;
    ends_at: Date | string;
    created_by: string;
    created_at: Date | string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    entityId,
    personId: r.person_id,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    kind: 'leave',
    note: null,
    approvedLeave: true,
    createdBy: r.created_by,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/**
 * The conflicts of a visit about to be saved and its travel from the visit before, with every
 * person on it held until the transaction ends. The engineer must be a person of the company and
 * the crew one still on the board. Leave is named whether or not the schedule holds it yet.
 */
export async function checkVisit(
  ctx: CommandContext,
  plan: VisitPlan,
): Promise<{ conflicts: ScheduleConflictDto[]; travelMin: number | null }> {
  await lockCrews(ctx.tx, [plan.crewId]);
  const people = await visitPeople(ctx.tx, plan);
  await lockPeople(ctx.tx, people);
  return assessVisit(ctx.tx, plan, people, await leaveMeeting(ctx.tx, plan, people));
}

/** A clash as whoever saves over it was shown it: the same facts are the same clash. */
const clashKey = (c: SeenClash): string =>
  [c.kind, c.personId, c.slotId, c.unavailabilityKind, c.neededMin, c.gapMin].join('|');

/**
 * Saving over conflicts (question 6 (a)): a person may, with a reason, which the visit keeps and
 * the audit trail records with the conflicts named; an agent never may, so the Orchestrator only
 * proposes free times. The reason covers the clashes the form had named (`seenClashes`): any other,
 * such as a visit a colleague booked meanwhile or leave the save alone finds, is named and asked
 * about again. Answers the reason to keep: null when there is no conflict.
 */
export function overrideFor(
  ctx: CommandContext,
  conflicts: readonly ScheduleConflictDto[],
  given: { overrideReason: string | null; seenClashes: readonly SeenClash[] },
  reason: 'schedule_conflict' | 'crew_schedule_conflict' = 'schedule_conflict',
): string | null {
  if (conflicts.length === 0) return null;
  const { overrideReason } = given;
  const seen = new Set(given.seenClashes.map(clashKey));
  const unseen = conflicts.some((c) => !seen.has(clashKey(c)));
  if (overrideReason !== null && isPerson(ctx.principal)) {
    if (!unseen) return overrideReason;
    throw new DomainError('conflict', 'the reason was given before every clash was named', {
      reason: `${reason}_unseen`,
      conflicts,
    });
  }
  throw new DomainError('conflict', 'the save clashes with another booking', {
    reason,
    conflicts,
  });
}

/** The conflicts as the audit trail keeps them: with ids and project numbers, never a customer. */
export const auditClashes = (conflicts: readonly ScheduleConflictDto[]) =>
  conflicts.map((c) => ({
    kind: c.kind,
    personId: c.personId,
    slotId: c.slotId,
    projectNo: c.projectNo,
    unavailabilityId: c.unavailabilityId,
    unavailabilityKind: c.unavailabilityKind,
    neededMin: c.neededMin,
    gapMin: c.gapMin,
  }));

/** What the audit row records of a visit's time and conflicts. */
export function slotAudit(row: SlotRow, conflicts: readonly ScheduleConflictDto[] = []) {
  return {
    slotState: row.state,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    travelMin: row.travelMin,
    engineerId: row.engineerId,
    crewId: row.crewId,
    overrideReason: conflicts.length === 0 ? null : row.overrideReason,
    conflicts: auditClashes(conflicts),
  };
}
