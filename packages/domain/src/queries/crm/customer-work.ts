import {
  hasGrant,
  type CallBlock,
  type CustomerWorkDto,
  type LastContactDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, inArray, sql, type SQL } from 'drizzle-orm';
import { seesOrdersWithoutPrices } from '../sales/orders-without-prices';
import { coversLead } from './lead-parts';
import { beforeQualified } from './lead-views';
import { leadWaits, qualifiedStages } from './lead-waits';
import { callBlockOf, customersOf } from './list-leads';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** An order that is still to be confirmed or to be sent. */
const OPEN_ORDERS = sql`('draft', 'confirmed', 'partially_dispatched')`;
/** The orders of one customer that a dispatcher's page is told of, as Account 360 asks. */
const ORDERS_WITHOUT_PRICES = 20;

const uuids = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

/**
 * What is open with the customers of the request that the reader may see, as a set of
 * `(account_id, entity_id, kind, id, at)`: their leads that are open or set to follow up later, their
 * orders still to be confirmed or sent, and their projects under way, each under its own policies.
 * `at` is when the call set on a lead is due, else since when the thing waits
 * (`CustomerWorkDto`), so what waits longest comes first. An order or a project counts only with a
 * customer the reader may open. `accounts` narrows it to these customers.
 *
 * An Inventory Manager reads no lead and no order in full, so their orders come from the definer
 * that shows them without a price, which answers for one customer at a time: only with `accounts`.
 *
 * Without `times` every `at` is empty, for a count: the calls that are due need not be looked up.
 */
export function openWorkSql(
  ctx: Ctx,
  accounts?: readonly string[],
  { times = true }: { times?: boolean } = {},
): SQL {
  const me = ctx.principal.id;
  const among = (column: SQL) =>
    accounts === undefined ? sql`` : sql`and ${column} = any(${uuids(accounts)})`;
  const entities = sql`any(${`{${ctx.entityIds.join(',')}}`}::int[])`;
  const withoutPrices =
    accounts === undefined || !seesOrdersWithoutPrices(ctx.principal)
      ? sql``
      : sql`
    union all
    select ae.account_id, f.entity_id, 'order', f.order_id, f.created_at
      from account_entities ae
      cross join lateral app.orders_without_prices(array(
             select app.account_orders_without_prices(ae.entity_id, ae.account_id,
                                                      ${ORDERS_WITHOUT_PRICES}::integer))) f
     where ae.account_id = any(${uuids(accounts)}) and ae.entity_id = ${entities}
       and f.state in ${OPEN_ORDERS}`;
  const leads = (at: SQL, calls: SQL, group: SQL) => sql`
    select o.account_id, o.entity_id, 'lead' as kind, o.id, ${at} as at
      from opportunities o ${calls}
     where o.entity_id = ${entities} and o.state in ('open', 'nurture') and o.archived_at is null
           ${among(sql`o.account_id`)} ${group}`;
  const leadsWaiting = leads(
    sql`coalesce(min(t.due_at),
                    case when o.state = 'open'
                              and (o.owner_id is null or o.stage_id = any(${beforeQualified()}))
                         then o.created_at else o.updated_at end)`,
    sql`left join tasks t
        on t.opportunity_id = o.id and t.entity_id = o.entity_id and t.state = 'open'
       and (t.kind = 'callback' or (t.kind = 'nurture' and o.state = 'nurture'))
       and (t.assignee_id = o.owner_id or t.assignee_id = ${me}::uuid)`,
    sql`group by o.id`,
  );
  return sql`
    ${times ? leadsWaiting : leads(sql`null::timestamptz`, sql``, sql``)}
    union all
    ${openKindSql('order', sql`= ${entities}`, among)}
    union all
    ${openKindSql('project', sql`= ${entities}`, among)}${withoutPrices}`;
}

/** The orders or the projects of `openWorkSql()`, each with a customer the reader may open. */
function openKindSql(
  kind: 'order' | 'project',
  company: SQL,
  among: (column: SQL) => SQL = () => sql``,
): SQL {
  const readable = (row: SQL) => sql`exists (
    select 1 from account_entities ae
     where ae.account_id = ${row}.account_id and ae.entity_id = ${row}.entity_id)`;
  return kind === 'order'
    ? sql`
    select so.account_id, so.entity_id, 'order' as kind, so.id,
           coalesce(so.credit_held_at, so.state_changed_at) as at
      from sales_orders so
     where so.entity_id ${company} and so.state in ${OPEN_ORDERS} and ${readable(sql`so`)}
           ${among(sql`so.account_id`)}`
    : sql`
    select p.account_id, p.entity_id, 'project' as kind, p.id,
           greatest(p.state_changed_at,
                    (select max(m.done_at) from project_milestones m where m.project_id = p.id)) as at
      from projects p
     where p.entity_id ${company} and p.state in ('active', 'on_hold') and ${readable(sql`p`)}
           ${among(sql`p.account_id`)}`;
}

