import {
  AGENT_PRINCIPAL_IDS,
  CheckVisitInput,
  CrewsDto,
  DomainError,
  FindVisitProjectsInput,
  hasGrant,
  ScheduleBoardDto,
  ScheduleBoardInput,
  ScheduleCompanyInput,
  ScheduleCountsDto,
  ScheduleQueueDto,
  ScheduleQueueInput,
  ScheduleVisitDto,
  ScheduleVisitInput,
  SlotSuggestionsDto,
  SUBSIDY_VISIT_STAGES,
  SubsidyVisitStageSchema,
  SuggestSlotsInput,
  UnavailabilityListDto,
  VisitCheckDto,
  VISIT_MOVE_DAYS,
  VISITS_WITHOUT_PERSON_MAX,
  VisitsWithoutPersonDto,
  VisitsWithoutPersonInput,
  type BoardAwayDto,
  type BoardSlotDto,
  type ScheduleConflictDto,
  VisitProjectsDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import {
  and,
  asc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { namedHolidaysBetween } from '../../hr/calendar';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { checkPermission } from '../../command/run-command';
import {
  assessVisit,
  leaveUnderWay,
  nameConflictProjects,
  projectCustomers,
  sitePoints,
  subsidyVisitOpen,
  visitPeople,
} from '../../commands/projects/schedule-shared';
import {
  comingFacts,
  notFree,
  peopleNotGoing,
  visitsWithoutPerson,
  type ComingFacts,
} from '../../projects/can-come';
import {
  addDays,
  findScheduleConflicts,
  firstFreeTime,
  istDay,
  istMidnight,
  offTheProject,
  suggestSlots,
  whoCannotGo,
  type GeoPoint,
  type VisitFact,
} from '../../projects/schedule';
import { istDaysBetween } from '../../projects/sla';
import { DISPATCH_STEP } from '../../projects/waiting';
import { NAME_SIMILARITY } from '../name-match';
import { parseQueryInput } from '../parse-input';
import { matchesBySimilarity } from '../search-text';
import { BOARD_SEARCH_LIMIT } from './project-facts';

/**
 * The reads of `/projects/schedule` (J5, docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04),
 * for the company's schedulers (`projects.schedule.write`): the board of a day or a week by
 * engineer or crew with each visit's conflicts as they stand, the steps waiting for a visit, the
 * crews, the time away, a planned visit's conflicts and the slot finder's free times. Conflicts are
 * named by `findScheduleConflicts()` alone, as the commands name them.
 */

type ScheduleReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const MINUTE_MS = 60_000;
const QUARTER_MS = 15 * MINUTE_MS;
const HOUR_MS = 4 * QUARTER_MS;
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

/** The next quarter of an hour: no free time is offered at 14:07 and 32 seconds. */
const nextQuarter = (at: Date) => new Date(Math.ceil(at.getTime() / QUARTER_MS) * QUARTER_MS);

const uuidList = (ids: readonly string[]) => `{${[...new Set(ids)].join(',')}}`;

/** The company's Field Engineers who can go on a visit now, by name. */
async function engineersOf(
  ctx: ScheduleReadContext,
  entityId: number,
): Promise<{ id: string; name: string }[]> {
  const r = schema.userEntityRoles;
  const who = schema.principals;
  const engineers = await ctx.tx
    .selectDistinct({ id: who.id, name: who.displayName })
    .from(r)
    .innerJoin(schema.roles, eq(schema.roles.id, r.roleId))
    .innerJoin(who, eq(who.id, r.userId))
    .where(and(eq(r.entityId, entityId), eq(schema.roles.key, ENGINEER_ROLE)))
    .orderBy(asc(who.displayName), asc(who.id))
    .limit(200);
  const gone = await peopleNotGoing(
    ctx.tx,
    entityId,
    engineers.map((e) => e.id),
  );
  return engineers.filter((e) => !gone.has(e.id));
}

/** What every read of a visit selects, joined with its project and its step. */
const VISIT_COLUMNS = {
  id: schema.scheduleSlots.id,
  projectId: schema.scheduleSlots.projectId,
  milestoneId: schema.scheduleSlots.milestoneId,
  subsidyStage: schema.scheduleSlots.subsidyStage,
  projectNo: schema.projects.projectNo,
  // One of the two is always there (`schedule_slots_purpose_check`).
  stepKey: sql<string>`coalesce(${schema.projectMilestones.key}, ${schema.scheduleSlots.subsidyStage})`,
  stepTitle: schema.projectMilestones.title,
  engineerId: schema.scheduleSlots.engineerId,
  crewId: schema.scheduleSlots.crewId,
  startsAt: schema.scheduleSlots.startsAt,
  endsAt: schema.scheduleSlots.endsAt,
  state: schema.scheduleSlots.state,
  travelMin: schema.scheduleSlots.travelMin,
  overrideReason: schema.scheduleSlots.overrideReason,
  proposedBy: schema.scheduleSlots.proposedBy,
};

/** The board's visits not cancelled that overlap `[from, to)`, by start (`schedule_slots_entity_starts_idx`). */
export function boardSlotsQuery(ctx: ScheduleReadContext, entityId: number, from: Date, to: Date) {
  const s = schema.scheduleSlots;
  const p = schema.projects;
  const m = schema.projectMilestones;
  return ctx.tx
    .select(VISIT_COLUMNS)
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

/** The people's time away, and leave they asked for, as the board and a visit's page show it. */
const boardAway = (facts: ComingFacts, entityId: number, from: Date, to: Date): BoardAwayDto[] =>
  [
    ...facts.away.map((a) => ({ ...a, ownCompany: a.entityId === entityId, asked: false })),
    // Of which company it is said no more than its kind.
    ...facts.asked.map((a) => ({ ...a, ownCompany: false, asked: true })),
  ]
    .filter((a) => a.startsAt < to && a.endsAt > from)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(({ id, personId, startsAt, endsAt, kind, ownCompany, asked }) => ({
      id,
      personId,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      kind,
      ownCompany,
      asked,
    }));

type VisitRow = Awaited<ReturnType<typeof boardSlotsQuery>>[number];

/** A visit as the board and its own page show it. */
function boardSlot(
  s: VisitRow,
  customer: { customerName: string | null; village: string | null } | undefined,
  point: GeoPoint | null,
  conflicts: ScheduleConflictDto[],
): BoardSlotDto {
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
    conflicts,
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
  };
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

/** Whether a visit is still to take place, so that somebody has to be able to go on it. */
const toCome = (visit: { state: string; endsAt: Date }, now: Date) =>
  (visit.state === 'proposed' || visit.state === 'confirmed') && visit.endsAt > now;

/**
 * The board: one day or a week of one company, its rows (each Field Engineer of the company and
 * anyone else with a visit then, their crew's too, or each crew; those with a visit first, then by
 * name), the visits with their project, step, customer and place, each with its conflicts as they
 * stand now, the people's time away, the hours they are on a visit of another company, which are
 * told alone, and the company's holidays.
 */
export async function scheduleBoard(
  ctx: ScheduleReadContext,
  rawInput: unknown,
  now: Date = new Date(),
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
  const engineers = await engineersOf(ctx, input.entityId);
  const visitEngineers = slots.flatMap((s) => (s.engineerId === null ? [] : [s.engineerId]));
  const goes = slots.flatMap((s) =>
    s.engineerId === null ? (crewMembers.get(s.crewId ?? '') ?? []) : [s.engineerId],
  );
  const known = new Set(engineers.map((e) => e.id));
  const extra = await namesOf(
    ctx,
    goes.filter((id) => !known.has(id)),
  );
  const engineerRows = [...engineers, ...extra].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const visited = new Set([
    ...goes,
    ...slots.flatMap((s) => (s.crewId === null ? [] : [s.crewId])),
  ]);
  const byName =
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
  // Whoever goes anywhere comes first, so that the day is read from the top.
  const rows = [
    ...byName.filter((row) => visited.has(row.id)),
    ...byName.filter((row) => !visited.has(row.id)),
  ];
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
  const facts = await comingFacts(
    ctx.tx,
    input.entityId,
    everyone,
    new Date(from.getTime() - DAY_MS),
    new Date(to.getTime() + DAY_MS),
  );
  const projectIds = [...new Set(slots.map((s) => s.projectId))];
  const [points, customers, without, holidays] = await Promise.all([
    sitePoints(ctx.tx, projectIds),
    projectCustomers(ctx.tx, projectIds),
    visitsWithoutPerson(ctx.tx, input.entityId),
    namedHolidaysBetween(
      ctx.tx,
      input.entityId,
      input.firstDay,
      addDays(input.firstDay, input.days - 1),
    ),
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
    const found = [
      ...(toCome(s, now) ? whoCannotGo(visit, facts.gone) : []),
      ...findScheduleConflicts(visit, facts.visits, [...facts.away, ...facts.asked]),
    ];
    return boardSlot(s, customers.get(s.projectId), point, [
      ...offTheProject(visit, found, without.has),
      ...found,
    ]);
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
    away: boardAway(facts, input.entityId, from, to),
    busy: facts.visits
      .filter((v) => v.entityId !== input.entityId && v.startsAt < to && v.endsAt > from)
      .flatMap((v) =>
        v.personIds.map((personId) => ({
          personId,
          startsAt: v.startsAt.toISOString(),
          endsAt: v.endsAt.toISOString(),
        })),
      ),
    holidays,
    people,
    crewMembers: crews.map((c) => ({ crewId: c.id, name: c.name, memberIds: c.memberIds })),
    truncated: slots.length >= BOARD_SLOTS_MAX || peopleCount > BOARD_PEOPLE_MAX,
  });
}

/**
 * The steps waiting for a visit, as the one rule of what a project waits for says
 * (`projects/waiting.ts`): for each project in progress, its current step (the first open one, unless
 * it is the dispatch, which waits for the goods) with no visit to it; and each PM Surya Ghar project
 * at a stage with work at the site with no visit for that stage. A visit is one done or confirmed, or
 * a time kept that has not gone by. Since when: the step's own clock (`stepClock()`), or the day the
 * stage was reached.
 */
function waitingSteps(entityIds: readonly number[]): SQL {
  const companies = sql`any(${`{${entityIds.join(',')}}`}::smallint[])`;
  const stands = sql`s.state <> 'cancelled' and not (s.state = 'proposed' and s.ends_at <= now())`;
  return sql`
    select p.entity_id, p.id::text as project_id, p.project_no,
           greatest(p.created_at, p.state_changed_at, m.last_done_at) as waiting_since,
           m.id::text as milestone_id, null::text as subsidy_stage, m.key, m.title
      from projects p
      join lateral (select pm.id, pm.key, pm.title,
                           (select max(d.done_at) from project_milestones d
                             where d.project_id = p.id and d.state = 'done') as last_done_at
                      from project_milestones pm
                     where pm.project_id = p.id and pm.state = 'open'
                     order by pm.position limit 1) m on m.key <> ${DISPATCH_STEP}
     where p.entity_id = ${companies} and p.state = 'active'
       and not exists (select 1 from schedule_slots s where s.milestone_id = m.id and ${stands})
    union all
    select p.entity_id, p.id::text, p.project_no, a.state_changed_at, null, a.state, a.state, null
      from subsidy_applications a
      join projects p on p.id = a.project_id
     where a.entity_id = ${companies} and p.state = 'active'
       and a.state in (${sql.join(
         SUBSIDY_VISIT_STAGES.map((stage) => sql`${stage}`),
         sql`, `,
       )})
       and not exists (select 1 from schedule_slots s
                        where s.project_id = p.id and s.subsidy_stage = a.state and ${stands})`;
}

/** The steps waiting for a visit in one company, the longest waiting first. */
export function scheduleQueueQuery(entityId: number): SQL {
  return sql`${waitingSteps([entityId])} order by waiting_since, project_id limit 100`;
}

/** The most projects the finder of a booking offers; a longer list is narrowed by typing more. */
const FOUND_PROJECTS_MAX = 8;

/** The projects going on in one company that match the typed text, the best match first. */
export function visitProjectsQuery(entityId: number, q: string): SQL {
  const similarity = matchesBySimilarity(q) ? NAME_SIMILARITY : null;
  return sql`
    select p.id::text as id, p.project_no
      from app.project_search_ids(${q}::text, ${similarity}::real, ${BOARD_SEARCH_LIMIT}::integer)
             with ordinality as found(id, n)
      join projects p on p.id = found.id
     where p.entity_id = ${entityId} and p.state = 'active'
     order by found.n
     limit ${FOUND_PROJECTS_MAX}`;
}

/** Whom a visit can be booked for, by the customer, the village or the project's number. */
export async function findVisitProjects(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<VisitProjectsDto> {
  const input = parseQueryInput(FindVisitProjectsInput, rawInput, 'projects.schedule.find');
  requireScheduler(ctx, input.entityId);
  // As the list of what waits: row security shows a project only to whoever reads it.
  if (!hasGrant(ctx.principal.permissions, 'projects.read', 'own')) {
    return { projects: [] };
  }
  const rows = (await ctx.tx.execute(visitProjectsQuery(input.entityId, input.q))) as unknown as {
    id: string;
    project_no: string;
  }[];
  const customers = await projectCustomers(
    ctx.tx,
    rows.map((r) => r.id),
  );
  return VisitProjectsDto.parse({
    projects: rows.map((r) => ({
      id: r.id,
      projectNo: r.project_no,
      customerName: customers.get(r.id)?.customerName ?? null,
      village: customers.get(r.id)?.village ?? null,
    })),
  });
}

/**
 * How much waits in each company of the request: the same steps counted, the times away not over
 * yet, approved leave under way among them, and the crews on the board. Unexecuted, so its plan can be read.
 */
export function scheduleCountsQuery(entityIds: readonly number[]): SQL {
  return sql`
    with waits as (select w.entity_id, count(*)::int as n from (${waitingSteps(entityIds)}) w
                    group by w.entity_id)
    select e.id as entity_id,
           coalesce((select w.n from waits w where w.entity_id = e.id), 0) as waiting,
           (select count(*)::int from unavailability u
             where u.entity_id = e.id and u.ends_at > now()
               -- The longest time away is 90 days, so the index by start finds it.
               and u.starts_at > now() - interval '91 days'
               -- Leave is counted from today on, as listUnavailability() lists it.
               and (u.leave_request_id is null or u.starts_at >= app.start_of_today()))
             + (select count(*)::int from app.leave_under_way(e.id)) as away,
           (select count(*)::int from crews c
             where c.entity_id = e.id and c.archived_at is null) as crews
      from unnest(${`{${entityIds.join(',')}}`}::smallint[]) as e(id)
     order by e.id`;
}

/**
 * The counts of the row that picks a company, for whoever books its visits: every company of the
 * request, those with nothing waiting among them.
 */
export async function scheduleCounts(ctx: ScheduleReadContext): Promise<ScheduleCountsDto> {
  checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  const rows = (await ctx.tx.execute(scheduleCountsQuery(ctx.entityIds))) as unknown as {
    entity_id: number;
    waiting: number;
    away: number;
    crews: number;
  }[];
  return ScheduleCountsDto.parse({
    companies: rows.map((r) => ({
      entityId: r.entity_id,
      waiting: r.waiting,
      away: r.away,
      crews: r.crews,
    })),
  });
}

export async function scheduleQueue(
  ctx: ScheduleReadContext,
  rawInput: unknown,
  now = new Date(),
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
  const daysWaited = (since: Date | string) => Math.max(0, istDaysBetween(new Date(since), now));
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
      daysWaited: daysWaited(r.waiting_since),
      late:
        r.milestone_id !== null &&
        daysWaited(r.waiting_since) > AGENT_DEFAULTS.orchestrator.stepSlaDays,
    })),
  });
}

