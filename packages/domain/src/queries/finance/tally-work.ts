import {
  hasGrant,
  TallyLastReadDto,
  TallyWorkCountsDto,
  TallyWorkInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { parseQueryInput } from '../parse-input';
import { requireQueue } from './reconciliation';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Tally work's tabs (docs/runs/phase7/vs-money.md point 8): what each of its four screens holds for
 * one company, counted as its own list reads it, under the caller's own policies. `at` is the
 * clock: a month is over once the next has begun in India.
 */
export async function readTallyWorkCounts(
  ctx: Ctx,
  raw: unknown,
  at: Date = new Date(),
): Promise<TallyWorkCountsDto> {
  const input = parseQueryInput(TallyWorkInput, raw, 'finance.tally_work.counts');
  requireQueue(ctx, input.entityId);
  const thisMonth = `${istCalendarDate(at).slice(0, 7)}-01`;
  const months = sql`(
      select jsonb_build_object('months', count(*), 'oldest', to_char(min(m.day), 'YYYY-MM'))
        from generate_series(
               coalesce((select date_trunc('month', min(k.month_end)::timestamp)
                           from stock_valuation_checks k where k.entity_id = ${input.entityId}),
                        ${thisMonth}::timestamp - interval '1 month'),
               ${thisMonth}::timestamp - interval '1 month', interval '1 month') as m(day)
       where not exists (select 1 from stock_valuation_checks k
                          where k.entity_id = ${input.entityId}
                            and k.month_end = (m.day + interval '1 month - 1 day')::date))`;
  const [row] = (await ctx.tx.execute(sql`
    select (select count(*)::int from unlinked_vouchers v
             where v.entity_id = ${input.entityId}) as "toMatch",
           (select count(*)::int from tally_snapshots s
             where s.entity_id = ${input.entityId} and s.state = 'held') as "heldChecks",
           ${
             hasGrant(ctx.principal.permissions, 'finance.cost.read', 'entity')
               ? months
               : sql`null::jsonb`
           } as "monthsToRecord",
           (select count(*)::int
              from tally_vouchers v
              join reconciliation_links l
                on l.tally_voucher_id = v.id and l.reverses_id is null
               and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id)
             where v.entity_id = ${input.entityId} and v.state = 'linked') as matched`)) as unknown as Omit<
    TallyWorkCountsDto,
    'entityId'
  >[];
  return TallyWorkCountsDto.parse({ entityId: input.entityId, ...row });
}

/**
 * When Tally was last read for a company, for whoever matches its records: the last time the
 * connector reached one of its books without a problem, or the last records it sent (a book set
 * back to be read again has sent none yet). The connector itself, its keys and its health stay
 * with Integration health.
 */
export async function readTallyLastRead(ctx: Ctx, raw: unknown): Promise<TallyLastReadDto> {
  const input = parseQueryInput(TallyWorkInput, raw, 'finance.tally_work.last_read');
  requireQueue(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select greatest(
             (select max(m.reported_at) from tally_connector_companies m
               where m.entity_id = ${input.entityId} and m.reachable and m.problem is null),
             (select max(c.updated_at) from tally_cursors c
               where c.entity_id = ${input.entityId} and c.last_alter_id > 0)) as at`)) as unknown as {
    at: string | Date | null;
  }[];
  return TallyLastReadDto.parse({
    entityId: input.entityId,
    lastReadAt: row?.at == null ? null : new Date(row.at).toISOString(),
  });
}
