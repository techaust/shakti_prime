import {
  HomeOwnVisitsDto,
  HomeVisitsDto,
  type HomeMarkDto,
  type HomeWaitingDto,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { checkPermission } from '../../command/run-command';
import { addDays, istMidnight } from '../../projects/schedule';
import { stepClock } from '../../projects/sla';
import { LONGEST_VISIT_MS } from '../projects/schedule-board';
import { lane, MARK, readLane, type LaneRow } from './lanes';
import {
  at,
  byId,
  groupRows,
  homeToday,
  isoOf,
  oneCompany,
  peopleById,
  readList,
  waiting,
  waitingPage,
  type HomeCtx,
} from './waiting';

// The projects' part of Home's day: the projects past their days, and the visits of the day, a
// company's for who runs them and a person's own for who makes them.

/** The visits to come a person's own line names. */
const NEXT_VISITS = 10;

interface CustomerWords {
  id: string;
  name: string | null;
  place: string | null;
}

/** The projects' customers and villages, for a person who reads the project but not the customer. */
const customersOf = (ctx: HomeCtx, projectIds: readonly string[]) =>
  byId<CustomerWords>(
    ctx,
    [...new Set(projectIds)],
    (list) => sql`
      select c.project_id as id, c.account_name as name, c.village as place
        from app.project_customers(${list}) c`,
  );

/**
 * The projects that can be late: in progress and in that state for longer than a step's days. The
 * step clock never starts before either time, so no late project is left out.
 */
const lateCandidatesSql = (entityId: number, before: Date): SQL => sql`
  select p.id, p.project_no, p.owner_id, p.created_at, p.state_changed_at
    from projects p
   where p.entity_id = ${entityId} and p.state = 'active'
     and p.created_at < ${at(before)} and p.state_changed_at < ${at(before)}`;

/**
 * The projects whose current step has run past its days (`projects.read` for the company), judged
 * by `stepClock()` at the Orchestrator's own limit, so Home, the agent and `projects.sla.alert`
 * call the same projects late; the longest waiting first.
 */
export async function homeLateProjects(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.projects_late');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'projects.read', 'entity');
  const { stepSlaDays } = AGENT_DEFAULTS.orchestrator;
  const today = homeToday(now);
  const candidates = lateCandidatesSql(entityId, istMidnight(addDays(today.day, -stepSlaDays)));
  const projects = (await ctx.tx.execute(candidates)) as unknown as {
    id: string;
    project_no: string;
    owner_id: string | null;
    created_at: Date | string;
    state_changed_at: Date | string;
  }[];
  const steps = (await ctx.tx.execute(sql`
    select m.id, m.project_id, m.position, m.key, m.title, m.state, m.done_at
      from project_milestones m
     where m.project_id in (select c.id from (${candidates}) c)`)) as unknown as {
    id: string;
    project_id: string;
    position: number;
    key: string;
    title: string | null;
    state: string;
    done_at: Date | string | null;
  }[];
  const visits = (await ctx.tx.execute(sql`
    select v.project_id, v.milestone_id, v.starts_at from schedule_slots v
     where v.entity_id = ${entityId} and v.state = 'confirmed'
       and v.starts_at >= ${at(today.from)}`)) as unknown as {
    project_id: string;
    milestone_id: string | null;
    starts_at: Date | string;
  }[];
  const stepsOf = groupRows(steps, (s) => s.project_id);
  const visitsOf = groupRows(visits, (v) => v.project_id);
  const late = projects.flatMap((p) => {
    const own = (stepsOf.get(p.id) ?? []).map((s) => ({
      ...s,
      doneAt: s.done_at === null ? null : new Date(s.done_at),
    }));
    const clock = stepClock(
      {
        state: 'active',
        createdAt: new Date(p.created_at),
        stateChangedAt: new Date(p.state_changed_at),
      },
      own,
      (visitsOf.get(p.id) ?? []).map((v) => ({
        milestoneId: v.milestone_id,
        startsAt: new Date(v.starts_at),
      })),
      now,
      stepSlaDays,
    );
    if (clock?.late !== true) return [];
    const step = own.find((s) => s.id === clock.stepId);
    return [
      {
        id: p.id,
        at: clock.since,
        number: p.project_no,
        ownerId: p.owner_id,
        days: clock.daysLate,
        step: step === undefined ? null : { key: step.key, title: step.title },
      },
    ];
  });
  const set = readList(late, page);
  const customers = await customersOf(
    ctx,
    set.rows.map((r) => r.id),
  );
  const people = await peopleById(
    ctx,
    set.rows.map((r) => r.ownerId),
  );
  return waiting('projects_late', entityId, set, (r) => ({
    number: r.number,
    name: customers.get(r.id)?.name ?? null,
    place: customers.get(r.id)?.place ?? null,
    person: people.get(r.ownerId ?? '') ?? null,
    days: r.days,
    step: r.step,
  }));
}

interface VisitRow extends LaneRow {
  project_id: string;
  ends_at: Date | string;
  proposed: boolean;
  who: string | null;
  step_key: string | null;
  step_title: string | null;
}

/** A visit as the line needs it, over the alias `v`: a step's, or a stage's of the subsidy. */
const VISIT = sql`
  v.id, v.project_id, v.starts_at, v.ends_at, v.state = 'done' as done,
  v.state = 'proposed' as proposed,
  coalesce(p.display_name, c.name) as who, coalesce(m.key, v.subsidy_stage) as step_key,
  m.title as step_title`;
const VISIT_JOINS = sql`
  left join principals p on p.id = v.engineer_id
  left join crews c on c.id = v.crew_id
  left join project_milestones m on m.id = v.milestone_id`;

async function visitMarks(
  ctx: HomeCtx,
  rows: readonly VisitRow[],
  now: Date,
): Promise<HomeMarkDto[]> {
  const customers = await customersOf(
    ctx,
    rows.map((r) => r.project_id),
  );
  return rows.map((r) => ({
    ...MARK,
    id: r.id,
    opens: r.project_id,
    startsAt: isoOf(r.starts_at),
    endsAt: isoOf(r.ends_at),
    tone: r.done
      ? 'done'
      : r.proposed
        ? 'proposed'
        : new Date(r.ends_at) <= now
          ? 'late'
          : 'to_come',
    name: customers.get(r.project_id)?.name ?? null,
    place: customers.get(r.project_id)?.place ?? null,
    who: r.who,
    step: r.step_key === null ? null : { key: r.step_key, title: r.step_title },
  }));
}

/** A company's visits on a day, as its schedule shows them: none cancelled, and the proposed too. */
const visitsOfDaySql = (entityId: number, from: Date, to: Date): SQL => sql`
  from schedule_slots v
 where v.entity_id = ${entityId} and v.state <> 'cancelled'
   and v.starts_at >= ${at(new Date(from.getTime() - LONGEST_VISIT_MS))}
   and v.starts_at < ${at(to)} and v.ends_at > ${at(from)}`;

/**
 * A company's visits of the day (`projects.read` for the company): how many are done, still to
 * come, not confirmed, and over with nothing recorded, and the marks of the first of them. It counts
 * what `scheduleBoard()` shows of the day, which its lane opens.
 */
export async function homeVisits(ctx: HomeCtx, now: Date = new Date()): Promise<HomeVisitsDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'projects.read', 'entity');
  const today = homeToday(now);
  const ofDay = visitsOfDaySql(entityId, today.from, today.to);
  const day = await readLane<VisitRow>(
    ctx,
    sql`select ${VISIT} from (select v.* ${ofDay}) v ${VISIT_JOINS}`,
  );
  const [n] = (await ctx.tx.execute(sql`
    select (count(*) filter (where v.state = 'done'))::int as done,
           (count(*) filter (where v.state = 'confirmed' and v.ends_at > ${at(now)}))::int as to_come,
           (count(*) filter (where v.state = 'confirmed' and v.ends_at <= ${at(now)}))::int as late,
           (count(*) filter (where v.state = 'proposed'))::int as proposed
      ${ofDay}`)) as unknown as {
    done: number;
    to_come: number;
    late: number;
    proposed: number;
  }[];
  return HomeVisitsDto.parse({
    entityId,
    lane: lane('visits', entityId, await visitMarks(ctx, day.rows, now), day.total),
    done: n?.done ?? 0,
    toCome: n?.to_come ?? 0,
    late: n?.late ?? 0,
    proposed: n?.proposed ?? 0,
  });
}