/** The visits of these crews kept or confirmed and not over yet. */
const crewVisitsToCome = (entityId: number, crewIds: readonly string[]) => {
  const s = schema.scheduleSlots;
  return and(
    eq(s.entityId, entityId),
    sql`${s.crewId} = any(${uuidList(crewIds)}::uuid[])`,
    // Said beside the states, so that the partial index of visits not cancelled is used.
    ne(s.state, 'cancelled'),
    inArray(s.state, ['proposed', 'confirmed']),
    sql`${s.startsAt} > now() - interval '12 hours'`,
    sql`${s.endsAt} > now()`,
  );
};

/**
 * Each crew's next visit kept or confirmed and not over yet (`schedule_slots_crew_starts_idx`; a
 * visit lasts at most 12 hours). Unexecuted, so its plan can be read.
 */
export function crewNextVisitsQuery(
  ctx: ScheduleReadContext,
  entityId: number,
  crewIds: readonly string[],
) {
  const s = schema.scheduleSlots;
  const p = schema.projects;
  return ctx.tx
    .selectDistinctOn([s.crewId], {
      id: s.id,
      crewId: s.crewId,
      projectId: s.projectId,
      projectNo: p.projectNo,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      state: s.state,
    })
    .from(s)
    .innerJoin(p, eq(p.id, s.projectId))
    .where(crewVisitsToCome(entityId, crewIds))
    .orderBy(asc(s.crewId), asc(s.startsAt), asc(s.id));
}

