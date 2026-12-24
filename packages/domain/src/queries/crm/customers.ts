import {
  Account360Dto,
  ActivityDto,
  CUSTOMER_SEARCH_MAX,
  CustomerRowDto,
  DomainError,
  hasGrant,
  IdSchema,
  ListCustomersInput,
  ListMyTasksInput,
  ListTimelineInput,
  LoadAccount360Input,
  MyTaskDto,
  TIMELINE_KINDS,
  type AccountType,
  type ActivityDto as Activity,
  type ActivityType,
  type CustomerPageDto,
  type MyTaskPageDto,
  type PermissionKey,
  type Principal,
  type TimelinePageDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, exists, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, isAgent } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { playableRecordings } from '../calls/provider-calls';
import { callTranscriptStates } from '../calls/transcript-states';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  placesByText,
  sortText,
  type MergeOrder,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { callConsentWithdrawn, callOptOut } from '../calls/consent';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import {
  consentsOf,
  contactsWith,
  customerIn,
  customerRights,
  leadsWith,
  openTasksWith,
  salesWith,
  sitesOf,
  tagsFor,
  taskDto,
  tierNameOf,
} from './customer-parts';
import { customerFacts } from './customer-work';
import { containsPattern, phoneDigits, reversedDigits } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** An id no customer has, for a search that found none (an empty `in` list is not valid SQL). */
const NO_CUSTOMER = '00000000-0000-7000-8000-000000000000';

const CUSTOMER_SORT_KEYS: SortKeys<'name'> = {
  name: { expr: schema.accounts.name, type: 'text', nullable: false },
};

/** What the customers screens' rows are read under: the customer's scope, or a lead of theirs. */
export const CUSTOMER_READ: readonly PermissionKey[] = ['crm.account.read', 'crm.lead.read'];

/**
 * Either customer read or lead read at own scope or wider opens the customers screens; an agent
 * never does (docs/07-security.md §3.3: agents work on leads without customers' names or phones).
 */
export function checkCustomerRead(ctx: Ctx): void {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the customers screens are for people, not agents');
  }
  const perms = ctx.principal.permissions;
  if (hasGrant(perms, 'crm.account.read', 'own')) return;
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
}

/**
 * The customers list (`/customers`): one row per customer and company of the request the caller
 * reads (`account_entities_read`, 0057: their customer scope, or a lead of the customer there),
 * by name, keyset-paginated by `(name, id)`. `q` finds the customer's name, a contact's name or a
 * village holding the text, or a phone ending in the typed digits, at most 200 customers a search
 * (`CUSTOMER_SEARCH_MAX`, `truncated` when it found more). A phone shows only its last four digits in the list.
 */
