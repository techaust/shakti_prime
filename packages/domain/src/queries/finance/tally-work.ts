import {
  hasGrant,
  TallyLastReadDto,
  TallyWorkCountsDto,
  TallyWorkCountsInput,
  TallyWorkInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { parseQueryInput } from '../parse-input';
import { moneyToGiveBack } from './give-back';
import { creditNotesDue } from './goods-credited';
import { namesRecord, requireQueue } from './reconciliation';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Tally work's tabs (docs/runs/phase7/vs-money.md point 8): what each of its five screens holds for
 * one company, counted as its own list reads it, under the caller's own policies. A matched record
 * is counted by its state alone: only linking gives it that state, and unlinking takes it away; what
 * another order took of what it left over is a match more. With
 * a search (`q`) the two lists of records count what it finds in them, as they do. `at` is the
 * clock: a month is over once the next has begun in India.
 */
export async function readTallyWorkCounts(
  ctx: Ctx,
  raw: unknown,
  at: Date = new Date(),
): Promise<TallyWorkCountsDto> {
  const input = parseQueryInput(TallyWorkCountsInput, raw, 'finance.tally_work.counts');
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
             where v.entity_id = ${input.entityId}
                   ${namesRecord(sql`v`, input.q)}) as "toMatch",
           (select count(*)::int from tally_snapshots s
             where s.entity_id = ${input.entityId} and s.state = 'held') as "heldChecks",
           ${
             hasGrant(ctx.principal.permissions, 'finance.cost.read', 'entity')
               ? months
               : sql`null::jsonb`
           } as "monthsToRecord",
           ${
             hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity')
               ? sql`(select count(*)::int ${moneyToGiveBack(input.entityId, input.q)})`
               : sql`0`
           } as "toGiveBack",
           ${
             hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity')
               ? sql`(select count(*)::int ${creditNotesDue(input.entityId, input.q)})`
               : sql`0`
           } as "creditNotes",
           (select count(*)::int from tally_vouchers v
             where v.entity_id = ${input.entityId} and v.state = 'linked'
                   ${namesRecord(sql`v`, input.q)})
           + (select count(*)::int from reconciliation_links r
                join tally_vouchers v on v.id = r.tally_voucher_id
               where r.entity_id = ${input.entityId} and r.part_of_id is not null
                 and not exists (select 1 from reconciliation_links u where u.reverses_id = r.id)
                     ${namesRecord(sql`v`, input.q)}) as matched`)) as unknown as Omit<
    TallyWorkCountsDto,
    'entityId'
  >[];
  return TallyWorkCountsDto.parse({ entityId: input.entityId, ...row });
}

/**
 * When Tally was last read for a company, for whoever matches its records: the time of the book
 * furthest behind among those a connector reads for it, one never read first, with its name when
 * there are several. A book's time is the last the connector reached it without a problem, or the
 * last records it sent (a book set back to be read again has sent none yet). With no book mapped
 * any more it is the last records any sent. The connector itself, its keys and its health stay with
 * Integration health.
 */
export async function readTallyLastRead(ctx: Ctx, raw: unknown): Promise<TallyLastReadDto> {
  const input = parseQueryInput(TallyWorkInput, raw, 'finance.tally_work.last_read');
  requireQueue(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    with books as (
      select m.tally_company as book,
             greatest(case when m.reachable and m.problem is null then m.reported_at end,
                      (select c.updated_at from tally_cursors c
                        where c.entity_id = m.entity_id and c.tally_company = m.tally_company
                          and c.last_alter_id > 0)) as at
        from tally_connector_companies m
       where m.entity_id = ${input.entityId})
    select b.book, (select count(*)::int from books) as books,
           case when b.book is not null then b.at
                else (select max(c.updated_at) from tally_cursors c
                       where c.entity_id = ${input.entityId} and c.last_alter_id > 0) end as at
      from (select 1) one
      left join lateral (select * from books order by at nulls first, book limit 1) b on true`)) as unknown as {
    book: string | null;
    books: number;
    at: string | Date | null;
  }[];
  return TallyLastReadDto.parse({
    entityId: input.entityId,
    lastReadAt: row?.at == null ? null : new Date(row.at).toISOString(),
    book: row !== undefined && row.books > 1 ? row.book : null,
  });
}