/** How many visits kept or confirmed and not over yet each crew has, by the same index. */
export function crewVisitCountsQuery(
  ctx: ScheduleReadContext,
  entityId: number,
  crewIds: readonly string[],
) {
  const s = schema.scheduleSlots;
  return ctx.tx
    .select({ crewId: s.crewId, visits: sql<number>`count(*)::int` })
    .from(s)
    .where(crewVisitsToCome(entityId, crewIds))
    .groupBy(s.crewId);
}

/** The company's crews still on the board, by name, each with its next visit. */
export async function listCrews(ctx: ScheduleReadContext, rawInput: unknown): Promise<CrewsDto> {
  const input = parseQueryInput(ScheduleCompanyInput, rawInput, 'projects.crews.list');
  requireScheduler(ctx, input.entityId);
  const crews = await crewsOf(ctx, input.entityId);
  const crewIds = crews.map((c) => c.id);
  const visits = crews.length === 0 ? [] : await crewNextVisitsQuery(ctx, input.entityId, crewIds);
  const counted =
    visits.length === 0 ? [] : await crewVisitCountsQuery(ctx, input.entityId, crewIds);
  const counts = new Map(counted.map((c) => [c.crewId, c.visits]));
  const memberIds = [...new Set(crews.flatMap((c) => c.memberIds))];
  const names = new Map((await namesOf(ctx, memberIds)).map((p) => [p.id, p.name]));
  const gone = await peopleNotGoing(ctx.tx, input.entityId, memberIds);
  const customers = await projectCustomers(
    ctx.tx,
    visits.map((v) => v.projectId),
  );
  const next = new Map(
    visits.map((v) => [
      v.crewId,
      {
        id: v.id,
        startsAt: v.startsAt.toISOString(),
        endsAt: v.endsAt.toISOString(),
        state: v.state,
        projectNo: v.projectNo,
        customerName: customers.get(v.projectId)?.customerName ?? null,
        village: customers.get(v.projectId)?.village ?? null,
      },
    ]),
  );
  return CrewsDto.parse({
    crews: crews.map((c) => ({
      id: c.id,
      entityId: input.entityId,
      name: c.name,
      leadId: c.leadId,
      memberIds: c.memberIds,
      archivedAt: c.archivedAt?.toISOString() ?? null,
      members: c.memberIds.map((id) => ({
        id,
        name: names.get(id) ?? '',
        standing: gone.get(id) ?? 'goes',
      })),
      visitsToCome: counts.get(c.id) ?? 0,
      nextVisit: next.get(c.id) ?? null,
    })),
  });
}

