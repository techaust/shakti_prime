import { DomainError, hasGrant, HomeWeekDto } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { addDays, istMidnight } from '../../projects/schedule';
import { istDaysBetween } from '../../projects/sla';
import { periodStartOn } from '../../sales/targets';
import { firstCallLimitSet } from './calls';
import { readsDispatches } from './goods';
import { at, homeToday, oneCompany, type HomeCtx } from './waiting';

/** A span of whole days in India, `from` up to `to`. */
interface Span {
  from: Date;
  to: Date;
}

/** This week up to today, and last week up to the same day. */
interface Weeks {
  week: Span;
  last: Span;
}

const inSpan = (time: SQL, { from, to }: Span): SQL =>
  sql`${time} >= ${at(from)} and ${time} < ${at(to)}`;

/** Both weeks in one look at the records, from the start of last week to the end of today. */
const inWeeks = (time: SQL, { week, last }: Weeks): SQL =>
  inSpan(time, { from: last.from, to: week.to });

/** How many records fall in each week by `time`. */
const perWeek = (time: SQL, weeks: Weeks): SQL => sql`
  (count(*) filter (where ${inSpan(time, weeks.week)}))::int as this_week,
  (count(*) filter (where ${inSpan(time, weeks.last)}))::int as last_week`;

const CONFIRMED = sql`so.confirmed_at`;
/** Orders confirmed and not cancelled. */
const confirmedSql = (entityId: number, weeks: Weeks): SQL => sql`
  select ${perWeek(CONFIRMED, weeks)} from sales_orders so
   where so.entity_id = ${entityId} and so.state <> 'cancelled' and ${inWeeks(CONFIRMED, weeks)}`;

const VISIT_START = sql`v.starts_at`;
/** Visits a person marked done, by the day they were for. */
const visitsDoneSql = (entityId: number, weeks: Weeks): SQL => sql`
  select ${perWeek(VISIT_START, weeks)} from schedule_slots v
   where v.entity_id = ${entityId} and v.state = 'done' and ${inWeeks(VISIT_START, weeks)}`;

const DELIVERED = sql`d.delivered_at`;
/** Dispatches that arrived. */
const deliveredSql = (entityId: number, weeks: Weeks): SQL => sql`
  select ${perWeek(DELIVERED, weeks)} from dispatches d
   where d.entity_id = ${entityId} and d.state = 'delivered' and ${inWeeks(DELIVERED, weeks)}`;

const CAME_IN = sql`o.created_at`;
/**
 * The leads that came in under a first-contact limit and whose first call is decided: made, or
 * late by now. In time are those called within the limit, the response times' own rule.
 */
const firstCallsSql = (entityId: number, weeks: Weeks, now: Date): SQL => sql`
  select ${perWeek(sql`f.came_in`, weeks)},
         (count(*) filter (where f.first_call <= f.until and ${inSpan(sql`f.came_in`, weeks.week)}))::int
           as this_week_in_time,
         (count(*) filter (where f.first_call <= f.until and ${inSpan(sql`f.came_in`, weeks.last)}))::int
           as last_week_in_time
    from (select o.created_at as came_in,
                 (select min(c.started_at) from calls c where c.opportunity_id = o.id) as first_call,
                 o.created_at + make_interval(mins => pl.first_contact_sla_minutes) as until
            from opportunities o
            join pipelines pl on pl.id = o.pipeline_id and pl.first_contact_sla_minutes is not null
           where o.entity_id = ${entityId} and o.archived_at is null and ${inWeeks(CAME_IN, weeks)}) f
   where f.first_call is not null or f.until <= ${at(now)}`;

interface PerWeek {
  this_week: number;
  last_week: number;
}

/**
 * This week from Monday to today beside last week to the same day, both days whole, for a reader of
 * the company's leads; a figure the reader has no grant for is null, never zero.
 */
export async function homeWeek(ctx: HomeCtx, now: Date = new Date()): Promise<HomeWeekDto> {
  const entityId = oneCompany(ctx);
  const { permissions } = ctx.principal;
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const from = periodStartOn('week', now);
  const lastFrom = addDays(from, -7);
  const days = istDaysBetween(istMidnight(from), now) + 1;
  const weeks: Weeks = {
    week: { from: istMidnight(from), to: homeToday(now).to },
    last: { from: istMidnight(lastFrom), to: istMidnight(addDays(lastFrom, days)) },
  };
  const read = async <Row extends PerWeek>(query: SQL): Promise<Row> => {
    const [row] = (await ctx.tx.execute(query)) as unknown as Row[];
    if (row === undefined) throw new DomainError('internal', 'a count answered no row');
    return row;
  };
  const counted = async (query: SQL) => {
    const n = await read(query);
    return { thisWeek: n.this_week, lastWeek: n.last_week };
  };
  const limitSet = await firstCallLimitSet(ctx, entityId);
  const calls = limitSet
    ? await read<PerWeek & { this_week_in_time: number; last_week_in_time: number }>(
        firstCallsSql(entityId, weeks, now),
      )
    : null;
  return HomeWeekDto.parse({
    entityId,
    from,
    lastFrom,
    days,
    ordersConfirmed: await counted(confirmedSql(entityId, weeks)),
    firstCallLimitSet: limitSet,
    firstCallsInTime:
      calls === null
        ? null
        : {
            thisWeek: { inTime: calls.this_week_in_time, of: calls.this_week },
            lastWeek: { inTime: calls.last_week_in_time, of: calls.last_week },
          },
    visitsDone: hasGrant(permissions, 'projects.read', 'entity')
      ? await counted(visitsDoneSql(entityId, weeks))
      : null,
    dispatchesDelivered: readsDispatches(ctx.principal)
      ? await counted(deliveredSql(entityId, weeks))
      : null,
  });
}
