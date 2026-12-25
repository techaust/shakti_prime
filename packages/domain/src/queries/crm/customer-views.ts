import {
  CountCustomerViewsInput,
  CUSTOMERS_COUNTED,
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
  cursorValue,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { openWorkSql, pressingWorkSql, workFrontSql, type WorkFront } from './customer-work';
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
 * How a page of the view is looked for: `front` things of each kind first, which is twice a page and
 * more, and a filter's customers alone when they are `few` at most.
 */
const WORK_LOOK = { front: 120, few: 2000 };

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
  look = WORK_LOOK,
): Promise<CustomerPageDto> {
  const input = parseQueryInput(ListCustomersWithWorkInput, rawInput, 'crm.customers.with_work');
  const parts = await readAcrossCompanies(principal, CUSTOMER_READ, undefined, read, (ctx) =>
    readWithWork(ctx, input, now, look),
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

/** The customers that meet a filter, when they are few; undefined without one or for more. */
async function fewMeeting(
  ctx: Ctx,
  where: SQL | undefined,
  most = WORK_LOOK.few,
): Promise<string[] | undefined> {
  if (where === undefined) return undefined;
  const ae = schema.accountEntities;
  const a = schema.accounts;
  const rows = await ctx.tx
    .select({ id: a.id })
    .from(ae)
    .innerJoin(a, eq(a.id, ae.accountId))
    .where(and(inArray(ae.entityId, [...ctx.entityIds]), where))
    .limit(most + 1);
  return rows.length > most ? undefined : [...new Set(rows.map((row) => row.id))];
}

/** A customer with open work, and its place in the view's order. */
interface FoundWork {
  account_id: string;
  entity_id: number;
  id: string;
  place: string;
}

/**
 * The page of the view and one row more. A reader of leads finds it from the front of what is open
 * (`workFrontSql()`): the customers it names are asked what presses most, and those that wait longer
 * than the front reaches are the first of all. When too few of them are left, as where one
 * customer has many things open, the front is taken further, and at last everything is read.
 */
async function findWithWork(
  ctx: Ctx,
  input: Pick<WorkInput, 'cursor' | 'limit'>,
  among: CustomersAmong,
  { front, few: most }: typeof WORK_LOOK,
): Promise<FoundWork[]> {
  const find = async (query: SQL) => (await ctx.tx.execute(query)) as unknown as FoundWork[];
  if (among.candidates === undefined && !seesOrdersWithoutPrices(ctx.principal)) {
    // A filter that few customers meet is the shorter way: what is open is read for those alone.
    const few = await fewMeeting(ctx, among.where, most);
    if (few !== undefined) return find(withWorkQuery(ctx, input, { ...among, candidates: few }));
    const after = cursorValue(workOrder(), input.cursor);
    for (const things of [front, front * 8]) {
      const look = async (part: 'leads' | 'rest', until?: string) => {
        const [found] = (await ctx.tx.execute(
          workFrontSql(ctx, part, { most: things, after, until, narrow: among.where }),
        )) as unknown as WorkFront[];
        return found ?? { reached: null, accounts: [] };
      };
      const leads = await look('leads');
      const rest = await look('rest', leads.reached ?? undefined);
      const reached = rest.reached ?? leads.reached ?? undefined;
      const candidates = [...new Set([...leads.accounts, ...rest.accounts])];
      const found =
        candidates.length === 0
          ? []
          : await find(withWorkQuery(ctx, input, { where: among.where, candidates }, reached));
      if (reached === undefined || found.length > input.limit) return found;
    }
  }
  return find(withWorkQuery(ctx, input, among));
}

async function readWithWork(ctx: Ctx, input: WorkInput, now: Date, look: typeof WORK_LOOK) {
  checkCustomerRead(ctx);
  const among = await customersAmong(ctx, input);
  const found = await findWithWork(ctx, input, among, look);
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
  /** Only what waits longer than since this. */
  until?: string,
): SQL {
  const order = workOrder();
  return sql`
    select v.account_id, v.entity_id, v.id, ${sortText(order)} as place
      from (${meeting(pressingWorkSql(openWorkSql(ctx, startFrom(ctx, candidates))), where)}) v
     where ${afterCursor(order, input.cursor) ?? sql`true`}
           ${until === undefined ? sql`` : sql`and v.at < ${until}::text::timestamptz`}
     order by ${sql.join(orderTerms(order), sql`, `)}
     limit ${input.limit + 1}`;
}

/**
 * The statement that counts the customers with open work, so its plan can be read. With `things` it
 * reads so many of the open things at most: `all` then says whether it read them all.
 */
export function countWithWorkQuery(
  ctx: Ctx,
  { where, candidates }: Pick<CustomersAmong, 'where' | 'candidates'>,
  things?: number,
): SQL {
  const work = meeting(openWorkSql(ctx, startFrom(ctx, candidates), { times: false }), where);
  const most = things === undefined ? sql`` : sql`limit ${things + 1}`;
  return sql`
    with work as materialized (select w.account_id, w.entity_id from (${work}) w ${most})
    select (select count(*) from (select distinct * from work) c)::int as n,
           ${things === undefined ? sql`true` : sql`(select count(*) <= ${things} from work)`} as all`;
}

/**
 * The customers with open work, counted to `most` and one more. What is open is read until there are
 * enough customers, and in full only where a few customers have most of it.
 */
async function countWithWork(ctx: Ctx, among: CustomersAmong, most: number): Promise<number> {
  const count = async (things?: number) => {
    const [row] = (await ctx.tx.execute(countWithWorkQuery(ctx, among, things))) as unknown as {
      n: number;
      all: boolean;
    }[];
    return row ?? { n: 0, all: true };
  };
  const first = await count(most * 5);
  return first.all || first.n > most ? first.n : (await count()).n;
}

/**
 * The views offered to the reader with how many customers each holds under the filters, one read
 * for a reader of whole companies and one per company for a team's. Customers are counted to
 * `CUSTOMERS_COUNTED`, since nothing bounds them; the pairs that may be one are few, and counted all.
 */
export async function countCustomerViewsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  most = CUSTOMERS_COUNTED,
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
        const candidates = among.candidates ?? (await fewMeeting(ctx, among.where));
        counts.set('with_work', await countWithWork(ctx, { ...among, candidates }, most));
      }
      const [customers] = (await ctx.tx.execute(
        customerCountsQuery(ctx, among.where, most),
      )) as unknown as { all: number; dealers: number }[];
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
    views.map((view) => {
      const count = parts.reduce((sum, counts) => sum + (counts.get(view) ?? 0), 0);
      return view === 'may_be_same' || count <= most
        ? { view, count, more: false }
        : { view, count: most, more: true };
    }),
  );
}

/** The statement that counts the customers and the dealers among them, each to `most` and one more. */
export function customerCountsQuery(ctx: Ctx, where: SQL | undefined, most: number): SQL {
  const ae = schema.accountEntities;
  const a = schema.accounts;
  const counted = (kind: SQL | undefined) => sql`
    (select count(*) from (
       select 1 from ${ae} join ${a} on ${a.id} = ${ae.accountId}
        where ${and(inArray(ae.entityId, [...ctx.entityIds]), isNull(a.archivedAt), where, kind)}
        limit ${most + 1}) c)::int`;
  return sql`select ${counted(undefined)} as all, ${counted(eq(a.type, 'dealer'))} as dealers`;
}