/** The approved leave these people are on today, by person: what the reader may read of it. */
async function leaveTodayOf(
  ctx: ScheduleReadContext,
  entityId: number,
  personIds: readonly string[],
): Promise<Map<string, string>> {
  if (personIds.length === 0) return new Map();
  const e = schema.employees;
  const l = schema.leaveRequests;
  const today = istDay(new Date());
  const rows = await ctx.tx
    .select({ personId: e.userId, id: l.id })
    .from(l)
    .innerJoin(e, and(eq(e.id, l.employeeId), eq(e.entityId, l.entityId)))
    .where(
      and(
        eq(l.entityId, entityId),
        eq(l.state, 'approved'),
        lte(l.fromDate, today),
        gte(l.toDate, today),
        inArray(e.userId, [...new Set(personIds)]),
      ),
    );
  return new Map(rows.flatMap((r) => (r.personId === null ? [] : [[r.personId, r.id] as const])));
}

/**
 * The company's time away not yet over, soonest first. Whoever books visits is told approved leave
 * from today on, never the days of it gone by: row security shows them no row of leave that began
 * before today, and `leaveUnderWay()` answers it as if it began today. The leave a line came from is
 * named to whoever may read that leave, by its own policy (HR, the person's own team lead); for
 * anybody else the line only says that it came from approved leave.
 */
