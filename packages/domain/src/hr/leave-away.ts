import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

/** One stretch of approved leave of a person the caller reads: never its kind or its note. */
export interface AwaySpan {
  entityId: number;
  employeeId: string;
  name: string;
  fromDate: string;
  toDate: string;
}

/**
 * Who is on approved leave between two days in these companies, cut to those days, the first to go
 * first. Row security decides whose leave is read: HR, the Executive and the GM read everyone's, a
 * team lead their own and that of the people they manage. Leave as it stands now: days cancelled or
 * cut off are no longer in the request, and none counts after the person's last day.
 */
export async function approvedAway(
  tx: RequestTx,
  entityIds: readonly number[],
  fromDate: string,
  toDate: string,
): Promise<AwaySpan[]> {
  const rows = (await tx.execute(sql`
    select r.entity_id, r.employee_id, e.name,
           greatest(r.from_date, ${fromDate}::date)::text as from_date,
           least(r.to_date, ${toDate}::date, e.left_on)::text as to_date
      from leave_requests r
      join employees e on e.id = r.employee_id and e.entity_id = r.entity_id
     where r.entity_id = any (${`{${entityIds.join(',')}}`}::int[]) and r.state = 'approved'
       and r.from_date <= ${toDate}::date and r.to_date >= ${fromDate}::date
       and (e.left_on is null or e.left_on >= greatest(r.from_date, ${fromDate}::date))
     order by greatest(r.from_date, ${fromDate}::date), lower(e.name), r.employee_id`)) as unknown as {
    entity_id: number;
    employee_id: string;
    name: string;
    from_date: string;
    to_date: string;
  }[];
  return rows.map((r) => ({
    entityId: r.entity_id,
    employeeId: r.employee_id,
    name: r.name,
    fromDate: r.from_date,
    toDate: r.to_date,
  }));
}

/** A request beside the leave of others in its company. */
export interface AwayBeside {
  entityId: number;
  employeeId: string;
  fromDate: string;
  toDate: string;
}

/** The others away on some day of a request, each person once, in the order of their names. */
export function othersAway(request: AwayBeside, away: readonly AwaySpan[]): string[] {
  const names = new Map<string, string>();
  for (const a of away) {
    // Calendar dates written `YYYY-MM-DD` compare as text.
    if (
      a.entityId === request.entityId &&
      a.employeeId !== request.employeeId &&
      a.fromDate <= request.toDate &&
      a.toDate >= request.fromDate
    ) {
      names.set(a.employeeId, a.name);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en'));
}
