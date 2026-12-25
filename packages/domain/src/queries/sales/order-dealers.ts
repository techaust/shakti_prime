import {
  DomainError,
  ListOrderDealersInput,
  ORDER_DEALERS_SHOWN,
  OrderDealerDto,
  OrderDealersDto,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import { checkPermission, checkPerson } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { parseQueryInput } from '../parse-input';
import { customerMatches, uuidList } from './customer-matches';
import { livePriceList, quoteTier } from './quote-facts';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Filter = z.output<typeof ListOrderDealersInput>;

interface DealerRow {
  accountId: string;
  entityId: number;
  name: string;
  tierId: string | null;
  village: string | null;
  ownerName: string | null;
}

/**
 * The dealers the caller may make an order for, by name, unexecuted so the plan can be read
 * (`tests/spike/orders-explain.ts`): those they read (RLS) whose relationship with the company is
 * within their `sales.order.create`, as the command asks.
 */
export const orderDealersQuery = (ctx: Ctx, accounts: readonly string[] | null) => sql`
  select a.id as "accountId", ae.entity_id as "entityId", a.name, a.tier_id as "tierId",
         (select cs.village from customer_sites cs
           where cs.account_id = a.id and cs.archived_at is null and cs.village is not null
           order by cs.created_at, cs.id limit 1) as village,
         (select p.display_name from principals p where p.id = ae.owner_id) as "ownerName"
    from accounts a
    join account_entities ae on ae.account_id = a.id
   where a.type = 'dealer' and a.archived_at is null
     and ae.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::int[])
     and app.scope_ok('sales.order.create', ae.owner_id, ae.team_id)
     ${accounts === null ? sql`` : sql`and a.id = any(${uuidList(accounts)})`}
   order by lower(a.name), a.id, ae.entity_id
   limit ${ORDER_DEALERS_SHOWN + 1}`;

/** One request context's dealers, each with the price list an order would be priced from today. */
async function readDealers(ctx: Ctx, input: Filter, now: Date) {
  const query = 'sales.order.dealers';
  checkPerson(ctx.principal, query);
  checkPermission(ctx.principal, 'crm.account.read', 'own');
  checkPermission(ctx.principal, 'sales.order.create', 'own');
  const accounts = input.q === undefined ? null : await customerMatches(ctx, input.q);
  const found = (await ctx.tx.execute(orderDealersQuery(ctx, accounts))) as unknown as DealerRow[];
  const read = { ...ctx, now };
  const today = istCalendarDate(now);
  const priced = new Map<string, Pick<OrderDealerDto, 'tierName' | 'listInUse'>>();
  const dealers: OrderDealerDto[] = [];
  for (const { tierId, ...dealer } of found.slice(0, ORDER_DEALERS_SHOWN)) {
    // The dealers share a few lists, each looked up once by the rules the order is priced by.
    const key = `${String(dealer.entityId)} ${tierId ?? ''}`;
    let list = priced.get(key);
    if (list === undefined) {
      const tier = await quoteTier(read, { accountTierId: tierId, accountType: 'dealer' });
      list = {
        tierName: tier?.name ?? null,
        listInUse:
          tier !== null && (await livePriceList(read, tier.id, dealer.entityId, today)) !== null,
      };
      priced.set(key, list);
    }
    dealers.push(OrderDealerDto.parse({ ...dealer, ...list }));
  }
  return { dealers, more: found.length > ORDER_DEALERS_SHOWN };
}

/**
 * Who a dealer's order is for (`/orders/new` with no dealer): the dealers the person may order for,
 * the first by name, or those a search finds by name, village or phone. A team reader's page of
 * several companies is read company by company.
 */
export async function listOrderDealers(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<OrderDealersDto> {
  const input = parseQueryInput(ListOrderDealersInput, rawInput, 'sales.order.dealers');
  if (input.entityId !== undefined && !principal.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const parts = await readAcrossCompanies(
    principal,
    ['crm.account.read'],
    input.entityId,
    read,
    (ctx) => readDealers(ctx, input, now),
  );
  const all = parts
    .flatMap((part) => part.dealers)
    .sort((a, b) => a.name.localeCompare(b.name) || a.entityId - b.entityId);
  return OrderDealersDto.parse({
    dealers: all.slice(0, ORDER_DEALERS_SHOWN),
    more: all.length > ORDER_DEALERS_SHOWN || parts.some((part) => part.more),
  });
}