export async function listUnavailability(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<UnavailabilityListDto> {
  const input = parseQueryInput(ScheduleCompanyInput, rawInput, 'projects.unavailability.list');
  requireScheduler(ctx, input.entityId);
  const underWay = await leaveUnderWay(ctx.tx, input.entityId);
  const readable = await leaveTodayOf(
    ctx,
    input.entityId,
    underWay.map((line) => line.personId),
  );
  const away = underWay.map((line) => ({
    ...line,
    leaveRequestId: readable.get(line.personId) ?? null,
  }));
  const u = schema.unavailability;
  const l = schema.leaveRequests;
  const rows = await ctx.tx
    .select({ ...getTableColumns(u), readableLeaveId: l.id })
    .from(u)
    .leftJoin(l, and(eq(l.id, u.leaveRequestId), eq(l.entityId, u.entityId)))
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
    leaveRequestId: r.readableLeaveId,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
  }));
  return UnavailabilityListDto.parse({
    items: [...away, ...recorded]
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
      .slice(0, TIME_AWAY_MAX),
  });
}

/** The visits named that the caller reads, soonest first, with whoever is on them. */
export function visitsWithoutPersonQuery(
  ctx: ScheduleReadContext,
  entityId: number,
  ids: readonly string[],
) {
  const s = schema.scheduleSlots;
  const p = schema.projects;
  const m = schema.projectMilestones;
  const who = schema.principals;
  const c = schema.crews;
  return ctx.tx
    .select({ ...VISIT_COLUMNS, engineer: who.displayName, crew: c.name })
    .from(s)
    .innerJoin(p, eq(p.id, s.projectId))
    .leftJoin(m, eq(m.id, s.milestoneId))
    .leftJoin(who, eq(who.id, s.engineerId))
    .leftJoin(c, eq(c.id, s.crewId))
    .where(and(eq(s.entityId, entityId), sql`${s.id} = any(${uuidList(ids)}::uuid[])`))
    .orderBy(asc(s.startsAt), asc(s.id));
}

