import { ProjectCycleDto, ProjectCycleInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { capRows, inPeriod, reportPeriod, requireReport, type ReportCtx } from './shared';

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
    truncated: capped.truncated,
  });
}