/** How far a look at the front of what is open goes, and whose it is. */
export interface WorkFront {
  /** Everything open that waits longer than this is in it; null when nothing is left out. */
  reached: string | null;
  accounts: string[];
}

/**
 * The customers at the front of what is open, so that those who wait longest are found without
 * reading all that is open: of each kind the `most` things that wait longest, from `after` on. It is
 * read in two parts, since the first says how far the second has to look (`until`): `leads`, the
 * enquiries before Qualified by the day they came and the other leads by their last change, each
 * through the index of that order; then `rest`, the calls set on leads, the orders and the projects.
 *
 * It only names customers, and may name one too many (a lead with a call set comes by its own time
 * too): `pressingWorkSql()` then says what presses most with each. `narrow` keeps those of a filter.
 */
export function workFrontSql(
  ctx: Ctx,
  part: 'leads' | 'rest',
  {
    most,
    after,
    until,
    narrow,
  }: {
    most: number;
    after: string | undefined;
    until?: string | undefined;
    narrow: SQL | undefined;
  },
): SQL {
  const within = (at: SQL) => sql`
    ${after === undefined ? sql`` : sql`and ${at} >= ${after}::text::timestamptz`}
    ${until === undefined ? sql`` : sql`and ${at} < ${until}::text::timestamptz`}`;
  const among = (row: SQL) =>
    narrow === undefined
      ? sql``
      : sql`and exists (
      select 1 from account_entities
        join accounts on ${schema.accounts.id} = ${schema.accountEntities.accountId}
       where ${schema.accountEntities.accountId} = ${row}.account_id
         and ${schema.accountEntities.entityId} = ${row}.entity_id
         and ${narrow})`;
  const early = sql`(o.owner_id is null or o.stage_id = any(${beforeQualified()}))`;
  const kinds =
    part === 'leads'
      ? [
          sql`select o.account_id, o.created_at as at from opportunities o
               where o.entity_id = e.id and o.state = 'open' and o.archived_at is null and ${early}
                     ${within(sql`o.created_at`)} ${among(sql`o`)}
               order by o.created_at`,
          sql`select o.account_id, o.updated_at as at from opportunities o
               where o.entity_id = e.id and o.state in ('open', 'nurture') and o.archived_at is null
                     and (o.state = 'nurture' or not ${early})
                     ${within(sql`o.updated_at`)} ${among(sql`o`)}
               order by o.updated_at`,
        ]
      : [
          sql`select t.account_id, t.due_at as at from tasks t
               where t.entity_id = e.id and t.state = 'open' and t.kind in ('callback', 'nurture')
                     ${within(sql`t.due_at`)} ${among(sql`t`)}
               order by t.due_at`,
          ...(['order', 'project'] as const).map(
            (kind) => sql`
              select w.account_id, w.at from (${openKindSql(kind, sql`= e.id`)}) w
               where true ${within(sql`w.at`)} ${among(sql`w`)}
               order by w.at`,
          ),
        ];
  // Company by company, so that each index is read in its own order.
  const front = (rows: SQL) => sql`
    (select f.account_id, f.at, row_number() over (order by f.at) as place
       from unnest(${`{${ctx.entityIds.join(',')}}`}::int[]) as e (id)
       cross join lateral (${rows} limit ${most}) f
      order by f.at
      limit ${most})`;
  return sql`
    with front as materialized (${sql.join(kinds.map(front), sql` union all `)})
    select r.at::text as reached,
           array(select distinct f.account_id from front f where r.at is null or f.at < r.at) as accounts
      from (select min(f.at) as at from front f where f.place = ${most}) r`;
}

/** The most pressing thing of each customer and company, and how many they have open. */
export const pressingWorkSql = (work: SQL): SQL => sql`
  select distinct on (w.account_id, w.entity_id)
         w.account_id, w.entity_id, w.kind, w.id, w.at,
         (count(*) over (partition by w.account_id, w.entity_id))::int as n
    from (${work}) w
   order by w.account_id, w.entity_id, w.at, w.id`;

/** One thing that is open, before its words are read. */
export interface OpenWork {
  accountId: string;
  entityId: number;
  kind: 'lead' | 'order' | 'project';
  id: string;
  at: Date;
}