/**
 * *Somebody else has to go* (docs/runs/phase7/fu-booked-and-away.md): the company's visits to come
 * whose person cannot come at their hour, the soonest first, for whoever books its visits. Which and
 * when, and never why.
 */
export async function listVisitsWithoutPerson(
  ctx: ScheduleReadContext,
  rawInput: unknown,
): Promise<VisitsWithoutPersonDto> {
  const input = parseQueryInput(
    VisitsWithoutPersonInput,
    rawInput,
    'projects.visits.without_person',
  );
  requireScheduler(ctx, input.entityId);
  const { slotIds } = await visitsWithoutPerson(ctx.tx, input.entityId);
  if (slotIds.length === 0) return { visits: [], total: 0 };
  const rows = await visitsWithoutPersonQuery(
    ctx,
    input.entityId,
    slotIds.slice(0, VISITS_WITHOUT_PERSON_MAX),
  );
  const customers = await projectCustomers(
    ctx.tx,
    rows.map((r) => r.projectId),
  );
  return VisitsWithoutPersonDto.parse({
    visits: rows.map((r) => ({
      id: r.id,
      projectNo: r.projectNo,
      subsidyStage: r.subsidyStage,
      stepKey: r.stepKey,
      stepTitle: r.stepTitle,
      customerName: customers.get(r.projectId)?.customerName ?? null,
      village: customers.get(r.projectId)?.village ?? null,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      state: r.state,
      who: r.engineer ?? r.crew ?? '',
      ofCrew: r.crewId !== null,
    })),
    total: slotIds.length,
  });
}

