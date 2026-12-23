import { hasGrant, HomeWeekDto } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { addDays, istMidnight } from '../../projects/schedule';
import { istDaysBetween } from '../../projects/sla';
import { periodStartOn } from '../../sales/targets';
import { firstCallLimitSet } from './calls';
import { deliveredSql, readsDispatches } from './goods';
import { at, homeToday, oneCompany, type HomeCtx } from './waiting';

/** A span of whole days in India, `from` up to `to`. */
interface Span {
  from: Date;
  to: Date;
}

/** Orders confirmed in a span and not cancelled. */
export const confirmedSql = (entityId: number, { from, to }: Span): SQL => sql`
  select count(*)::int as n from sales_orders so
   where so.entity_id = ${entityId} and so.state <> 'cancelled'
     and so.confirmed_at >= ${at(from)} and so.confirmed_at < ${at(to)}`;

/** Visits of a span a person marked done, by the day they were for. */
export const visitsDoneSql = (entityId: number, { from, to }: Span): SQL => sql`
  select count(*)::int as n from schedule_slots v
   where v.entity_id = ${entityId} and v.state = 'done'
     and v.starts_at >= ${at(from)} and v.starts_at < ${at(to)}`;

/**
 * The leads that came in during a span under a first-contact limit and whose first call is decided:
 * made, or late by now. In time are those called within the limit, the response times' own rule.
 */
export const firstCallsSql = (entityId: number, { from, to }: Span, now: Date): SQL => sql`
  select (count(*) filter (where f.first_call <= f.until))::int as in_time, count(*)::int as n
    from (select (select min(c.started_at) from calls c where c.opportunity_id = o.id) as first_call,
                 o.created_at + make_interval(mins => pl.first_contact_sla_minutes) as until
            from opportunities o
            join pipelines pl on pl.id = o.pipeline_id and pl.first_contact_sla_minutes is not null
           where o.entity_id = ${entityId} and o.archived_at is null
             and o.created_at >= ${at(from)} and o.created_at < ${at(to)}) f
   where f.first_call is not null or f.until <= ${at(now)}`;

/**
 * This week from Monday to today beside last week to the same day, both days whole, for a reader of
 * the company's leads; a figure the reader has no grant for is null, never zero.
 */
export async function homeWeek(ctx: HomeCtx, now: Date = new Date()): Promise<HomeWeekDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const from = periodStartOn('week', now);
  const lastFrom = addDays(from, -7);
  const { to } = homeToday(now);
  const days = istDaysBetween(istMidnight(from), now) + 1;
  const week: Span = { from: istMidnight(from), to };
  const last: Span = { from: istMidnight(lastFrom), to: istMidnight(addDays(lastFrom, days)) };
  const one = async <T>(query: SQL): Promise<T> => {
    const [row] = (await ctx.tx.execute(query)) as unknown as T[];
    return row as T;
  };
  const both = async (allowed: boolean, query: (span: Span) => SQL) =>
    allowed
      ? {
          thisWeek: (await one<{ n: number }>(query(week))).n,
          lastWeek: (await one<{ n: number }>(query(last))).n,
        }
      : null;
  const limitSet = await firstCallLimitSet(ctx, entityId);
  const calls = async (span: Span) => {
    const r = await one<{ in_time: number; n: number }>(firstCallsSql(entityId, span, now));
    return { inTime: r.in_time, of: r.n };
  };
  return HomeWeekDto.parse({
    entityId,
    from,
    lastFrom,
    days,
    ordersConfirmed: await both(true, (span) => confirmedSql(entityId, span)),
    firstCallLimitSet: limitSet,
    firstCallsInTime: limitSet
      ? { thisWeek: await calls(week), lastWeek: await calls(last) }
      : null,
    visitsDone: await both(hasGrant(ctx.principal.permissions, 'projects.read', 'entity'), (span) =>
      visitsDoneSql(entityId, span),
    ),
    dispatchesDelivered: await both(readsDispatches(ctx.principal), (span) =>
      deliveredSql(entityId, span.from, span.to),
    ),
  });
}
