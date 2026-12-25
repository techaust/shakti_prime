import {
  DispatchFoundDto,
  DispatchTabsDto,
  DispatchWorkPageDto,
  DomainError,
  FindDispatchesInput,
  ListDispatchWorkInput,
  PickBinsDto,
  ReadDispatchTabsInput,
  ReadPickBinsInput,
  TAB_COUNT_LIMIT,
  type DispatchState,
  type DispatchWorkRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { NAME_SIMILARITY } from '../name-match';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { dispatchNumber, matchesBySimilarity } from '../search-text';
import {
  ewayWarnBefore,
  lapsingDispatchWhere,
  readsDispatches,
  ROW_COLUMNS,
  ROW_JOINS,
  rowsOf,
  type RowFacts,
} from './dispatch';
import { dispatchHoldsOf } from './dispatch-holds';
import { blindCompanies, companiesOf, companyArray, idArray, liveCount } from './work-scope';

/**
 * The Dispatch screen's list, tabs and search, and the bins a picker walks to (vs-stock), for a
 * person who reads the company's stock or sends its dispatches. No read carries a value, a cost,
 * an amount due or a lender: what a dispatch waits for comes as `readDispatchHolds()`'s reasons,
 * as far as the reader may know them.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const TimeCursor = z.tuple([CursorTimeSchema, z.uuid()]);
/** When the first page was read, whether the last row's bill was lapsing, its time and its id. */
const RoadCursor = z.tuple([z.iso.datetime(), z.boolean(), CursorTimeSchema, z.uuid()]);

/** Refuses anyone who opens no dispatch page: an agent, or a reader of orders alone. */
function assertDispatchReader(ctx: Pick<Ctx, 'principal'>): void {
  if (!readsDispatches(ctx)) {
    throw new DomainError(
      'forbidden',
      `${ctx.principal.roleKey} reads no dispatch: inventory.stock.read or inventory.dispatch.write needed`,
      { permission: 'inventory.stock.read', scope: 'entity' },
    );
  }
}

type SortedRow = RowFacts & { sortKey: string; lapsing?: boolean };

interface LineCount {
  dispatchId: string;
  lines: number;
  linesPicked: number;
}

/** The rows with how much is picked and what each ready one waits for: two reads a page. */
async function workRowsOf(
  ctx: Ctx,
  rows: readonly RowFacts[],
  now: Date,
): Promise<DispatchWorkRowDto[]> {
  if (rows.length === 0) return [];
  const counts = (await ctx.tx.execute(sql`
    select l.dispatch_id as "dispatchId", count(*)::int as lines,
           (count(*) filter (where l.qty_picked >= l.qty))::int as "linesPicked"
      from dispatch_lines l
     where l.dispatch_id = any(${idArray(rows.map((r) => r.id))})
     group by l.dispatch_id`)) as unknown as LineCount[];
  const countOf = new Map(counts.map((c) => [c.dispatchId, c]));
  const ready = rows.filter((r) => r.state === 'ready').map((r) => r.id);
  const holds = await dispatchHoldsOf(ctx, ready, now);
  const warnBefore = ewayWarnBefore(now);
  return (await rowsOf(ctx, rows)).map((row) => ({
    ...row,
    lines: countOf.get(row.id)?.lines ?? 0,
    linesPicked: countOf.get(row.id)?.linesPicked ?? 0,
    holds: holds.get(row.id) ?? [],
    ewayLapsing:
      row.state === 'in_transit' &&
      row.ewayValidUntil !== null &&
      new Date(row.ewayValidUntil) <= warnBefore,
  }));
}

type WorkInput = z.output<typeof ListDispatchWorkInput>;

const TO_DO_STATES = { to_pick: ['draft'], ready: ['ready'] } as const;

/** A list of states as SQL. */
const states = (list: readonly DispatchState[]): SQL =>
  sql.join(
    list.map((s) => sql`${s}`),
    sql`, `,
  );

/** To do: what is to be picked or ready to leave, whoever waits longest first. */
function toDoQuery(input: WorkInput, scope: SQL): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const wanted = input.kind === undefined ? ['draft', 'ready'] : TO_DO_STATES[input.kind];
  return sql`
    select ${ROW_COLUMNS}, ${microsecondText(sql`d.created_at`)} as "sortKey"
      from dispatches d ${ROW_JOINS}
     where ${scope} and d.state in (${states(wanted as DispatchState[])})
       ${after === undefined ? sql`` : sql`and (d.created_at, d.id) > (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by d.created_at, d.id
     limit ${input.limit + 1}`;
}

/**
 * On the road: a bill that has lapsed or is about to first, the soonest to end leading, then the
 * rest, the longest on the road first. Later pages are ordered as the first was, by its own time
 * and the bills recorded by then, so a bill that comes near its end, or is renewed, while someone
 * reads moves no row across a page.
 */
function onTheRoadQuery(input: WorkInput, scope: SQL, asOf: Date): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(RoadCursor, input.cursor);
  return sql`
    with road as materialized (
      select d.id, coalesce(b.valid_until <= ${ewayWarnBefore(asOf).toISOString()}::timestamptz, false) as lapsing,
             b.valid_until, d.departed_at
        from dispatches d
        left join lateral (
          select e.valid_until from eway_bills e
           where e.dispatch_id = d.id and e.recorded_at <= ${asOf.toISOString()}::timestamptz
           order by e.recorded_at desc, e.id desc
           limit 1) b on true
       where ${scope} and ${input.billEnds === true ? lapsingDispatchWhere(asOf) : sql`d.state = 'in_transit'`}),
    sorted as (
      select r.id, r.lapsing, case when r.lapsing then r.valid_until else r.departed_at end as at
        from road r)
    select ${ROW_COLUMNS}, s.lapsing, ${microsecondText(sql`s.at`)} as "sortKey"
      from sorted s join dispatches d on d.id = s.id ${ROW_JOINS}
     where true
       ${
         after === undefined
           ? sql``
           : sql`and (not s.lapsing, s.at, s.id)
                       > (${!after[1]}::boolean, ${cursorTime(after[2])}, ${after[3]}::uuid)`
       }
     order by not s.lapsing, s.at, s.id
     limit ${input.limit + 1}`;
}

/** Delivered on any day, the newest first: each company's newest, then the newest of those. */
function deliveredQuery(input: WorkInput, companies: readonly number[]): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const day = (date: string, plus: number) =>
    sql`((${date}::date + ${plus}::int)::timestamp at time zone 'Asia/Kolkata')`;
  return sql`
    select ${ROW_COLUMNS}, ${microsecondText(sql`d.delivered_at`)} as "sortKey"
      from unnest(${companyArray(companies)}) as e(id)
      cross join lateral (
        select d.* from dispatches d
         where d.entity_id = e.id and d.state = 'delivered'
           ${input.hubId === undefined ? sql`` : sql`and d.from_warehouse_id = ${input.hubId}`}
           ${input.from === undefined ? sql`` : sql`and d.delivered_at >= ${day(input.from, 0)}`}
           ${input.to === undefined ? sql`` : sql`and d.delivered_at < ${day(input.to, 1)}`}
           ${after === undefined ? sql`` : sql`and (d.delivered_at, d.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
         order by d.delivered_at desc, d.id desc
         limit ${input.limit + 1}) d
      ${ROW_JOINS}
     order by d.delivered_at desc, d.id desc
     limit ${input.limit + 1}`;
}

/**
 * The Dispatch list (vs-stock), a page of one tab, over a company or every company of the request:
 * each row with how much of it is picked and, when it is ready, everything that keeps it from
 * leaving, as `readDispatchHolds()` answers the same reader.
 */
export async function listDispatchWork(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchWorkPageDto> {
  const input = parseQueryInput(ListDispatchWorkInput, rawInput, 'inventory.dispatch.work');
  const companies = companiesOf(ctx, input.entityId);
  assertDispatchReader(ctx);
  const scope = sql`d.entity_id = any(${companyArray(companies)})
    ${input.hubId === undefined ? sql`` : sql`and d.from_warehouse_id = ${input.hubId}`}`;
  const road = input.view === 'on_the_road';
  const asOf =
    road && input.cursor !== undefined ? new Date(decodeCursor(RoadCursor, input.cursor)[0]) : now;
  const query =
    input.view === 'to_do'
      ? toDoQuery(input, scope)
      : road
        ? onTheRoadQuery(input, scope, asOf)
        : deliveredQuery(input, companies);
  const rows = (await ctx.tx.execute(query)) as unknown as SortedRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const cursorOf = (row: SortedRow) =>
    road
      ? encodeCursor([asOf.toISOString(), row.lapsing === true, row.sortKey, row.id])
      : encodeCursor([row.sortKey, row.id]);
  return DispatchWorkPageDto.parse({
    items: await workRowsOf(ctx, page, now),
    nextCursor: rows.length > input.limit && last !== undefined ? cursorOf(last) : null,
  });
}

/** The numbers beside Dispatch's tabs, each up to `TAB_COUNT_LIMIT`. */
export async function readDispatchTabs(ctx: Ctx, rawInput: unknown): Promise<DispatchTabsDto> {
  const input = parseQueryInput(ReadDispatchTabsInput, rawInput, 'inventory.dispatch.tabs');
  const companies = companiesOf(ctx, input.entityId);
  assertDispatchReader(ctx);
  const counted = (list: readonly DispatchState[]): SQL => sql`(
      select count(*)::int from (
        select 1 from dispatches d
         where d.entity_id = any(${companyArray(companies)}) and d.state in (${states(list)})
         limit ${TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted(['draft', 'ready'])} as "toDo", ${counted(['in_transit'])} as "onTheRoad",
           ${counted(['delivered'])} as delivered`)) as unknown as DispatchTabsDto[];
  return DispatchTabsDto.parse(row);
}

/**
 * Finds dispatches of any age by their number, their challan's, their order's or their customer's
 * name, the closest first (vs-stock). The candidates come from the definer
 * `app.dispatch_find_ids()`, which applies the dispatches' own read rule; the rows are read here
 * under the policies. `states` narrows them, as a return's search takes delivered ones alone.
 */
export async function findDispatches(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchFoundDto> {
  const input = parseQueryInput(FindDispatchesInput, rawInput, 'inventory.dispatch.find');
  companiesOf(ctx, input.entityId);
  assertDispatchReader(ctx);
  const similarity = matchesBySimilarity(input.q) ? NAME_SIMILARITY : null;
  const wanted = input.states === undefined ? null : `{${input.states.join(',')}}`;
  const rows = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}
      from app.dispatch_find_ids(${input.q}::text, ${dispatchNumber(input.q) ?? null}::integer,
                                 ${similarity}::real, ${input.entityId ?? null}::smallint,
                                 ${wanted}::text[], ${input.limit + 1}::integer)
             with ordinality as found(id, n)
      join dispatches d on d.id = found.id
      ${ROW_JOINS}
     order by found.n`)) as unknown as RowFacts[];
  return DispatchFoundDto.parse({
    items: await workRowsOf(ctx, rows.slice(0, input.limit), now),
    more: rows.length > input.limit,
  });
}

/**
 * The bins each line of a dispatch is picked from at its hub (vs-stock, the picking screen), for a
 * holder of `inventory.stock.read`: for an order's dispatch, the bins its line's active holds are
 * in with what each holds, which is what `app.dispatch_pick()` takes; for a transfer, which has no
 * holds, the hub's storage bins with free stock of the item, the fullest first. While a live count
 * hides the item's bins there from the reader, the line says so.
 */
export async function readPickBins(ctx: Ctx, rawInput: unknown): Promise<PickBinsDto> {
  const input = parseQueryInput(ReadPickBinsInput, rawInput, 'inventory.dispatch.pick_bins');
  companiesOf(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const blind = await blindCompanies(ctx);
  const lines = (await ctx.tx.execute(sql`
    select l.id as "lineId", coalesce(x.bins, '[]') as bins,
           ${
             blind.length > 0
               ? sql`exists (select 1 from stock_counts c
                              where c.entity_id = any(${companyArray(blind)})
                                and c.entity_id = d.entity_id and c.warehouse_id = d.from_warehouse_id
                                and ${liveCount}
                                and (c.scope_item_ids is null or l.item_id = any(c.scope_item_ids)))`
               : sql`false`
           } as counted
      from dispatches d
      join dispatch_lines l on l.dispatch_id = d.id
      left join lateral (
        select json_agg(json_build_object('binId', b.id, 'code', b.code,
                                          'qty', s.qty::numeric(12, 3)::text)
                        order by s.qty desc, b.code, b.id) as bins
          from (select r.bin_id, sum(r.qty) as qty
                  from reservations r
                 where d.kind <> 'transfer' and r.state = 'active'
                   and r.sales_order_line_id = l.sales_order_line_id and r.item_id = l.item_id
                   and r.warehouse_id = d.from_warehouse_id
                 group by r.bin_id
                union all
                select k.bin_id, k.qty_on_hand - k.qty_reserved
                  from stock_balances k join bins kb on kb.id = k.bin_id
                 where d.kind = 'transfer' and kb.kind = 'storage' and k.entity_id = d.entity_id
                   and k.item_id = l.item_id and k.warehouse_id = d.from_warehouse_id
                   and k.qty_on_hand > k.qty_reserved) s
          join bins b on b.id = s.bin_id) x on true
     where d.id = ${input.dispatchId} and d.entity_id = ${input.entityId}
     order by l.position`)) as unknown as PickBinsDto['lines'];
  if (lines.length === 0) {
    throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
      reason: 'dispatch_missing',
    });
  }
  return PickBinsDto.parse({ dispatchId: input.dispatchId, lines });
}