export async function listCustomers(
  ctx: Ctx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<CustomerPageDto> {
  const input = parseQueryInput(ListCustomersInput, rawInput, 'crm.customers.list');
  return customerPage(input, await readCustomers(ctx, input, now));
}

/**
 * The customers list of a whole request (`/customers`): a team reader's is read company by company
 * (`readAcrossCompanies()`), so it shows what each company's own list shows them, a customer of two
 * companies once for each. The companies' pages are put in one order by the database, which alone
 * knows how it sorts names.
 */
export async function listCustomersAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<CustomerPageDto> {
  const input = parseQueryInput(ListCustomersInput, rawInput, 'crm.customers.list');
  const parts = await readAcrossCompanies(principal, CUSTOMER_READ, undefined, read, (ctx) =>
    readCustomers(ctx, input, now),
  );
  const [first] = parts;
  if (first !== undefined && parts.length === 1) return customerPage(input, first);
  const order = customerOrder(input);
  const filled = parts.filter((p) => p.rows.length > 0);
  // One company's rows are in order as they are.
  const places =
    filled.length < 2
      ? new Map((filled[0]?.rows ?? []).map((r, n) => [r.place.id, n]))
      : await read({}, (ctx) =>
          placesByText(
            ctx,
            order,
            filled.flatMap((p) => p.rows.map((r) => r.place)),
          ),
        );
  return customerPage(input, {
    ...mergeParts(order, parts, input.limit, places),
    truncated: parts.some((p) => p.truncated),
  });
}

type CustomerListInput = z.output<typeof ListCustomersInput>;

/** One read's page of the list, each row with its place in it. */
interface ListedCustomers {
  rows: { place: RowPlace; item: CustomerRowDto }[];
  more: boolean;
  truncated: boolean;
}

const customerOrder = (input: CustomerListInput) =>
  keysetOrder(CUSTOMER_SORT_KEYS, schema.accountEntities.id, input.sort, {
    column: 'name',
    direction: 'asc',
  });

function customerPage(input: CustomerListInput, page: ListedCustomers): CustomerPageDto {
  return {
    items: page.rows.map((r) => r.item),
    nextCursor: nextCursor(customerOrder(input), page.more, page.rows.at(-1)?.place),
    truncated: page.truncated,
  };
}

/** One request context's page of customers after the cursor, in order. */
async function readCustomers(
  ctx: Ctx,
  input: CustomerListInput,
  now: Date,
): Promise<ListedCustomers> {
  checkCustomerRead(ctx);
  const a = schema.accounts;
  const ae = schema.accountEntities;
  const order = customerOrder(input);

  const { where: found, truncated } = await customersAmong(ctx, input);

  const rows = await ctx.tx
    .select({
      id: ae.id,
      accountId: a.id,
      entityId: ae.entityId,
      name: a.name,
      type: a.type,
      ownerId: ae.ownerId,
      sortValue: sortText(order),
    })
    .from(ae)
    .innerJoin(a, eq(a.id, ae.accountId))
    .where(
      and(
        inArray(ae.entityId, [...ctx.entityIds]),
        isNull(a.archivedAt),
        found,
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const items = await customerRows(ctx, page, now);
  return {
    rows: page.flatMap((r, n) => {
      const item = items[n];
      return item === undefined ? [] : [{ place: { value: r.sortValue, id: r.id }, item }];
    }),
    more: rows.length > input.limit,
    truncated,
  };
}

export interface CustomerFilters {
  q?: string | undefined;
  ownerId?: string | undefined;
  type?: AccountType | undefined;
}

/**
 * The filters of the customers list: one condition on `accounts` and `account_entities`, undefined
 * without any, and whether the search found more than it lists. A search tests every candidate of
 * its lookup again, under the policies; `candidates` are those, for a read that can start from them.
 */
export interface CustomersAmong {
  where: SQL | undefined;
  candidates: readonly string[] | undefined;
  truncated: boolean;
}

/** The filters as `CustomersAmong` has them. */
export async function customersAmong(ctx: Ctx, filters: CustomerFilters): Promise<CustomersAmong> {
  const a = schema.accounts;
  const ac = schema.accountContacts;
  const c = schema.contacts;
  const cs = schema.customerSites;
  const ph = schema.contactPhones;
  const { q, ownerId, type } = filters;
  let found: SQL | undefined;
  let candidates: readonly string[] | undefined;
  let truncated = false;
  if (q !== undefined) {
    const pattern = containsPattern(q);
    const digits = phoneDigits(q);
    // Each test is tied to the customer row, so it runs only for the few candidates below.
    const byContact = exists(
      ctx.tx
        .select({ one: sql`1` })
        .from(ac)
        .innerJoin(c, eq(c.id, ac.contactId))
        .where(and(eq(ac.accountId, a.id), ilike(c.name, pattern))),
    );
    const byVillage = exists(
      ctx.tx
        .select({ one: sql`1` })
        .from(cs)
        .where(and(eq(cs.accountId, a.id), ilike(cs.village, pattern), isNull(cs.archivedAt))),
    );
    const byPhone =
      digits === undefined
        ? undefined
        : exists(
            ctx.tx
              .select({ one: sql`1` })
              .from(ph)
              .innerJoin(ac, eq(ac.contactId, ph.contactId))
              .where(
                and(eq(ac.accountId, a.id), sql`${ph.e164Reversed} ^@ ${reversedDigits(digits)}`),
              ),
          );
    // The candidates come through the indexes from app.customer_search_ids(), which keeps
    // to the customers the caller may read; this query then tests each against every condition
    // above under the policies, so the search finds exactly what it did without the lookup.
    const [lookup] = (await ctx.tx.execute(sql`
      select coalesce(array_agg(candidate), '{}') as ids
        from app.customer_search_ids(${q}::text,
                                     ${digits === undefined ? null : reversedDigits(digits)}::text,
                                     ${CUSTOMER_SEARCH_MAX + 1}::integer) as candidate`)) as unknown as {
      ids: string[];
    }[];
    const ids = lookup?.ids ?? [];
    truncated = ids.length > CUSTOMER_SEARCH_MAX;
    candidates = ids.length === 0 ? [NO_CUSTOMER] : ids.slice(0, CUSTOMER_SEARCH_MAX);
    found = and(
      inArray(a.id, [...candidates]),
      or(ilike(a.name, pattern), byContact, byVillage, byPhone),
    );
  }
  return {
    where: and(
      ownerId === undefined ? undefined : eq(schema.accountEntities.ownerId, ownerId),
      type === undefined ? undefined : eq(a.type, type),
      found,
    ),
    candidates,
    truncated,
  };
}

/** The rows of one page of customers, in its order. */
export async function customerRows(
  ctx: Ctx,
  page: readonly {
    id: string;
    accountId: string;
    entityId: number;
    name: string;
    type: string;
    ownerId: string | null;
  }[],
  now: Date,
): Promise<CustomerRowDto[]> {
  const details = await rowDetails(ctx, page);
  const facts = await customerFacts(ctx, page, now);
  return page.map((r) =>
    CustomerRowDto.parse({
      id: r.id,
      accountId: r.accountId,
      entityId: r.entityId,
      name: r.name,
      type: r.type,
      ownerId: r.ownerId,
      ...details(r.accountId, r.entityId, r.ownerId),
      ...facts(r.accountId, r.entityId),
    }),
  );
}

/** The owner contact, main phone, first site's village, owner name and open leads of a page. */
async function rowDetails(
  ctx: Ctx,
  page: readonly { accountId: string; entityId: number; ownerId: string | null }[],
) {
  const accountIds = [...new Set(page.map((r) => r.accountId))];
  const ownerIds = [...new Set(page.flatMap((r) => (r.ownerId === null ? [] : [r.ownerId])))];
  const ac = schema.accountContacts;
  const c = schema.contacts;
  const ph = schema.contactPhones;
  const cs = schema.customerSites;
  const o = schema.opportunities;
  const p = schema.principals;
  const [contacts, villages, leads, owners] =
    accountIds.length === 0
      ? [[], [], [], []]
      : await Promise.all([
          ctx.tx
            .select({ accountId: ac.accountId, name: c.name, phone: ph.e164 })
            .from(ac)
            .innerJoin(c, eq(c.id, ac.contactId))
            .leftJoin(ph, and(eq(ph.contactId, c.id), eq(ph.isPrimary, true)))
            .where(and(inArray(ac.accountId, accountIds), eq(ac.role, 'owner'))),
          ctx.tx
            .selectDistinctOn([cs.accountId], { accountId: cs.accountId, village: cs.village })
            .from(cs)
            .where(and(inArray(cs.accountId, accountIds), isNull(cs.archivedAt)))
            .orderBy(cs.accountId, cs.createdAt, cs.id),
          ctx.tx
            .select({
              accountId: o.accountId,
              entityId: o.entityId,
              n: sql<number>`count(*)::int`,
            })
            .from(o)
            .where(
              and(
                inArray(o.accountId, accountIds),
                inArray(o.state, ['open', 'nurture']),
                isNull(o.archivedAt),
              ),
            )
            .groupBy(o.accountId, o.entityId),
          ownerIds.length === 0
            ? []
            : ctx.tx
                .select({ id: p.id, name: p.displayName })
                .from(p)
                .where(inArray(p.id, ownerIds)),
        ]);
  return (accountId: string, entityId: number, ownerId: string | null) => {
    const contact = contacts.find((x) => x.accountId === accountId);
    return {
      contactName: contact?.name ?? null,
      phoneLast4: contact?.phone == null ? null : contact.phone.slice(-4),
      village: villages.find((x) => x.accountId === accountId)?.village ?? null,
      ownerName: owners.find((x) => x.id === ownerId)?.name ?? null,
      openLeads: leads.find((x) => x.accountId === accountId && x.entityId === entityId)?.n ?? 0,
    };
  };
}

/**
 * Whether a timeline row says the typed words: in its note, the name of who did it, the outcome of
 * its call or the tag it names, each as the reader's own policies show it. The words around them
 * are the screen's, so they are not looked in; a kind of row is found by its kind.
 */
function timelineHolds(q: string): SQL {
  const act = schema.activities;
  const pattern = containsPattern(q);
  // The names are few and read once; the rows keep only their ids.
  return sql`(${act.body} ilike ${pattern}
    or ${schema.principals.displayName} ilike ${pattern}
    or ${act.payloadJson} ->> 'dispositionId' = any(array(
         select d.id::text from call_dispositions d where d.label ilike ${pattern}))
    or ${act.payloadJson} ->> 'tagId' = any(array(
         select t.id::text from tags t where t.name ilike ${pattern})))`;
}

/** The position after a timeline row: its time as Postgres text (microseconds kept) and id. */
const TimelineCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/**
 * A page of a customer's timeline in one company, or of one lead's, newest first, keyset on
 * `(created_at, id)` (docs/05-database.md §7), which `activities_account_created_idx` and
 * `activities_opportunity_created_idx` serve in every monthly partition. RLS decides the rows: a
 * lead's rows with the lead, a customer's own with the customer (never to an agent through a
 * lead, 0057). `kind` keeps the rows of one kind and `q` those whose words hold the text
 * (`timelineHolds()`); both are tested on that customer's or lead's rows alone.
 */
export async function listTimeline(
  ctx: Ctx,
  rawInput: unknown,
  /** Only these kinds; every kind when left out. */
  only?: readonly ActivityType[],
): Promise<TimelinePageDto> {
  const input = parseQueryInput(ListTimelineInput, rawInput, 'crm.timeline.list');
  checkCustomerRead(ctx);
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const act = schema.activities;
  const p = schema.principals;
  const after = input.cursor === undefined ? undefined : decodeCursor(TimelineCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = await ctx.tx
    .select({
      id: act.id,
      type: act.type,
      opportunityId: act.opportunityId,
      actorId: act.actorPrincipalId,
      actorName: p.displayName,
      payload: act.payloadJson,
      body: act.body,
      createdAt: act.createdAt,
      createdText: sql<string>`${act.createdAt}::text`,
    })
    .from(act)
    .leftJoin(p, eq(p.id, act.actorPrincipalId))
    .where(
      and(
        eq(act.entityId, input.entityId),
        input.accountId === undefined
          ? eq(act.opportunityId, input.opportunityId ?? '')
          : eq(act.accountId, input.accountId),
        input.kind === undefined ? undefined : inArray(act.type, [...TIMELINE_KINDS[input.kind]]),
        input.q === undefined ? undefined : timelineHolds(input.q),
        only === undefined ? undefined : inArray(act.type, [...only]),
        after === undefined
          ? undefined
          : sql`(${act.createdAt}, ${act.id}) < (${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(act.createdAt), desc(act.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  // A row keeps a tag's id only; its name is read now, under the caller's own policies.
  const tagIds = [
    ...new Set(
      page.flatMap((r) => {
        const tagId = (r.payload as Record<string, unknown>).tagId;
        return typeof tagId === 'string' && IdSchema.safeParse(tagId).success ? [tagId] : [];
      }),
    ),
  ];
  const tagNames =
    tagIds.length === 0
      ? new Map<string, string>()
      : new Map(
          (
            await ctx.tx
              .select({ id: schema.tags.id, name: schema.tags.name })
              .from(schema.tags)
              .where(inArray(schema.tags.id, tagIds))
          ).map((t) => [t.id, t.name]),
        );
  // A logged call keeps its outcome's id; the outcome's name is read now, as a tag's is.
  const outcomeIds = [
    ...new Set(
      page.flatMap((r) => {
        const id = (r.payload as Record<string, unknown>).dispositionId;
        return r.type === 'call_logged' && typeof id === 'string' && IdSchema.safeParse(id).success
          ? [id]
          : [];
      }),
    ),
  ];
  const outcomeNames =
    outcomeIds.length === 0
      ? new Map<string, string>()
      : new Map(
          (
            await ctx.tx
              .select({ id: schema.callDispositions.id, label: schema.callDispositions.label })
              .from(schema.callDispositions)
              .where(inArray(schema.callDispositions.id, outcomeIds))
          ).map((d) => [d.id, d.label]),
        );
  // A call placed from the screen names its provider call: whether its reader may play the
  // recording is asked now, under the reader's own grants (`app.playable_recordings()`).
  const dialledCalls = [
    ...new Set(
      page.flatMap((r) => {
        const id = (r.payload as Record<string, unknown>).providerCallId;
        return r.type === 'call_logged' && typeof id === 'string' && IdSchema.safeParse(id).success
          ? [id]
          : [];
      }),
    ),
  ];
  const playable = await playableRecordings(ctx, dialledCalls);
  // And whether its transcript failed or is asked for again, read with the call itself.
  const transcripts = await callTranscriptStates(ctx, dialledCalls);
  const withNames = (payload: unknown): Record<string, unknown> => {
    const p = payload as Record<string, unknown>;
    const name = typeof p.tagId === 'string' ? tagNames.get(p.tagId) : undefined;
    const outcome =
      typeof p.dispositionId === 'string' ? outcomeNames.get(p.dispositionId) : undefined;
    const recordingCompany =
      typeof p.providerCallId === 'string' ? playable.get(p.providerCallId) : undefined;
    const transcript =
      typeof p.providerCallId === 'string' ? transcripts.get(p.providerCallId) : undefined;
    return {
      ...p,
      ...(name === undefined ? {} : { tagName: name }),
      ...(outcome === undefined ? {} : { outcomeName: outcome }),
      ...(recordingCompany === undefined ? {} : { recordingCompany }),
      // Flat, as every value of a row's payload is.
      ...(transcript === undefined
        ? {}
        : { transcriptState: transcript.state, transcriptCompany: transcript.entityId }),
      ...(transcript?.state === 'failed'
        ? { transcriptFailure: transcript.failure, transcriptCanRetry: transcript.canRetry }
        : {}),
    };
  };
  return {
    items: page.map((r): Activity =>
      ActivityDto.parse({
        id: r.id,
        type: r.type,
        opportunityId: r.opportunityId,
        actorId: r.actorId,
        actorName: r.actorName,
        payload: withNames(r.payload),
        body: r.body,
        createdAt: r.createdAt.toISOString(),
      }),
    ),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ t: last.createdText, id: last.id })
        : null,
  };
}

/**
 * Account 360 (`/customers/[accountId]`, CRM-07): the customer as one company of the request
 * deals with them, the company asked for or else the first where the caller reads the customer:
 * contacts with their phones, sites, leads with their stage, owner and tags, open tasks, consents,
 * the tags to choose from and the first page of the timeline. Everything is read under the
 * caller's own policies; a customer the caller cannot read in that company is not found.
 */
export async function loadAccount360(ctx: Ctx, rawInput: unknown): Promise<Account360Dto> {
  const input = parseQueryInput(LoadAccount360Input, rawInput, 'crm.account.load360');
  checkCustomerRead(ctx);
  const { here, otherEntityIds } = await customerIn(ctx, input);
  const { entityId } = here;
  const accountId = here.account.id;
  // One transaction answers one statement at a time, so these run in turn.
  const quotesAndOrders = await salesWith(ctx, here);
  return Account360Dto.parse({
    // The tiers' own policy lets any signed-in caller read them, so the name is kept here.
    account: { ...here.account, tierName: tierNameOf(ctx, here) },
    entityId,
    otherEntityIds,
    ownerId: here.ownerId,
    ownerName: here.ownerName,
    ...(await customerRights(ctx, here)),
    ...quotesAndOrders,
    contacts: await contactsWith(ctx, accountId),
    callConsentWithdrawn: await callConsentWithdrawn(ctx.tx, accountId),
    callOptOut: await callOptOut(ctx.tx, accountId),
    sites: await sitesOf(ctx, accountId),
    leads: await leadsWith(ctx, here),
    tasks: await openTasksWith(ctx, here),
    consents: await consentsOf(ctx, accountId),
    tags: await tagsFor(ctx, entityId),
    timeline: await listTimeline(ctx, { entityId, accountId }),
  });
}

const MyTasksCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();

/**
 * The caller's open tasks in the request's companies, soonest due first, keyset on
 * `(due_at, id)`, which `tasks_assignee_state_due_idx` serves.
 */
export async function listMyTasks(ctx: Ctx, rawInput: unknown = {}): Promise<MyTaskPageDto> {
  const input = parseQueryInput(ListMyTasksInput, rawInput, 'crm.tasks.mine');
  return taskPage(input, [await readMyTasks(ctx, input)]);
}

/**
 * The same tasks for a whole request: a task is read with its lead, so a team reader's are read
 * company by company (`readAcrossCompanies()`), or their own tasks on a teammate's leads would be
 * missing.
 */
export async function listMyTasksAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
): Promise<MyTaskPageDto> {
  const input = parseQueryInput(ListMyTasksInput, rawInput, 'crm.tasks.mine');
  return taskPage(
    input,
    await readAcrossCompanies(principal, ['crm.lead.read'], undefined, read, (ctx) =>
      readMyTasks(ctx, input),
    ),
  );
}

type MyTasksInput = z.output<typeof ListMyTasksInput>;

interface ListedTasks {
  rows: { place: RowPlace; item: MyTaskDto }[];
  more: boolean;
}

const TASK_ORDER: MergeOrder = {
  key: { type: 'timestamptz', nullable: false },
  direction: 'asc',
};

function taskPage(input: MyTasksInput, parts: readonly ListedTasks[]): MyTaskPageDto {
  const { rows, more } = mergeParts(TASK_ORDER, parts, input.limit);
  const last = rows.at(-1)?.place;
  return {
    items: rows.map((r) => r.item),
    nextCursor: more && last !== undefined ? encodeCursor({ t: last.value, id: last.id }) : null,
  };
}

/** One request context's page of the caller's open tasks after the cursor, in order. */
async function readMyTasks(ctx: Ctx, input: MyTasksInput): Promise<ListedTasks> {
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const t = schema.tasks;
  const a = schema.accounts;
  const after = input.cursor === undefined ? undefined : decodeCursor(MyTasksCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = await ctx.tx
    .select({ task: t, accountName: a.name, dueText: sql<string>`${t.dueAt}::text` })
    .from(t)
    .innerJoin(a, eq(a.id, t.accountId))
    .where(
      and(
        eq(t.assigneeId, ctx.principal.id),
        eq(t.state, 'open'),
        inArray(t.entityId, [...ctx.entityIds]),
        after === undefined
          ? undefined
          : sql`(${t.dueAt}, ${t.id}) > (${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(asc(t.dueAt), asc(t.id))
    .limit(input.limit + 1);
  return {
    rows: rows.slice(0, input.limit).map((r) => ({
      place: { value: r.dueText, id: r.task.id },
      item: MyTaskDto.parse({ ...taskDto(r.task), accountName: r.accountName }),
    })),
    more: rows.length > input.limit,
  };
}