/** The person's own visits, as engineer or in the crew, found by their own indexes first. */
const ownVisitsSql = (entityId: number, personId: string, where: SQL): SQL => sql`
  select v.* from schedule_slots v
   where v.engineer_id = ${personId}::uuid and v.entity_id = ${entityId} and ${where}
  union all
  select v.* from schedule_slots v
   where v.crew_id = any(array(select cm.crew_id from crew_members cm
                                where cm.person_id = ${personId}::uuid))
     and v.engineer_id is distinct from ${personId}::uuid
     and v.entity_id = ${entityId} and ${where}`;

/**
 * The person's own visits (`projects.read`, own): today's on the line and the next after today, as
 * the engineer or in the crew, the field app's rule for whose a visit is.
 */
export async function homeOwnVisits(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeOwnVisitsDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'projects.read', 'own');
  const me = ctx.principal.id;
  const today = homeToday(now);
  const ofDay = ownVisitsSql(
    entityId,
    me,
    sql`v.state in ('confirmed', 'done')
        and v.starts_at >= ${at(today.from)} and v.starts_at < ${at(today.to)}`,
  );
  const day = await readLane<VisitRow>(ctx, sql`select ${VISIT} from (${ofDay}) v ${VISIT_JOINS}`);
  const later = ownVisitsSql(
    entityId,
    me,
    sql`v.state = 'confirmed' and v.starts_at >= ${at(today.to)}`,
  );
  const next = (await ctx.tx.execute(sql`
    select ${VISIT}
      from (select u.* from (${later}) u order by u.starts_at, u.id limit ${NEXT_VISITS}) v
      ${VISIT_JOINS}
     order by v.starts_at, v.id`)) as unknown as VisitRow[];
  // Only a full page can have more behind it.
  const [coming] =
    next.length < NEXT_VISITS
      ? []
      : ((await ctx.tx.execute(sql`select count(*)::int as n from (${later}) u`)) as unknown as {
          n: number;
        }[]);
  const marks = await visitMarks(ctx, [...day.rows, ...next], now);
  return HomeOwnVisitsDto.parse({
    entityId,
    lane: lane('visits', entityId, marks.slice(0, day.rows.length), day.total),
    next: marks.slice(day.rows.length),
    moreNext: Math.max(0, (coming?.n ?? next.length) - next.length),
  });
}
