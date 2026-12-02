import {
  ProjectCycleDto,
  ProjectCycleInput,
  REPORT_ROWS_MAX,
  SUBSIDY_GATE_KEYS,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import {
  capRows,
  inPeriod,
  numberOrNull,
  reportPeriod,
  requireReport,
  type ReportCtx,
} from './shared';

/**
 * The projects of a report's period: started (made) in the period in one company, other than
 * cancelled ones, read under the viewer's `projects.read` (row security).
 */
export function periodProjectsSql(entityId: number, period: { start: string; end: string }) {
  return sql`
    select pr.id, pr.created_at
      from projects pr
     where pr.entity_id = ${entityId}
       and ${inPeriod(sql`pr.created_at`, period)}
       and pr.state <> 'cancelled'`;
}

/**
 * Project cycle time per step (RP1a point 4.5, BLUEPRINT §8.10): for the projects started in the
 * period, each step of their flow (J1's `project_milestones`) in the flow's order, with how many
 * did it, skipped it or still have it open, and the median days from the step before it was done
 * (the last step done earlier in the flow, or the project's start) to it being done. Skipped
 * steps are counted and left out of the median. `reports.read` and `projects.read`; row security
 * decides the projects.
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
  const [rows, projects] = await Promise.all([
    ctx.tx.execute(sql`
      with p as materialized (${periodProjectsSql(input.entityId, period)}),
      m as (
        select m.key, m.title, m.position, m.state, m.done_at, p.created_at as started_at,
               max(m.done_at) over (partition by m.project_id order by m.position
                                    rows between unbounded preceding and 1 preceding) as before_at
          from p
          join project_milestones m on m.project_id = p.id and m.entity_id = ${input.entityId}
      )
      select m.key, max(m.title) as title, min(m.position)::int as position,
             count(*) filter (where m.state = 'done')::int as done,
             count(*) filter (where m.state = 'skipped')::int as skipped,
             count(*) filter (where m.state = 'open')::int as open,
             round(percentile_cont(0.5) within group (
               order by greatest(extract(epoch from m.done_at - coalesce(m.before_at, m.started_at)), 0) / 86400
             ) filter (where m.state = 'done')::numeric, 1)::text as median_days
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
      }[]
    >,
    ctx.tx.execute(
      sql`select count(*)::int as n from (${periodProjectsSql(input.entityId, period)}) p`,
    ) as unknown as Promise<{ n: number }[]>,
  ]);
  const gates = (await ctx.tx.execute(sql`
    with p as materialized (${periodProjectsSql(input.entityId, period)})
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
    projects: projects[0]?.n ?? 0,
    rows: capped.rows.map((r) => ({
      key: r.key,
      title: r.title,
      position: r.position,
      done: r.done,
      skipped: r.skipped,
      open: r.open,
      medianDays: r.median_days === null ? null : Number(r.median_days),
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
