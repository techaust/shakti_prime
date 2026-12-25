import {
  ProjectCycleDto,
  ProjectCycleInput,
  REPORT_ROWS_MAX,
  SUBSIDY_GATE_KEYS,
  type ProjectCycleKind,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import {
  capRows,
  inPeriod,
  numberOrNull,
  reportPeriod,
  requireReport,
  type ReportCtx,
  type ReportPeriod,
} from './shared';
import { workOrder } from './work-order';

/** The projects of one kind, by the flow they follow; every project when no kind is asked for. */
function ofKind(kind: ProjectCycleKind | null) {
  if (kind === null) return sql``;
  return kind === 'surya_ghar'
    ? sql`and pr.flow = 'surya_ghar'`
    : sql`and pr.flow = 'standard' and pr.segment = ${kind}`;
}

/**
 * The projects of a report's period: started (made) in the period in one company, of one kind when
 * asked, other than cancelled ones, read under the viewer's `projects.read` (row security).
 */
function periodProjectsSql(entityId: number, period: ReportPeriod, kind: ProjectCycleKind | null) {
  return sql`
    select pr.id, pr.created_at
      from projects pr
     where pr.entity_id = ${entityId}
       and ${inPeriod(sql`pr.created_at`, period)}
       and pr.state <> 'cancelled' ${ofKind(kind)}`;
}

/**
 * Each step of the period's projects with when it was done and when the step before it was: the
 * last step done earlier in the flow, or the project's start.
 */
function periodStepsSql(entityId: number, period: ReportPeriod, kind: ProjectCycleKind | null) {
  return sql`
        select m.key, m.title, m.position, m.state, m.done_at, p.created_at as started_at,
               max(m.done_at) over (partition by m.project_id order by m.position
                                    rows between unbounded preceding and 1 preceding) as before_at
          from (${periodProjectsSql(entityId, period, kind)}) p
          join project_milestones m on m.project_id = p.id and m.entity_id = ${entityId}`;
}

/** The days nine in ten (0.9) or half (0.5) of the steps named `m` took, to one decimal. */
const stepDays = (share: number) => sql`
             round(percentile_cont(${sql.raw(String(share))}) within group (
               order by greatest(extract(epoch from m.done_at - coalesce(m.before_at, m.started_at)), 0) / 86400
             ) filter (where m.state = 'done')::numeric, 1)::text`;

/** How many projects started in the period, and each of their steps' usual days: the comparison. */
export async function projectCycleBefore(
  ctx: ReportCtx,
  input: { entityId: number; kind?: ProjectCycleKind | undefined },
  period: ReportPeriod,
): Promise<{ projects: number; steps: { key: string; medianDays: number | null }[] }> {
  const kind = input.kind ?? null;
  const [rows, projects] = await Promise.all([
    ctx.tx.execute(sql`
      with m as (${periodStepsSql(input.entityId, period, kind)})
      select m.key, ${stepDays(0.5)} as median_days
        from m
       group by m.key
       order by min(m.position), m.key
       limit ${REPORT_ROWS_MAX.project_cycle}`) as unknown as Promise<
      { key: string; median_days: string | null }[]
    >,
    countProjects(ctx, input.entityId, period, kind),
  ]);
  return {
    projects,
    steps: rows.map((r) => ({ key: r.key, medianDays: numberOrNull(r.median_days) })),
  };
}

async function countProjects(
  ctx: ReportCtx,
  entityId: number,
  period: ReportPeriod,
  kind: ProjectCycleKind | null,
): Promise<number> {
  const [row] = (await ctx.tx.execute(
    sql`select count(*)::int as n from (${periodProjectsSql(entityId, period, kind)}) p`,
  )) as unknown as { n: number }[];
  return row?.n ?? 0;
}

interface WaitingStep {
  key: string;
  title: string | null;
  position: number;
  n: number;
}

/**
 * How many projects wait at each step now: the company's active projects of the kind, whenever they
 * started, by their first open step, as the projects list finds them by that step.
 */
async function waitingAtSteps(
  ctx: ReportCtx,
  entityId: number,
  kind: ProjectCycleKind | null,
): Promise<WaitingStep[]> {
  return (await ctx.tx.execute(sql`
    select w.key, max(w.title) as title, min(w.position)::int as position, count(*)::int as n
      from (select distinct on (m.project_id) m.key, m.title, m.position
              from projects pr
              join project_milestones m on m.project_id = pr.id and m.entity_id = pr.entity_id
             where pr.entity_id = ${entityId} and pr.state = 'active' and m.state = 'open'
                   ${ofKind(kind)}
             order by m.project_id, m.position) w
     group by w.key
     order by min(w.position), w.key`)) as unknown as WaitingStep[];
}

/** The active projects of a kind that wait at one of these steps now, whenever they started. */
function waitingProjectsSql(entityId: number, kind: ProjectCycleKind, steps: readonly string[]) {
  return sql`
    select pr.id, pr.created_at
      from projects pr
      cross join lateral (
        select m.key
          from project_milestones m
         where m.project_id = pr.id and m.entity_id = pr.entity_id and m.state = 'open'
         order by m.position
         limit 1) w
     where pr.entity_id = ${entityId} and pr.state = 'active'
       and w.key = any (array[${sql.join(
         steps.map((step) => sql`${step}`),
         sql`, `,
       )}]::text[]) ${ofKind(kind)}`;
}

/** The checklists these projects were made with, the newest first. */
async function checklists(ctx: ReportCtx, entityId: number, projects: SQL): Promise<string[][]> {
  const rows = (await ctx.tx.execute(sql`
    select c.keys
      from (select p.created_at, array_agg(m.key order by m.position) as keys
              from (${projects}) p
              join project_milestones m on m.project_id = p.id and m.entity_id = ${entityId}
             group by p.id, p.created_at) c
     group by c.keys
     order by max(c.created_at) desc, c.keys`)) as unknown as { keys: string[] }[];
  return rows.map((r) => r.keys);
}

/**
 * Project cycle time per step (RP1a point 4.5, BLUEPRINT §8.10): for the projects started in the
 * period, each step of their flow (J1's `project_milestones`) in the flow's order, with how many
 * did it, skipped it or still have it open, and the median days from the step before it was done
 * (the last step done earlier in the flow, or the project's start) to it being done, and the days
 * nine in ten took at most. Skipped steps are counted and left out of both. Beside them, how many
 * projects wait at the step now, whenever they started: a step only they stand at is a row too, with
 * nothing timed, so where projects wait never depends on the days chosen. `reports.read` and `projects.read`; row security decides the
 * projects.
 *
 * With a `kind` (docs/runs/phase7/vs-insight.md point 6) only that kind's projects are read, and the
 * steps stand once each in the order the work is done (`workOrder()`), so two flows that share a
 * step's name are never mixed.
 *
 * After J4 (point 10), each subsidy gate of those projects (J4's `subsidy_gates`, the
 * `subsidy_gate` machine) in the gates' order: how many are approved, returned, waiting for an
 * answer and not sent yet, and the median days from a gate's last sending (`submitted_at`) to its
 * answer (`decided_at`, the approval or the return), the gates without an answer counted and left
 * out of the median as open steps are. A gate is read with its project (`subsidy_gates_read`).
 */
export async function readProjectCycle(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<ProjectCycleDto> {
  const input = parseQueryInput(ProjectCycleInput, raw, 'reports.project_cycle');
  requireReport(ctx, input.entityId, 'project_cycle');
  const period = reportPeriod(input, now);
  const kind = input.kind ?? null;
  const [found, projects, waiting, lists] = await Promise.all([
    ctx.tx.execute(sql`
      with m as (${periodStepsSql(input.entityId, period, kind)})
      select m.key, max(m.title) as title, min(m.position)::int as position,
             count(*) filter (where m.state = 'done')::int as done,
             count(*) filter (where m.state = 'skipped')::int as skipped,
             count(*) filter (where m.state = 'open')::int as open,
             ${stepDays(0.5)} as median_days, ${stepDays(0.9)} as p90_days
        from m
       group by m.key
       order by min(m.position), m.key
       limit ${REPORT_ROWS_MAX.project_cycle + 1}`) as unknown as Promise<
      {
        key: string;
        title: string | null;
        position: number;
        done: number;
        skipped: number;
        open: number;
        median_days: string | null;
        p90_days: string | null;
      }[]
    >,
    countProjects(ctx, input.entityId, period, kind),
    waitingAtSteps(ctx, input.entityId, kind),
    kind === null
      ? null
      : checklists(ctx, input.entityId, periodProjectsSql(input.entityId, period, kind)),
  ]);
  // A step where somebody waits is a row whichever days were chosen, with nothing timed.
  const timed = new Set(found.map((r) => r.key));
  const others = waiting.filter((step) => !timed.has(step.key));
  const steps = [
    ...found,
    ...others.map(({ key, title, position }) => ({
      key,
      title,
      position,
      done: 0,
      skipped: 0,
      open: 0,
      median_days: null,
      p90_days: null,
    })),
  ];
  let rows = steps.sort((x, y) => x.position - y.position);
  if (kind !== null && lists !== null) {
    // The period's own checklists set the order; those of the projects that wait add their steps.
    const older =
      others.length === 0
        ? []
        : await checklists(
            ctx,
            input.entityId,
            waitingProjectsSql(
              input.entityId,
              kind,
              others.map((step) => step.key),
            ),
          );
    const order = workOrder([...lists, ...older]);
    rows = steps
      .sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key))
      .map((r, i) => ({ ...r, position: i + 1 }));
  }
  const waitingAt = new Map(waiting.map((step) => [step.key, step.n]));
  const gates = (await ctx.tx.execute(sql`
    with p as materialized (${periodProjectsSql(input.entityId, period, kind)})
    select g.gate,
           count(*) filter (where g.state = 'approved')::int as approved,
           count(*) filter (where g.state = 'rejected')::int as returned,
           count(*) filter (where g.state = 'submitted')::int as waiting,
           count(*) filter (where g.state = 'pending')::int as not_sent,
           round(percentile_cont(0.5) within group (
             order by greatest(extract(epoch from g.decided_at - g.submitted_at), 0) / 86400
           ) filter (where g.state in ('approved', 'rejected'))::numeric, 1)::text as median_days
      from p
      join subsidy_gates g on g.project_id = p.id and g.entity_id = ${input.entityId}
     group by g.gate
     order by array_position(${`{${SUBSIDY_GATE_KEYS.join(',')}}`}::text[], g.gate)`)) as unknown as {
    gate: string;
    approved: number;
    returned: number;
    waiting: number;
    not_sent: number;
    median_days: string | null;
  }[];
  const capped = capRows(rows, REPORT_ROWS_MAX.project_cycle);
  return ProjectCycleDto.parse({
    report: 'project_cycle',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    kind,
    projects,
    rows: capped.rows.map((r) => ({
      key: r.key,
      title: r.title,
      position: r.position,
      done: r.done,
      skipped: r.skipped,
      open: r.open,
      medianDays: numberOrNull(r.median_days),
      p90Days: numberOrNull(r.p90_days),
      waitingNow: waitingAt.get(r.key) ?? 0,
    })),
    gates: gates.map((g) => ({
      gate: g.gate,
      approved: g.approved,
      returned: g.returned,
      waiting: g.waiting,
      notSent: g.not_sent,
      medianDays: numberOrNull(g.median_days),
    })),
    truncated: capped.truncated,
  });
}
