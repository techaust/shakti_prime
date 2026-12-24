import { DomainError, hasGrant, TierListDto, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission, checkPerson, isPerson } from '../../command/run-command';
import { readsNoOrderAmounts } from '../../privacy/order-amounts';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Whether a caller reads the prices, for a command that tells of them only then. */
export const mayReadPrices = (principal: Principal): boolean =>
  isPerson(principal) &&
  hasGrant(principal.permissions, 'pricing.read', 'entity') &&
  !readsNoOrderAmounts(principal);

/**
 * Who the reads of Prices and items answer: a person who reads the selling prices and the amounts
 * of the orders they see. The Inventory Manager reads an order without its prices, and a price
 * beside its quantities would give them back. The database asks the same of every caller
 * (`app.require_price_reader()`), so a read that forgot this check would still be refused.
 */
export function checkPriceReader(principal: Principal, query: string): void {
  checkPerson(principal, query);
  checkPermission(principal, 'pricing.read', 'entity');
  if (readsNoOrderAmounts(principal)) {
    throw new DomainError('forbidden', `${query} is for people who read their orders' amounts`);
  }
}

/** The database's own check, for the `where` of a read that goes through no definer. */
export const readsPrices: SQL = sql`(select app.require_price_reader())`;

export function requireCompany(ctx: Ctx, entityId: number | undefined): void {
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * The price tiers in use by name, each with the list that prices it on `today`: the company's own
 * where one is in force, else the group's; with no company, the group's (`livePriceList()`'s rule,
 * for every tier at once).
 */
export async function tierLists(
  ctx: Ctx,
  entityId: number | undefined,
  today: string,
): Promise<TierListDto[]> {
  const rows = (await ctx.tx.execute(sql`
    select tier_id as "tierId", tier_code as "tierCode", tier_name as "tierName",
           price_list_id as "priceListId", list_entity_id as "listEntityId",
           effective_from::text as "effectiveFrom"
      from app.price_lists_in_force(${entityId ?? null}::smallint, ${today}::date)`)) as unknown[];
  return rows.map((row) => TierListDto.parse(row));
}

/** The companies of the request with a list of their own in force today. */
export async function ownListCompanies(ctx: Ctx, today: string): Promise<number[]> {
  const rows = (await ctx.tx.execute(sql`
    select distinct pl.entity_id as id
      from price_lists pl join price_tiers t on t.id = pl.tier_id
     where ${readsPrices}
       and pl.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::int[])
       and t.is_active and t.archived_at is null
       and pl.archived_at is null and pl.approved_at is not null
       and pl.effective_from <= ${today}::date
       and (pl.effective_to is null or pl.effective_to > ${today}::date)
     order by 1`)) as unknown as { id: number }[];
  return rows.map((row) => row.id);
}
