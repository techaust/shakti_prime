import {
  CountDifferencesDto,
  CountTabsDto,
  CountWorkPageDto,
  hasGrant,
  ListCountWorkInput,
  ReadCountDifferencesInput,
  ReadCountTabsInput,
  TAB_COUNT_LIMIT,
  type CountWorkRowDto,
  type CountWorkView,
  type StockCountProgressDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { varianceMilli } from '../../commands/inventory/counts-plan';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import {
  COUNT_ROW_JOINS,
  COUNT_ROW_SELECT,
  countInState,
  readReviewLines,
  toRowDto,
  type CountRowRaw,
} from './counts';
import {
  companiesOf,
  companyArray,
  countsBlind,
  idArray,
  liveCount,
  liveStates,
} from './work-scope';

/**
 * The Stock counts list (vs-stock), for anyone who reads stock or counts it: how far each count
 * has come, and what a posted one corrected. The count stays blind: neither the list nor its tabs
 * read what the ledger expects, and how many items differ before posting is a read of its own for
 * `inventory.stock.adjust`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const ListCursor = z.tuple([CursorTimeSchema, z.uuid()]);

/** The counts of a tab, over `c`: the live ones, or those posted or cancelled. */
const countView = (view: CountWorkView): SQL =>
  view === 'open' ? liveCount : sql`c.state in ('posted', 'cancelled')`;

function assertCountReader(ctx: Ctx): void {
  if (!hasGrant(ctx.principal.permissions, 'inventory.count.record', 'entity')) {
    checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  }
}

interface Extra {
  id: string;
  progress: StockCountProgressDto | null;
  itemsCorrected: number | null;
}

/** The page's progress and results, for what this reader may know of them. */
async function extrasOf(ctx: Ctx, ids: readonly string[]): Promise<Map<string, Extra>> {
  if (ids.length === 0) return new Map();
  const grants = ctx.principal.permissions;
  // Whom `app.stock_count_progress()` answers.
  const readsProgress =
    hasGrant(grants, 'inventory.count.record', 'entity') ||
    hasGrant(grants, 'inventory.stock.adjust', 'entity');
  // The ledger is read with `inventory.stock.read`; a live count of the hub hides some of it from
  // a counter, for whom the number would then be too small.
  const corrected = !hasGrant(grants, 'inventory.stock.read', 'entity')
    ? sql`null::int`
    : sql`case when c.state = 'posted'
             ${
               countsBlind(ctx.principal)
                 ? sql`and not exists (select 1 from stock_counts l
                                        where l.entity_id = c.entity_id and l.warehouse_id = c.warehouse_id
                                          and l.state in (${liveStates}))`
                 : sql``
             }
             then (select count(distinct (m.item_id, coalesce(m.from_bin_id, m.to_bin_id)))::int from stock_movements m
                    where m.ref_type = 'stock_count' and m.ref_id = c.id
                      and m.entity_id = c.entity_id) end`;
  const progress = !readsProgress
    ? sql`null::json`
    : sql`case when ${liveCount}
             then (select json_build_object('itemsInBins', p.items_in_bins, 'toCount', p.to_count,
                                            'recountOpen', p.recount_open)
                     from app.stock_count_progress(c.id) p) end`;
  const rows = (await ctx.tx.execute(sql`
    select c.id, ${progress} as progress, ${corrected} as "itemsCorrected"
      from stock_counts c where c.id = any(${idArray(ids)})`)) as unknown as Extra[];
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * A page of open counts, the newest started first, or of finished ones, the last finished first,
 * over a company or every company of the request.
 */
export async function listCountWork(ctx: Ctx, rawInput: unknown): Promise<CountWorkPageDto> {
  const input = parseQueryInput(ListCountWorkInput, rawInput, 'inventory.count.work');
  const companies = companiesOf(ctx, input.entityId);
  assertCountReader(ctx);
  const at = input.view === 'open' ? sql`c.started_at` : sql`coalesce(c.posted_at, c.cancelled_at)`;
  const after = input.cursor === undefined ? undefined : decodeCursor(ListCursor, input.cursor);
  const rows = (await ctx.tx.execute(sql`
    select ${COUNT_ROW_SELECT}, ${microsecondText(at)} as "sortKey"
      from stock_counts c ${COUNT_ROW_JOINS}
     where c.entity_id = any(${companyArray(companies)}) and ${countView(input.view)}
       ${input.state === undefined ? sql`` : sql`and ${countInState(input.state)}`}
       ${after === undefined ? sql`` : sql`and (${at}, c.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by ${at} desc, c.id desc
     limit ${input.limit + 1}`)) as unknown as (CountRowRaw & { sortKey: string })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const extras = await extrasOf(
    ctx,
    page.map((r) => r.id),
  );
  return CountWorkPageDto.parse({
    items: page.map((r): CountWorkRowDto => {
      const extra = extras.get(r.id);
      // The cursor's key stays out of the row.
      const row: Partial<typeof r> = { ...r };
      delete row.sortKey;
      return {
        ...toRowDto(row as CountRowRaw),
        progress: extra?.progress ?? null,
        itemsCorrected: extra?.itemsCorrected ?? null,
      };
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.sortKey, last.id])
        : null,
  });
}

/** The numbers beside the tabs of Stock counts, each up to `TAB_COUNT_LIMIT`. */
export async function readCountTabs(ctx: Ctx, rawInput: unknown): Promise<CountTabsDto> {
  const input = parseQueryInput(ReadCountTabsInput, rawInput, 'inventory.count.tabs');
  const companies = companiesOf(ctx, input.entityId);
  assertCountReader(ctx);
  const counted = (view: CountWorkView): SQL => sql`(
      select count(*)::int from (
        select 1 from stock_counts c
         where c.entity_id = any(${companyArray(companies)}) and ${countView(view)}
         limit ${TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted('open')} as open, ${counted('finished')} as finished`)) as unknown as CountTabsDto[];
  return CountTabsDto.parse(row);
}

/**
 * How many items differ in each of these counts while it waits for review, for a holder of
 * `inventory.stock.adjust` alone: the review's own lines and its own rule (`varianceMilli()`). An
 * item counted in two bins is two, as everywhere in a count. A count in another state (one with an
 * item asked for again is being counted), or of a company outside the request, is left out.
 */
export async function readCountDifferences(
  ctx: Ctx,
  rawInput: unknown,
): Promise<CountDifferencesDto> {
  const input = parseQueryInput(ReadCountDifferencesInput, rawInput, 'inventory.count.differences');
  checkPermission(ctx.principal, 'inventory.stock.adjust', 'entity');
  const waiting = (await ctx.tx.execute(sql`
    select c.id from stock_counts c
     where c.id = any(${idArray(input.countIds)}) and ${countInState('review')}
       and c.entity_id = any(${companyArray(ctx.entityIds)})
     order by c.started_at desc, c.id desc`)) as unknown as { id: string }[];
  const counts: CountDifferencesDto['counts'] = [];
  for (const { id } of waiting) {
    const lines = await readReviewLines(ctx.tx, id);
    // A line nobody counted has no variance.
    const differ = lines.filter((l) => (varianceMilli(l) ?? 0) !== 0);
    counts.push({
      countId: id,
      itemsDiffer: new Set(differ.map((l) => `${l.binId}/${l.itemId}`)).size,
    });
  }
  return CountDifferencesDto.parse({ counts });
}
