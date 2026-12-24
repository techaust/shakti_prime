import {
  CountCustomerViewsInput,
  CustomerViewCountsDto,
  hasGrant,
  ListCustomersWithWorkInput,
  type CustomerPageDto,
  type CustomerRowDto,
  type CustomerView,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { openWorkSql, pressingWorkSql } from './customer-work';
import { openPairPlaces } from './duplicates';
import { seesOrdersWithoutPrices } from '../sales/orders-without-prices';
import {
  checkCustomerRead,
  CUSTOMER_READ,
  customerRows,
  customersAmong,
  type CustomersAmong,
} from './customers';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The views of the customers list a reader is offered (vs-customers point 12): what is open for
 * whoever reads leads or projects, so not for a reader of orders without their prices, whose list
 * opens at the dealers; and the pairs that may be one for whoever may join them.
 */
export function customerViewsOf(principal: Principal): readonly CustomerView[] {
  const holds = (key: 'crm.lead.read' | 'projects.read') =>
    hasGrant(principal.permissions, key, 'own');
  const joins =
    hasGrant(principal.permissions, 'crm.lead.merge', 'team') ||
    hasGrant(principal.permissions, 'crm.lead.merge', 'entity');
  return [
    ...(holds('crm.lead.read') || holds('projects.read') ? (['with_work'] as const) : []),
    'dealers',
    'all',
    ...(joins ? (['may_be_same'] as const) : []),
  ];
}

const WORK_SORT_KEYS: SortKeys<'at'> = {
  at: { expr: sql`v.at`, type: 'timestamptz', nullable: false },
};
/** What waits longest first; the thing that is open has its own id, so no two rows share a place. */
const workOrder = () =>
  keysetOrder(WORK_SORT_KEYS, sql`v.id`, undefined, { column: 'at', direction: 'asc' });

/**
 * The customers with open work (`openWorkSql()`), the one whose work waits longest first, one row
 * per customer and company, a team reader's company by company. It starts from what is open, never
 * from the customers.
 */
export async function listCustomersWithWorkAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<CustomerPageDto> {
  const input = parseQueryInput(ListCustomersWithWorkInput, rawInput, 'crm.customers.with_work');
  const parts = await readAcrossCompanies(principal, CUSTOMER_READ, undefined, read, (ctx) =>
    readWithWork(ctx, input, now),
  );
  const order = workOrder();
  const { rows, more } = mergeParts(order, parts, input.limit);
  return {
    // A lead's customer is always readable to whoever reads the lead (AUDIT M25); one that is not
    // is left out rather than shown half-empty.
    items: rows.flatMap((r) => (r.item === undefined ? [] : [r.item])),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
    truncated: parts.some((p) => p.truncated),
  };
}

type WorkInput = z.output<typeof ListCustomersWithWorkInput>;

async function readWithWork(ctx: Ctx, input: WorkInput, now: Date) {
  checkCustomerRead(ctx);
  const among = await customersAmong(ctx, input);
  const found = (await ctx.tx.execute(withWorkQuery(ctx, input, among))) as unknown as {
    account_id: string;
    entity_id: number;
    id: string;
    place: string;
  }[];
  const page = found.slice(0, input.limit);
  const ae = schema.accountEntities;
  const a = schema.accounts;
  const customers =
    page.length === 0
      ? []
      : await ctx.tx
          .select({
            id: ae.id,
            accountId: a.id,
            entityId: ae.entityId,
            name: a.name,
            type: a.type,
            ownerId: ae.ownerId,
          })
          .from(ae)
          .innerJoin(a, eq(a.id, ae.accountId))
          .where(
            inArray(
              ae.accountId,
              page.map((r) => r.account_id),
            ),
          );
  const key = (accountId: string, entityId: number) => `${accountId}:${String(entityId)}`;
  const shown = new Set(page.map((r) => key(r.account_id, r.entity_id)));
  const items = await customerRows(
    ctx,
    customers.filter((c) => shown.has(key(c.accountId, c.entityId))),
    now,
  );
  const byCustomer = new Map(items.map((item) => [key(item.accountId, item.entityId), item]));
  return {
    rows: page.map((r): { place: RowPlace; item: CustomerRowDto | undefined } => ({
      place: { value: r.place, id: r.id },
      item: byCustomer.get(key(r.account_id, r.entity_id)),
    })),
    more: found.length > input.limit,
    truncated: among.truncated,
  };
}

/** A set of `(account_id, entity_id, …)` less the customers that do not meet the filters. */
const meeting = (work: SQL, where: SQL | undefined): SQL =>
  where === undefined
    ? work
    : sql`select w.* from (${work}) w
            join account_entities
              on ${schema.accountEntities.accountId} = w.account_id
             and ${schema.accountEntities.entityId} = w.entity_id
            join accounts on ${schema.accounts.id} = w.account_id
           where ${where}`;

/**
 * The customers a search found, which the work is then read for alone. Not for a reader of orders
 * without their prices: given customers, `openWorkSql()` adds those orders, which this view lacks.
 */
const startFrom = (ctx: Ctx, candidates: readonly string[] | undefined) =>
  seesOrdersWithoutPrices(ctx.principal) ? undefined : candidates;

/** The statement that finds a page of the view, so its plan can be read. */
export function withWorkQuery(
  ctx: Ctx,
  input: Pick<WorkInput, 'cursor' | 'limit'>,
  { where, candidates }: Pick<CustomersAmong, 'where' | 'candidates'>,
): SQL {
  const order = workOrder();
  return sql`
    select v.account_id, v.entity_id, v.id, ${sortText(order)} as place
      from (${meeting(pressingWorkSql(openWorkSql(ctx, startFrom(ctx, candidates))), where)}) v
     where ${afterCursor(order, input.cursor) ?? sql`true`}
     order by ${sql.join(orderTerms(order), sql`, `)}
     limit ${input.limit + 1}`;
}

/** The statement that counts the customers with open work, so its plan can be read. */
export function countWithWorkQuery(
  ctx: Ctx,
  { where, candidates }: Pick<CustomersAmong, 'where' | 'candidates'>,
): SQL {
  const work = openWorkSql(ctx, startFrom(ctx, candidates), { times: false });
  const customers = sql`select distinct x.account_id, x.entity_id from (${work}) x`;
  return sql`select count(*)::int as n from (${meeting(customers, where)}) v`;
}

/**
 * The views offered to the reader with how many customers each holds under the filters, one read
 * for a reader of whole companies and one per company for a team's.
 */
export async function countCustomerViewsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
): Promise<CustomerViewCountsDto> {
  const input = parseQueryInput(CountCustomerViewsInput, rawInput, 'crm.customers.views');
  const views = customerViewsOf(principal);
  const parts = await readAcrossCompanies(
    principal,
    CUSTOMER_READ,
    undefined,
    read,
    async (ctx) => {
      checkCustomerRead(ctx);
      const among = await customersAmong(ctx, input);
      const counts = new Map<CustomerView, number>();
      if (views.includes('with_work')) {
        const [row] = (await ctx.tx.execute(countWithWorkQuery(ctx, among))) as unknown as {
          n: number;
        }[];
        counts.set('with_work', row?.n ?? 0);
      }
      const [customers] = await customerCountsQuery(ctx, among.where);
      counts.set('dealers', customers?.dealers ?? 0);
      counts.set('all', customers?.all ?? 0);
      return counts;
    },
  );
  if (views.includes('may_be_same')) {
    // A pair can be read in two parts of a request, so the pairs are counted as their list has them.
    const pairs = await openPairPlaces(principal, read);
    parts.push(new Map([['may_be_same', pairs.length]]));
  }
  return CustomerViewCountsDto.parse(
    views.map((view) => ({
      view,
      count: parts.reduce((sum, counts) => sum + (counts.get(view) ?? 0), 0),
    })),
  );
}

/** The query that counts the customers and the dealers among them, so its plan can be read. */
export function customerCountsQuery(ctx: Ctx, where: SQL | undefined) {
  const ae = schema.accountEntities;
  const a = schema.accounts;
  return ctx.tx
    .select({
      all: sql<number>`count(*)::int`,
      dealers: sql<number>`(count(*) filter (where ${a.type} = 'dealer'))::int`,
    })
    .from(ae)
    .innerJoin(a, eq(a.id, ae.accountId))
    .where(and(inArray(ae.entityId, [...ctx.entityIds]), isNull(a.archivedAt), where));
}
