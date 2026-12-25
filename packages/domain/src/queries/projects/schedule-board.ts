import {
  AGENT_PRINCIPAL_IDS,
  CheckVisitInput,
  CrewsDto,
  DomainError,
  ScheduleBoardDto,
  ScheduleBoardInput,
  ScheduleCompanyInput,
  ScheduleQueueDto,
  ScheduleQueueInput,
  SlotSuggestionsDto,
  SUBSIDY_VISIT_STAGES,
  SubsidyVisitStageSchema,
  SuggestSlotsInput,
  UnavailabilityListDto,
  VisitCheckDto,
  type BoardSlotDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import {
  assessVisit,
  busyFacts,
  leaveUnderWay,
  nameConflictProjects,
  sitePoints,
  visitPeople,
} from '../../commands/projects/schedule-shared';
import {
  findScheduleConflicts,
  istMidnight,
  suggestSlots,
  type VisitFact,
} from '../../projects/schedule';
import { parseQueryInput } from '../parse-input';

/**
 * The reads of `/projects/schedule` (J5, docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04),
 * for the company's schedulers (`projects.schedule.write`): the board of a day or a week by
 * engineer or crew with each visit's conflicts as they stand, the steps waiting for a visit, the
 * crews, the time away, a planned visit's conflicts and the slot finder's free times. Conflicts are
 * named by `findScheduleConflicts()` alone, as the commands name them.
 */

type ScheduleReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The longest visit (`SCHEDULE_SLOT_MAX_HOURS`): a visit seen in a window starts at most this early. */
export const LONGEST_VISIT_MS = 12 * HOUR_MS;
/** The board's most visits; 30 engineers × 7 days × 6 visits is 1,260. */
const BOARD_SLOTS_MAX = 2_000;
/** The most people whose busy times the board's conflict marks read (`app.schedule_busy()`). */
const BOARD_PEOPLE_MAX = 200;
/** The most lines of the list of time away. */
const TIME_AWAY_MAX = 200;
/** The role the board's engineer rows are made of, besides anyone with a visit that week. */
const ENGINEER_ROLE = 'field_engineer';

function requireScheduler(ctx: ScheduleReadContext, entityId: number): void {
  checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const uuidList = (ids: readonly string[]) => `{${[...new Set(ids)].join(',')}}`;

/** The customer's name and the village of the projects named (`app.project_customers()`). */
async function projectCustomers(
  tx: ScheduleReadContext['tx'],
  ids: readonly string[],
): Promise<Map<string, { customerName: string | null; village: string | null }>> {
  const found = new Map<string, { customerName: string | null; village: string | null }>();
  if (ids.length === 0) return found;
  const rows = (await tx.execute(
    sql`select project_id::text as project_id, account_name, village
          from app.project_customers(${uuidList(ids)}::uuid[])`,
  )) as unknown as { project_id: string; account_name: string | null; village: string | null }[];
  for (const r of rows)
    found.set(r.project_id, { customerName: r.account_name, village: r.village });
  return found;
}

/** The company's engineers: its people whose role there is Field Engineer, by name. */
function engineersQuery(ctx: ScheduleReadContext, entityId: number) {
  const r = schema.userEntityRoles;
  const who = schema.principals;
  return ctx.tx
    .selectDistinct({ id: who.id, name: who.displayName })
    .from(r)
    .innerJoin(schema.roles, eq(schema.roles.id, r.roleId))
    .innerJoin(who, eq(who.id, r.userId))
    .where(and(eq(r.entityId, entityId), eq(schema.roles.key, ENGINEER_ROLE)))
    .orderBy(asc(who.displayName), asc(who.id))
    .limit(200);
}

/** The board's visits not cancelled that overlap `[from, to)`, by start (`schedule_slots_entity_starts_idx`). */
export function boardSlotsQuery(ctx: ScheduleReadContext, entityId: number, from: Date, to: Date) {
  const s = schema.scheduleSlots;
  const p = schema.projects;
  const m = schema.projectMilestones;
  return ctx.tx
    .select({
      id: s.id,
      projectId: s.projectId,
      milestoneId: s.milestoneId,
      subsidyStage: s.subsidyStage,
      projectNo: p.projectNo,
      // One of the two is always there (`schedule_slots_purpose_check`).
      stepKey: sql<string>`coalesce(${m.key}, ${s.subsidyStage})`,
      stepTitle: m.title,
      engineerId: s.engineerId,
      crewId: s.crewId,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      state: s.state,
      travelMin: s.travelMin,
      overrideReason: s.overrideReason,
      proposedBy: s.proposedBy,
    })
    .from(s)
    .innerJoin(p, eq(p.id, s.projectId))
    .leftJoin(m, eq(m.id, s.milestoneId))
    .where(
      and(
        eq(s.entityId, entityId),
        gte(s.startsAt, new Date(from.getTime() - LONGEST_VISIT_MS)),
        lt(s.startsAt, to),
        gt(s.endsAt, from),
        ne(s.state, 'cancelled'),
      ),
    )
    .orderBy(asc(s.startsAt), asc(s.id))
    .limit(BOARD_SLOTS_MAX);
}

/** The company's crews still on the board, with their members. */
async function crewsOf(
  ctx: ScheduleReadContext,
  entityId: number,
  also: readonly string[] = [],
): Promise<
  { id: string; name: string; leadId: string; archivedAt: Date | null; memberIds: string[] }[]
> {
  const c = schema.crews;
  const crews = await ctx.tx
    .select({ id: c.id, name: c.name, leadId: c.leadId, archivedAt: c.archivedAt })
    .from(c)
    .where(
      and(
        eq(c.entityId, entityId),
        also.length === 0
          ? isNull(c.archivedAt)
          : or(isNull(c.archivedAt), inArray(c.id, [...also])),
      ),
    )
    .orderBy(asc(c.name), asc(c.id))
    .limit(200);
  if (crews.length === 0) return [];
  const m = schema.crewMembers;
  const members = await ctx.tx
    .select({ crewId: m.crewId, personId: m.personId })
    .from(m)
    .where(
      inArray(
        m.crewId,
        crews.map((x) => x.id),
      ),
    )
    .orderBy(asc(m.personId));
  return crews.map((x) => ({
    ...x,
    memberIds: members.filter((y) => y.crewId === x.id).map((y) => y.personId),
  }));
}

/** The names of the people named, by id. */
async function namesOf(
  ctx: ScheduleReadContext,
  ids: readonly string[],
): Promise<{ id: string; name: string }[]> {
  if (ids.length === 0) return [];
  const who = schema.principals;
  return ctx.tx
    .select({ id: who.id, name: who.displayName })
    .from(who)
    .where(inArray(who.id, [...new Set(ids)]))
    .orderBy(asc(who.displayName), asc(who.id));
}

/**
 * The board: one day or a week of one company, its rows (each Field Engineer of the company and
 * anyone else with a visit then, or each crew), the visits with their project, step, customer
 * and place, each with its conflicts as they stand now, and the people's time away.
 */
export async function scheduleBoard(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<ScheduleBoardDto> {
  const input = parseQueryInput(ScheduleBoardInput, rawInput, 'projects.schedule.board');
  requireScheduler(ctx, input.entityId);
  const from = istMidnight(input.firstDay);
  const to = new Date(from.getTime() + input.days * DAY_MS);
  const slots = await boardSlotsQuery(ctx, input.entityId, from, to);
  const crews = await crewsOf(
    ctx,
    input.entityId,
    slots.flatMap((s) => (s.crewId === null ? [] : [s.crewId])),
  );
  const crewMembers = new Map(crews.map((c) => [c.id, c.memberIds]));
  const engineers = await engineersQuery(ctx, input.entityId);
  const visitEngineers = slots.flatMap((s) => (s.engineerId === null ? [] : [s.engineerId]));
  const known = new Set(engineers.map((e) => e.id));
  const extra = await namesOf(
    ctx,
    visitEngineers.filter((id) => !known.has(id)),
  );
  const engineerRows = [...engineers, ...extra];
  const rows =
    input.view === 'engineer'
      ? engineerRows.map((e) => ({
          id: e.id,
          kind: 'engineer' as const,
          name: e.name,
          memberIds: [],
        }))
      : crews.map((c) => ({
          id: c.id,
          kind: 'crew' as const,
          name: c.name,
          memberIds: c.memberIds,
        }));
  const peopleOf = (s: { engineerId: string | null; crewId: string | null }) =>
    s.engineerId !== null ? [s.engineerId] : (crewMembers.get(s.crewId ?? '') ?? []);
  const allPeople = [
    ...new Set([
      ...engineerRows.map((e) => e.id),
      ...crews.flatMap((c) => c.memberIds),
      ...slots.flatMap(peopleOf),
    ]),
  ];
  const peopleCount = allPeople.length;
  const everyone = allPeople.slice(0, BOARD_PEOPLE_MAX);
  const facts = await busyFacts(
    ctx.tx,
    everyone,
    new Date(from.getTime() - DAY_MS),
    new Date(to.getTime() + DAY_MS),
  );
  const projectIds = [...new Set(slots.map((s) => s.projectId))];
  const [points, customers] = await Promise.all([
    sitePoints(ctx.tx, projectIds),
    projectCustomers(ctx.tx, projectIds),
  ]);
  const boardSlots: BoardSlotDto[] = slots.map((s) => {
    const point = points.get(s.projectId) ?? null;
    const visit: VisitFact = {
      id: s.id,
      personIds: peopleOf(s),
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      point,
    };
    const customer = customers.get(s.projectId);
    const { proposedBy, ...shown } = s;
    return {
      ...shown,
      subsidyStage: SubsidyVisitStageSchema.nullable().parse(shown.subsidyStage),
      byAssistant: proposedBy === AGENT_PRINCIPAL_IDS['agent:concierge'],
      byOrchestrator: proposedBy === AGENT_PRINCIPAL_IDS['agent:orchestrator'],
      state: s.state as BoardSlotDto['state'],
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      customerName: customer?.customerName ?? null,
      village: customer?.village ?? null,
      conflicts: findScheduleConflicts(visit, facts.visits, facts.away),
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
    };
  });
  // Each clash names the other visit's project, in one read for the whole board.
  const named = await nameConflictProjects(
    ctx.tx,
    boardSlots.flatMap((b) => b.conflicts),
  );
  let at = 0;
  for (const b of boardSlots) {
    b.conflicts = named.slice(at, at + b.conflicts.length);
    at += b.conflicts.length;
  }
  const people = await namesOf(ctx, [...crews.flatMap((c) => c.memberIds), ...visitEngineers]);
  return ScheduleBoardDto.parse({
    firstDay: input.firstDay,
    days: input.days,
    view: input.view,
    rows,
    slots: boardSlots,
    away: facts.away
      .filter((a) => a.startsAt.getTime() < to.getTime() && a.endsAt.getTime() > from.getTime())
      .map((a) => ({
        id: a.id,
        personId: a.personId,
        startsAt: a.startsAt.toISOString(),
        endsAt: a.endsAt.toISOString(),
        kind: a.kind,
        ownCompany: a.entityId === input.entityId,
      })),
    people,
    crewMembers: crews.map((c) => ({ crewId: c.id, memberIds: c.memberIds })),
    truncated: slots.length >= BOARD_SLOTS_MAX || peopleCount > BOARD_PEOPLE_MAX,
  });
}

/**
 * The steps waiting for a visit: for each project of the company in progress, its current step
 * (the first open one) when no visit to it is booked or proposed; and each PM Surya Ghar project
 * at a stage with work at the site when no visit for that stage is. The longest unchanged first.
 */
export function scheduleQueueQuery(entityId: number) {
  return sql`
    select p.id::text as project_id, p.project_no, p.updated_at as waiting_since,
           m.id::text as milestone_id, null::text as subsidy_stage, m.key, m.title
      from projects p
      join lateral (select pm.id, pm.key, pm.title from project_milestones pm
                     where pm.project_id = p.id and pm.state = 'open'
                     order by pm.position limit 1) m on true
     where p.entity_id = ${entityId} and p.state = 'active'
       and not exists (select 1 from schedule_slots s
                        where s.milestone_id = m.id and s.state <> 'cancelled')
    union all
    select p.id::text, p.project_no, a.state_changed_at, null, a.state, a.state, null
      from subsidy_applications a
      join projects p on p.id = a.project_id
     where a.entity_id = ${entityId} and p.state = 'active'
       and a.state in (${sql.join(
         SUBSIDY_VISIT_STAGES.map((stage) => sql`${stage}`),
         sql`, `,
       )})
       and not exists (select 1 from schedule_slots s
                        where s.project_id = p.id and s.subsidy_stage = a.state
                          and s.state <> 'cancelled')
     order by waiting_since, project_id
     limit 100`;
}

export async function scheduleQueue(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<ScheduleQueueDto> {
  const input = parseQueryInput(ScheduleQueueInput, rawInput, 'projects.schedule.queue');
  requireScheduler(ctx, input.entityId);
  const rows = (await ctx.tx.execute(scheduleQueueQuery(input.entityId))) as unknown as {
    project_id: string;
    project_no: string;
    waiting_since: Date | string;
    milestone_id: string | null;
    subsidy_stage: string | null;
    key: string;
    title: string | null;
  }[];
  const customers = await projectCustomers(
    ctx.tx,
    rows.map((r) => r.project_id),
  );
  return ScheduleQueueDto.parse({
    items: rows.map((r) => ({
      projectId: r.project_id,
      projectNo: r.project_no,
      milestoneId: r.milestone_id,
      subsidyStage: r.subsidy_stage,
      stepKey: r.key,
      stepTitle: r.title,
      customerName: customers.get(r.project_id)?.customerName ?? null,
      village: customers.get(r.project_id)?.village ?? null,
      waitingSince: new Date(r.waiting_since).toISOString(),
    })),
  });
}

/** The company's crews still on the board, by name. */
export async function listCrews(ctx: ScheduleReadContext, rawInput: unknown): Promise<CrewsDto> {
  const input = parseQueryInput(ScheduleCompanyInput, rawInput, 'projects.crews.list');
  requireScheduler(ctx, input.entityId);
  const crews = await crewsOf(ctx, input.entityId);
  return CrewsDto.parse({
    crews: crews.map((c) => ({
      id: c.id,
      entityId: input.entityId,
      name: c.name,
      leadId: c.leadId,
      memberIds: c.memberIds,
      archivedAt: c.archivedAt?.toISOString() ?? null,
    })),
  });
}

/**
 * The company's time away not yet over, soonest first. Whoever books visits is told approved leave
 * from today on, never the days of it gone by: row security shows them no row of leave that began
 * before today, and `leaveUnderWay()` answers it as if it began today.
 */
export async function listUnavailability(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<UnavailabilityListDto> {
  const input = parseQueryInput(ScheduleCompanyInput, rawInput, 'projects.unavailability.list');
  requireScheduler(ctx, input.entityId);
  const underWay = await leaveUnderWay(ctx.tx, input.entityId);
  const u = schema.unavailability;
  const rows = await ctx.tx
    .select()
    .from(u)
    .where(
      and(
        eq(u.entityId, input.entityId),
        gt(u.endsAt, sql`now()`),
        // A scheduler reads the row of their own leave as it stands: it too is listed from today.
        or(isNull(u.leaveRequestId), gte(u.startsAt, sql`app.start_of_today()`)),
      ),
    )
    .orderBy(asc(u.startsAt), asc(u.id))
    .limit(TIME_AWAY_MAX);
  const recorded = rows.map((r) => ({
    id: r.id,
    entityId: r.entityId,
    personId: r.personId,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    kind: r.kind,
    note: r.note,
    approvedLeave: r.leaveRequestId !== null,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
  }));
  return UnavailabilityListDto.parse({
    items: [...underWay, ...recorded]
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
      .slice(0, TIME_AWAY_MAX),
  });
}

/** A planned visit's conflicts and travel, before a person saves it. */
export async function checkScheduleVisit(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<VisitCheckDto> {
  const input = parseQueryInput(CheckVisitInput, rawInput, 'projects.slot.check');
  requireScheduler(ctx, input.entityId);
  const plan = {
    // A new visit is checked under an id no visit has.
    slotId: input.slotId ?? '00000000-0000-0000-0000-000000000000',
    entityId: input.entityId,
    projectId: input.projectId,
    engineerId: input.engineerId,
    crewId: input.crewId,
    startsAt: new Date(input.startsAt),
    endsAt: new Date(input.endsAt),
  };
  const people = await visitPeople(ctx.tx, plan);
  return VisitCheckDto.parse(await assessVisit(ctx.tx, plan, people));
}

/**
 * Free times for a project's visit from the slot finder (`suggestSlots()`), for the company's
 * Field Engineers, from now on, over up to a week.
 */
export async function suggestScheduleSlots(
  ctx: ScheduleReadContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SlotSuggestionsDto> {
  const input = parseQueryInput(SuggestSlotsInput, rawInput, 'projects.slot.suggest');
  requireScheduler(ctx, input.entityId);
  const engineers = (await engineersQuery(ctx, input.entityId)).map((e) => e.id);
  const from = istMidnight(input.firstDay);
  const to = new Date(from.getTime() + input.days * DAY_MS);
  const [facts, points] = await Promise.all([
    busyFacts(
      ctx.tx,
      engineers,
      new Date(from.getTime() - DAY_MS),
      new Date(to.getTime() + DAY_MS),
    ),
    sitePoints(ctx.tx, [input.projectId]),
  ]);
  if (!points.has(input.projectId)) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  const found = suggestSlots(
    { point: points.get(input.projectId) ?? null, durationMin: input.durationMin },
    { firstDay: input.firstDay, days: input.days },
    engineers,
    facts,
    { notBefore: now, limit: 10 },
  );
  return SlotSuggestionsDto.parse({
    suggestions: found.map((f) => ({
      engineerId: f.engineerId,
      startsAt: f.startsAt.toISOString(),
      endsAt: f.endsAt.toISOString(),
      travelMin: f.travelMin,
    })),
  });
}