/** The visit asked for, whatever its state, with what says whether it can still be moved. */
export function oneVisitQuery(ctx: ScheduleReadContext, entityId: number, slotId: string) {
  const s = schema.scheduleSlots;
  const p = schema.projects;
  const m = schema.projectMilestones;
  const a = schema.subsidyApplications;
  return ctx.tx
    .select({
      ...VISIT_COLUMNS,
      confirmedAt: s.confirmedAt,
      doneAt: s.doneAt,
      doneNote: s.doneNote,
      cancelReason: s.cancelReason,
      projectState: p.state,
      stepState: m.state,
      stage: a.state,
    })
    .from(s)
    .innerJoin(p, eq(p.id, s.projectId))
    .leftJoin(m, eq(m.id, s.milestoneId))
    .leftJoin(a, eq(a.projectId, s.projectId))
    .where(and(eq(s.id, slotId), eq(s.entityId, entityId)))
    .limit(1);
}

/** The visits named that the caller reads; another company's is not among them. */
function visitsByIdQuery(ctx: ScheduleReadContext, ids: readonly string[]) {
  const s = schema.scheduleSlots;
  const m = schema.projectMilestones;
  return ctx.tx
    .select(VISIT_COLUMNS)
    .from(s)
    .innerJoin(schema.projects, eq(schema.projects.id, s.projectId))
    .leftJoin(m, eq(m.id, s.milestoneId))
    .where(inArray(s.id, [...ids]));
}

/**
 * One visit for its own page (docs/runs/phase7/vs-visits.md, point 8): its facts, the clashes as they
 * stand, the day of the people on it around it, and, for a clash, the first time they are all free.
 */