interface OpenWorkRow {
  account_id: string;
  entity_id: number;
  kind: OpenWork['kind'];
  id: string;
  at: Date | string;
}

const workOf = (row: OpenWorkRow): OpenWork => ({
  accountId: row.account_id,
  entityId: row.entity_id,
  kind: row.kind,
  id: row.id,
  at: new Date(row.at),
});

/** Everything open with one customer in one company, what waits longest first. */
export async function openWorkWith(
  ctx: Ctx,
  customer: { accountId: string; entityId: number },
  limit: number,
): Promise<OpenWork[]> {
  const rows = (await ctx.tx.execute(sql`
    select w.* from (${openWorkSql(ctx, [customer.accountId])}) w
     where w.entity_id = ${customer.entityId}
     order by w.at, w.id
     limit ${limit}`)) as unknown as OpenWorkRow[];
  return rows.map(workOf);
}

/** What the words of a thing that is open are, by its id. */
export async function workDetails(
  ctx: Ctx,
  work: readonly OpenWork[],
  now: Date,
): Promise<ReadonlyMap<string, CustomerWorkDto>> {
  const ids = (kind: OpenWork['kind']) => work.flatMap((w) => (w.kind === kind ? [w.id] : []));
  const at = new Map(work.map((w) => [w.id, w.at.toISOString()]));
  const base = (id: string) => ({ id, at: at.get(id) ?? '' });
  const out = new Map<string, CustomerWorkDto>();

  // One transaction answers one statement at a time, so these run in turn.
  const leads = await leadsOf(ctx, ids('lead'));
  const waits = await leadWaits(ctx, leads, now);
  for (const lead of leads) {
    out.set(lead.id, {
      kind: 'lead',
      ...base(lead.id),
      pipelineName: lead.pipelineName,
      stageName: lead.stageName,
      ownerName: lead.ownerName,
      waitsFor: waits.get(lead.id) ?? null,
    });
  }
  for (const order of await ordersOf(ctx, ids('order'))) {
    out.set(order.id, { kind: 'order', ...base(order.id), ...order });
  }
  for (const project of await projectsOf(ctx, ids('project'))) {
    out.set(project.id, { kind: 'project', ...base(project.id), ...project });
  }
  return out;
}

async function leadsOf(ctx: Ctx, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const o = schema.opportunities;
  const ps = schema.pipelineStages;
  const pl = schema.pipelines;
  const pr = schema.principals;
  const qualified = qualifiedStages(ctx);
  return ctx.tx
    .select({
      id: o.id,
      state: o.state,
      ownerId: o.ownerId,
      ownerName: pr.displayName,
      createdAt: o.createdAt,
      segment: pl.segment,
      pipelineName: pl.name,
      firstContactMinutes: pl.firstContactSlaMinutes,
      stageName: ps.name,
      stagePosition: ps.position,
      qualifiedPosition: qualified.position,
    })
    .from(o)
    .innerJoin(ps, eq(ps.id, o.stageId))
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .leftJoin(qualified, eq(qualified.pipelineId, o.pipelineId))
    .leftJoin(pr, eq(pr.id, o.ownerId))
    .where(inArray(o.id, [...ids]));
}

type OrderWork = Pick<
  Extract<CustomerWorkDto, { kind: 'order' }>,
  'id' | 'soNo' | 'state' | 'creditHeld'
>;
type ProjectWork = Pick<
  Extract<CustomerWorkDto, { kind: 'project' }>,
  'id' | 'projectNo' | 'state'
>;

async function ordersOf(ctx: Ctx, ids: readonly string[]): Promise<OrderWork[]> {
  if (ids.length === 0) return [];
  const source = seesOrdersWithoutPrices(ctx.principal)
    ? sql`select f.order_id as id, f.so_no as "soNo", f.state, f.credit_held as "creditHeld"
            from app.orders_without_prices(${uuids(ids)}) f`
    : sql`select so.id, so.so_no as "soNo", so.state, so.credit_held_at is not null as "creditHeld"
            from sales_orders so where so.id = any(${uuids(ids)})`;
  return (await ctx.tx.execute(source)) as unknown as OrderWork[];
}

async function projectsOf(ctx: Ctx, ids: readonly string[]): Promise<ProjectWork[]> {
  if (ids.length === 0) return [];
  return (await ctx.tx.execute(sql`
    select p.id, p.project_no as "projectNo", p.state
      from projects p where p.id = any(${uuids(ids)})`)) as unknown as ProjectWork[];
}

