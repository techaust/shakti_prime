import { hasGrant, LIVE_STOCK_COUNT_STATES, type HiddenHubDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { assertEntityInScope } from '../../commands/imports/shared';

/**
 * What the stock, dispatch and count lists share (vs-stock): the companies a list reads, and what
 * a counter may not see while a count is live.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The companies a list reads: the one it is given, which must be of the request, or all of the
 * request's. A request over several companies carries the rights held in every one of them
 * (`intersectGrants()`), so the caller's check of a right covers each.
 */
export function companiesOf(ctx: Pick<Ctx, 'entityIds'>, entityId: number | undefined): number[] {
  if (entityId === undefined) return [...ctx.entityIds];
  assertEntityInScope(ctx.entityIds, entityId);
  return [entityId];
}

export const companyArray = (companies: readonly number[]): SQL =>
  sql`${`{${companies.join(',')}}`}::smallint[]`;

export const idArray = (ids: readonly string[]): SQL => sql`${`{${ids.join(',')}}`}::uuid[]`;

/** One item in one company, as the lists' second reads take a page of them. */
export interface CompanyItem {
  entityId: number;
  itemId: string;
}

/** The page's items as rows `w (entity_id, item_id)`. */
export function companyItems(items: readonly CompanyItem[]): SQL {
  return sql`unnest(${companyArray(items.map((i) => i.entityId))}, ${idArray(items.map((i) => i.itemId))})
             as w(entity_id, item_id)`;
}

export const companyItemKey = (i: CompanyItem): string => `${String(i.entityId)}/${i.itemId}`;

/**
 * The companies of the request in which the counts stay blind for this person, as
 * `app.stock_count_hidden()` decides it row by row. Over several companies the request carries only
 * the rights held in every one, and a counter of one alone still counts blind there, so the
 * database, which knows each role, is asked.
 */
export async function blindCompanies(
  ctx: Pick<Ctx, 'tx' | 'principal' | 'entityIds'>,
): Promise<readonly number[]> {
  const { permissions, entityIds } = ctx.principal;
  if (hasGrant(permissions, 'inventory.stock.adjust', 'entity')) return [];
  if (hasGrant(permissions, 'inventory.count.record', 'own')) return ctx.entityIds;
  if (entityIds.length <= 1) return [];
  const [row] = (await ctx.tx.execute(sql`
    select app.stock_count_blind() as companies`)) as unknown as { companies: number[] }[];
  return row?.companies ?? [];
}

/** The states of a live count. */
export const liveStates: SQL = sql.join(
  LIVE_STOCK_COUNT_STATES.map((state) => sql`${state}`),
  sql`, `,
);

/** A live count, over the alias `c` (stock_counts). */
export const liveCount: SQL = sql`c.state in (${liveStates})`;

/**
 * The hubs whose stock a live count hides from this person, so the screen says so rather than that
 * the hub holds none; none for anyone the counts are not blind for.
 */
export async function hiddenHubsOf(
  ctx: Ctx,
  companies: readonly number[],
  hubId?: string,
): Promise<HiddenHubDto[]> {
  const blind = await blindCompanies(ctx);
  const hidden = companies.filter((id) => blind.includes(id));
  if (hidden.length === 0) return [];
  return (await ctx.tx.execute(sql`
    select c.entity_id as "entityId", w.id as "hubId", w.name as "hubName"
      from stock_counts c join warehouses w on w.id = c.warehouse_id
     where c.entity_id = any(${companyArray(hidden)}) and ${liveCount}
       ${hubId === undefined ? sql`` : sql`and c.warehouse_id = ${hubId}`}
     order by w.code, c.entity_id`)) as unknown as HiddenHubDto[];
}