export async function scheduleVisit(
  ctx: ScheduleReadContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ScheduleVisitDto> {
  const input = parseQueryInput(ScheduleVisitInput, rawInput, 'projects.slot.get');
  requireScheduler(ctx, input.entityId);
  const [row] = await oneVisitQuery(ctx, input.entityId, input.slotId);
  if (!row) throw new DomainError('not_found', 'visit not found', { reason: 'slot_missing' });
  const { confirmedAt, doneAt, doneNote, cancelReason, projectState, stepState, stage, ...slot } =
    row;
  const crew =
    slot.crewId === null
      ? undefined
      : (await crewsOf(ctx, input.entityId, [slot.crewId])).find((c) => c.id === slot.crewId);
  const personIds = slot.engineerId === null ? (crew?.memberIds ?? []) : [slot.engineerId];
  const waits = slot.state === 'proposed' || slot.state === 'confirmed';
  const passed = waits && slot.endsAt <= now;
  const purpose = SubsidyVisitStageSchema.nullable().parse(slot.subsidyStage);
  const movable =
    waits &&
    !passed &&
    projectState === 'active' &&
    (purpose === null ? stepState === 'open' : stage !== null && subsidyVisitOpen(stage, purpose));

  const from = istMidnight(istDay(slot.startsAt));
  const to = new Date(from.getTime() + DAY_MS);
  const firstDay = istDay(slot.startsAt > now ? slot.startsAt : now);
  const until = movable
    ? new Date(istMidnight(firstDay).getTime() + (VISIT_MOVE_DAYS + 1) * DAY_MS)
    : new Date(Math.max(to.getTime(), slot.endsAt.getTime()) + DAY_MS);
  const [facts, points, without] = await Promise.all([
    comingFacts(ctx.tx, input.entityId, personIds, new Date(from.getTime() - DAY_MS), until),
    sitePoints(ctx.tx, [slot.projectId]),
    visitsWithoutPerson(ctx.tx, input.entityId),
  ]);
  const others = facts.visits.filter((v) => v.id !== slot.id);
  const point = points.get(slot.projectId) ?? null;
  const asIs: VisitFact = {
    id: slot.id,
    personIds,
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    point,
  };
  const found = [
    ...(toCome(slot, now) ? whoCannotGo(asIs, facts.gone) : []),
    ...findScheduleConflicts(asIs, others, [...facts.away, ...facts.asked]),
  ];
  const conflicts =
    slot.state === 'cancelled'
      ? []
      : await nameConflictProjects(ctx.tx, [
          ...offTheProject(asIs, found, without.has),
          ...found,
        ]);
  const free =
    // Another time does not help a visit whose person can go at none: it is given to somebody else.
    movable &&
    conflicts.some((c) => c.kind !== 'asked_away') &&
    !conflicts.some((c) => c.kind === 'cannot_go' || c.kind === 'no_sign_in')
      ? firstFreeTime(
          { point, durationMin: (slot.endsAt.getTime() - slot.startsAt.getTime()) / MINUTE_MS },
          { firstDay, days: VISIT_MOVE_DAYS },
          personIds,
          { visits: others, away: notFree(facts) },
          { notBefore: nextQuarter(now) },
        )
      : undefined;

  const thatDay = <T extends { startsAt: Date; endsAt: Date }>(times: readonly T[]) =>
    times
      .filter((t) => t.startsAt < to && t.endsAt > from)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const around = thatDay(others);
  const named =
    around.length === 0
      ? []
      : await visitsByIdQuery(
          ctx,
          around.map((v) => v.id),
        );
  const known = new Map(named.map((v) => [v.id, v]));
  const customers = await projectCustomers(ctx.tx, [
    slot.projectId,
    ...named.map((v) => v.projectId),
  ]);
  const people = await namesOf(ctx, personIds);
  return ScheduleVisitDto.parse({
    visit: boardSlot(slot, customers.get(slot.projectId), point, conflicts),
    who: crew?.name ?? people[0]?.name ?? '',
    people,
    projectState,
    passed,
    confirmedAt: confirmedAt?.toISOString() ?? null,
    doneAt: doneAt?.toISOString() ?? null,
    doneNote,
    cancelReason,
    day: around.map((v) => {
      const visit = known.get(v.id);
      return {
        startsAt: v.startsAt.toISOString(),
        endsAt: v.endsAt.toISOString(),
        personIds: [...v.personIds],
        visit:
          visit === undefined
            ? null
            : {
                id: visit.id,
                projectId: visit.projectId,
                projectNo: visit.projectNo,
                stepKey: visit.stepKey,
                stepTitle: visit.stepTitle,
                customerName: customers.get(visit.projectId)?.customerName ?? null,
                village: customers.get(visit.projectId)?.village ?? null,
                state: visit.state,
              },
      };
    }),
    away: boardAway(facts, input.entityId, from, to),
    moveTo:
      free === undefined
        ? null
        : {
            startsAt: free.startsAt.toISOString(),
            endsAt: free.endsAt.toISOString(),
            travelMin: free.travelMin,
          },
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
 * Field Engineers, from the next quarter of an hour, over up to a week. A visit being moved
 * (`slotId`) is left out of their visits, so its own time counts as free; one that is not of the
 * project named is not found.
 */
export async function suggestScheduleSlots(
  ctx: ScheduleReadContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SlotSuggestionsDto> {
  const input = parseQueryInput(SuggestSlotsInput, rawInput, 'projects.slot.suggest');
  requireScheduler(ctx, input.entityId);
  const engineers = (await engineersOf(ctx, input.entityId)).map((e) => e.id);
  const from = istMidnight(input.firstDay);
  const to = new Date(from.getTime() + input.days * DAY_MS);
  const [facts, points, holidays] = await Promise.all([
    comingFacts(
      ctx.tx,
      input.entityId,
      engineers,
      new Date(from.getTime() - DAY_MS),
      new Date(to.getTime() + DAY_MS),
    ),
    sitePoints(ctx.tx, [input.projectId]),
    namedHolidaysBetween(
      ctx.tx,
      input.entityId,
      input.firstDay,
      addDays(input.firstDay, input.days - 1),
    ),
  ]);
  if (!points.has(input.projectId)) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  if (input.slotId !== null) {
    const [moved] = await oneVisitQuery(ctx, input.entityId, input.slotId);
    if (moved?.projectId !== input.projectId) {
      throw new DomainError('not_found', 'visit not found', { reason: 'slot_missing' });
    }
  }
  const found = suggestSlots(
    { point: points.get(input.projectId) ?? null, durationMin: input.durationMin },
    { firstDay: input.firstDay, days: input.days },
    engineers,
    { visits: facts.visits.filter((v) => v.id !== input.slotId), away: notFree(facts) },
    { notBefore: nextQuarter(now), limit: 10 },
  );
  return SlotSuggestionsDto.parse({
    suggestions: found.map((f) => ({
      engineerId: f.engineerId,
      startsAt: f.startsAt.toISOString(),
      endsAt: f.endsAt.toISOString(),
      travelMin: f.travelMin,
    })),
    holidays,
  });
}
