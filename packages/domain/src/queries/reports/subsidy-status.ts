import {
  REPORT_ROWS_MAX,
  SUBSIDY_STAGES,
  SubsidyStatusDto,
  SubsidyStatusInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { capRows, inPeriod, reportPeriod, requireReport, type ReportCtx } from './shared';

/**
 * Subsidy status (RP1a point 4.6, J4's part of point 10, BLUEPRINT §8.10): the PM Surya Ghar
 * applications (J4's `subsidy_applications`) opened in the period, by the stage of the flow each is
 * at now (the `project_surya_ghar` machine), with the count and the oldest's whole days at that
 * stage (to now). `reports.read` with `projects.read`, the grant the Subsidy tab and the subsidy
 * queue read the applications with (`REPORT_GRANT`); row security decides the applications
 * (`subsidy_applications_read`: the company's, or at `own` scope those of the viewer's projects).
 */
export async function readSubsidyStatus(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<SubsidyStatusDto> {
  const input = parseQueryInput(SubsidyStatusInput, raw, 'reports.subsidy_status');
  requireReport(ctx, input.entityId, 'subsidy_status');
  const period = reportPeriod(input, now);
  const rows = (await ctx.tx.execute(sql`
    select a.state, count(*)::int as applications,
           floor(extract(epoch from ${now.toISOString()}::timestamptz - min(a.state_changed_at)) / 86400)::int as oldest_days
      from subsidy_applications a
     where a.entity_id = ${input.entityId}
       and ${inPeriod(sql`a.created_at`, period)}
     group by a.state
     order by array_position(${`{${SUBSIDY_STAGES.join(',')}}`}::text[], a.state)
     limit ${REPORT_ROWS_MAX.subsidy_status + 1}`)) as unknown as {
    state: string;
    applications: number;
    oldest_days: number;
  }[];
  const capped = capRows(rows, REPORT_ROWS_MAX.subsidy_status);
  return SubsidyStatusDto.parse({
    report: 'subsidy_status',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    rows: capped.rows.map((r) => ({
      stage: r.state,
      applications: r.applications,
      oldestDays: Math.max(r.oldest_days, 0),
    })),
    applications: rows.reduce((n, r) => n + r.applications, 0),
    truncated: capped.truncated,
  });
}