/** What a row of the customers list says beside the customer. */
export interface CustomerFacts {
  open: CustomerWorkDto | null;
  openCount: number;
  lastContact: LastContactDto | null;
  /** The main number's last four digits, which tell two customers of one name apart. */
  phoneLast4: string | null;
  callBlock: CallBlock | null;
  callLeadId: string | null;
}

/**
 * What is open, the last contact and whether they may be called, for the customers of one page of
 * the list, each in its company.
 */
export async function customerFacts(
  ctx: Ctx,
  page: readonly { accountId: string; entityId: number }[],
  now: Date,
): Promise<(accountId: string, entityId: number) => CustomerFacts> {
  const accounts = [...new Set(page.map((row) => row.accountId))];
  if (accounts.length === 0) return () => NO_FACTS;
  const key = (accountId: string, entityId: number) => `${accountId}:${String(entityId)}`;

  // One transaction answers one statement at a time, so these run in turn.
  const pressing = (await ctx.tx.execute(
    pressingWorkSql(openWorkSql(ctx, accounts)),
  )) as unknown as (OpenWorkRow & { n: number })[];
  const details = await workDetails(ctx, pressing.map(workOf), now);
  const contacts = await lastContactsOf(ctx, accounts);
  const callable = await callLeadsOf(ctx, accounts);
  const customers = await customersOf(ctx, accounts);

  const workBy = new Map(pressing.map((w) => [key(w.account_id, w.entity_id), w]));
  return (accountId, entityId) => {
    const work = workBy.get(key(accountId, entityId));
    const customer = customers.get(accountId);
    return {
      open: work === undefined ? null : (details.get(work.id) ?? null),
      openCount: work?.n ?? 0,
      lastContact: contacts.get(key(accountId, entityId)) ?? null,
      phoneLast4: customer?.phone?.slice(-4) ?? null,
      callBlock: customer === undefined ? 'no_number' : callBlockOf(customer),
      callLeadId: callable.get(key(accountId, entityId)) ?? null,
    };
  };
}

const NO_FACTS: CustomerFacts = {
  open: null,
  openCount: 0,
  lastContact: null,
  phoneLast4: null,
  callBlock: 'no_number',
  callLeadId: null,
};

/**
 * The newest of the last call logged on a lead of theirs and their last chat message, by customer
 * and company, as a lead's page has it for one lead.
 */
export async function lastContactsOf(
  ctx: Ctx,
  accounts: readonly string[],
): Promise<ReadonlyMap<string, LastContactDto>> {
  const rows = (await ctx.tx.execute(sql`
    select distinct on (x.account_id, x.entity_id) x.*
      from (select o.account_id, o.entity_id, 'call' as kind, c.started_at as at
              from opportunities o
              cross join lateral (
                select c.started_at from calls c
                 where c.opportunity_id = o.id
                 order by c.started_at desc nulls last, c.id desc nulls last
                 limit 1) c
             where o.account_id = any(${uuids(accounts)})
            union all
            select t.account_id, t.entity_id, 'message', t.last_inbound_at
              from whatsapp_threads t
             where t.account_id = any(${uuids(accounts)}) and t.last_inbound_at is not null) x
     order by x.account_id, x.entity_id, x.at desc, x.kind`)) as unknown as {
    account_id: string;
    entity_id: number;
    kind: LastContactDto['kind'];
    at: Date | string;
  }[];
  return new Map(
    rows.map((r) => [
      `${r.account_id}:${String(r.entity_id)}`,
      { kind: r.kind, at: new Date(r.at).toISOString() },
    ]),
  );
}

/**
 * The lead a call to each customer would be logged on: of their open and followed-up leads that the
 * reader's right to call covers, the one changed last. None for a reader who logs no calls.
 */
async function callLeadsOf(
  ctx: Ctx,
  accounts: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (!hasGrant(ctx.principal.permissions, 'calls.log', 'own')) return new Map();
  const o = schema.opportunities;
  const leads = await ctx.tx
    .select({
      id: o.id,
      accountId: o.accountId,
      entityId: o.entityId,
      ownerId: o.ownerId,
      teamId: o.teamId,
    })
    .from(o)
    .where(
      sql`${o.accountId} = any(${uuids(accounts)}) and ${o.archivedAt} is null
               and ${o.state} in ('open', 'nurture')`,
    )
    .orderBy(sql`${o.updatedAt} desc, ${o.id} desc`);
  const out = new Map<string, string>();
  for (const lead of leads) {
    const key = `${lead.accountId}:${String(lead.entityId)}`;
    if (!out.has(key) && coversLead(ctx, 'calls.log', lead)) out.set(key, lead.id);
  }
  return out;
}
