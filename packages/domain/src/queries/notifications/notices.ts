import {
  DomainError,
  hasGrant,
  IdSchema,
  ListNoticesInput,
  NOTICE_COUNT_LIMIT,
  NoticeDto,
  NoticePayloadSchema,
  type NoticeCountDto,
  type NoticePageDto,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { readAcrossCompanies, readsTeamsApart, type CompanyRead } from '../across-companies';
import { mergeParts, type MergeOrder, type RowPlace } from '../keyset-sort';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { orderNamesForDispatcher } from '../sales/orders-without-prices';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const NoticeCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

interface NoticeRow extends Record<string, unknown> {
  id: string;
  entity_id: number;
  type: string;
  subject_type: string;
  subject_id: string;
  payload_json: unknown;
  created_at: Date | string;
  created_text: string;
  read_at: Date | string | null;
  customer_name: string | null;
  quote_no: string | null;
  order_no: string | null;
  feedback_screen: string | null;
  feedback_text: string | null;
  feedback_from: string | null;
  company_name: string | null;
  project_no: string | null;
  dispatch_no: number | null;
  dispatch_order_id: string | null;
  po_no: string | null;
  vendor_name: string | null;
  alert_open: boolean | null;
  phone_person: string | null;
  phone_asked_by: string | null;
  left_user: string | null;
  left_name: string | null;
  left_on: string | null;
  left_can_sign_in: boolean | null;
  left_taken_off: boolean | null;
}

/**
 * The person a `left_can_sign_in` notice is about, read as whoever manages people reads them and only
 * while no staff list has them back (`app.left_person()`), with whether they can still sign in;
 * anybody else reads no name.
 */
function leftPersonSql(ctx: Ctx): SQL {
  if (!hasGrant(ctx.principal.permissions, 'admin.users.write', 'all')) {
    return sql`left join (select null::uuid as user_id, null::text as name, null::text as left_on,
                                 null::boolean as can_sign_in, null::boolean as taken_off) gone on false`;
  }
  return sql`left join lateral (
        select u.id as user_id, u.name, w.left_on::text as left_on, w.can_sign_in, w.taken_off
          from users u
         cross join lateral app.left_person(u.id, (now() at time zone 'Asia/Kolkata')::date) w
         where p.subject_type = 'user' and u.id = p.subject_id
      ) gone on true`;
}

/**
 * One page of the caller's notices as SQL, `limit` rows after the keyset `after`, exported so the
 * notifications spike explains the very statement the centre runs. The page is cut first from
 * the person's own notices, and only its rows look up the record they are about and its customer or
 * vendor, each by its key under that table's own read policy: what the person may not read stays
 * empty, and a reader of many customers never pays for all of them.
 */
export function noticeListSql(ctx: Ctx, limit: number, after?: z.output<typeof NoticeCursor>): SQL {
  const keyset =
    after === undefined
      ? sql`true`
      : sql`(n.created_at, n.id) < (${after.t}::text::timestamptz, ${after.id}::uuid)`;
  return sql`
    select p.id, p.entity_id, p.type, p.subject_type, p.subject_id, p.payload_json, p.created_at,
           p.created_at::text as created_text, p.read_at,
           -- The customer the notice names, else the project's or the dispatched order's. One read
           -- each: one read over a coalesce of the three goes through every customer there is. The
           -- name of a customer whose data was erased is empty, which is no name.
           coalesce(
             (select nullif(a.name, '') from accounts a where a.id = (p.payload_json ->> 'accountId')::uuid),
             (select nullif(a.name, '') from accounts a where a.id = pj.account_id),
             (select nullif(a.name, '') from accounts a where a.id = dp.account_id)) as customer_name,
           (select qt.quote_no from quotes qt
             where qt.id = (p.payload_json ->> 'quoteId')::uuid
               and qt.entity_id = p.entity_id) as quote_no,
           (select so.so_no from sales_orders so
             where p.subject_type = 'sales_order' and so.id = p.subject_id
               and so.entity_id = p.entity_id) as order_no,
           fb.screen as feedback_screen, fb.body as feedback_text, fb.display_name as feedback_from,
           -- AU1: an agent notice names the company it is about.
           (select e.brand_name from entities e
             where p.type = 'agent_demoted' and e.id = p.entity_id) as company_name,
           pj.project_no, dp.dispatch_no, dp.sales_order_id as dispatch_order_id,
           pu.po_no, pu.vendor_name,
           -- AG2: whether a late step still waits for an answer: none was given, and the step is
           -- still to be done on a project in progress.
           (select sa.dismissed_at is null and ms.state = 'open' and lp.state = 'active'
              from project_sla_alerts sa
              join project_milestones ms on ms.id = sa.milestone_id
              join projects lp on lp.id = sa.project_id
             where p.subject_type = 'project_sla_alert' and sa.id = p.subject_id
               and sa.entity_id = p.entity_id) as alert_open,
           -- fu-phone-empty: whose phone is being emptied, and who asked.
           (select pp.display_name from principals pp
             where p.type = 'phone_being_emptied'
               and pp.id = (p.payload_json ->> 'personId')::uuid) as phone_person,
           (select pa.display_name from principals pa
             where p.type = 'phone_being_emptied'
               and pa.id = (p.payload_json ->> 'askedById')::uuid) as phone_asked_by,
           gone.user_id as left_user, gone.name as left_name, gone.left_on, gone.taken_off as left_taken_off,
           gone.can_sign_in as left_can_sign_in
      from (select n.* from notifications n
             where n.user_id = ${ctx.principal.id}::uuid
               and n.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::int[])
               -- A kind the person keeps out of the centre is kept only to stop a repeat.
               and coalesce(n.channel_sent_json ->> 'inApp', 'true') <> 'false'
               and ${keyset}
             order by n.created_at desc, n.id desc
             limit ${limit}) p
      -- HP1: feedback, read only by a holder of help.feedback.read in its company (its policy).
      left join lateral (
        select f.screen, f.body, pr.display_name
          from help_feedback f
          left join principals pr on pr.id = f.author_id
         where p.subject_type = 'feedback' and f.id = p.subject_id and f.entity_id = p.entity_id
      ) fb on true
      left join lateral (
        select pr.project_no, pr.account_id
          from projects pr
         where pr.id = case when p.subject_type = 'project' then p.subject_id
                            else (p.payload_json ->> 'projectId')::uuid end
           and pr.entity_id = p.entity_id
         -- Read for each row by its key. Without the limit the planner may join the page to the
         -- whole table, and then asks of every project whether it is the reader's own.
         limit 1
      ) pj on true
      left join lateral (
        select d.dispatch_no, d.sales_order_id, so.account_id
          from dispatches d
          left join sales_orders so on so.id = d.sales_order_id and so.entity_id = d.entity_id
         where p.subject_type = 'dispatch' and d.id = p.subject_id and d.entity_id = p.entity_id
         limit 1
      ) dp on true
      left join lateral (
        select po.po_no, v.name as vendor_name
          from purchase_orders po
          left join vendors v on v.id = po.vendor_id
         where p.subject_type = 'purchase_order' and po.id = p.subject_id
           and po.entity_id = p.entity_id
         limit 1
      ) pu on true
      ${leftPersonSql(ctx)}
     order by p.created_at desc, p.id desc`;
}

const toIso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();

/**
 * The caller's notices in the request's companies that show in the centre, newest first, keyset
 * on `(created_at, id)` (docs/03-roadmap-appendix/phase1.md §8.1). The customer's or the vendor's name, the
 * number of the quote, order, project, dispatch or purchase order, and a feedback's screen, words
 * and sender (HP1), are read only where the caller may read them (RLS), so a notice about a record
 * the caller no longer reads still shows, without them.
 */
export async function listNotices(ctx: Ctx, rawInput: unknown): Promise<NoticePageDto> {
  const input = parseQueryInput(ListNoticesInput, rawInput, 'notifications.list');
  return noticePage(input, [await readNotices(ctx, input)]);
}

/**
 * The notices of a whole request: the notices are the person's own, but a teammate's customer,
 * quote or order is read with their team, so a team reader's are read company by company
 * (`readAcrossCompanies()`) and name what each company would show them. A notice of one company may
 * be about a customer of the reader's own in another, whom only the whole request names.
 */
export async function listNoticesAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<NoticePageDto> {
  const input = parseQueryInput(ListNoticesInput, rawInput, 'notifications.list');
  const page = noticePage(
    input,
    await readAcrossCompanies(principal, NAMES_READ, undefined, read, (ctx) =>
      readNotices(ctx, input),
    ),
  );
  const unnamed = page.items.flatMap((n) =>
    n.customerName === null && n.accountId !== null ? [n.accountId] : [],
  );
  if (unnamed.length === 0 || !readsTeamsApart(principal, NAMES_READ)) return page;
  const names = await read({}, (ctx) => customerNames(ctx, unnamed));
  return {
    ...page,
    items: page.items.map((n) =>
      n.customerName === null && n.accountId !== null
        ? { ...n, customerName: names.get(n.accountId) ?? null }
        : n,
    ),
  };
}

/** The names of the customers the caller may read, by id. */
async function customerNames(ctx: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  const a = schema.accounts;
  const rows = await ctx.tx
    .select({ id: a.id, name: a.name })
    .from(a)
    .where(inArray(a.id, [...new Set(ids)]));
  return new Map(rows.flatMap((r) => (r.name === '' ? [] : [[r.id, r.name] as const])));
}

/** What the names on a notice are read under. */
const NAMES_READ: readonly PermissionKey[] = ['crm.account.read', 'crm.lead.read'];

const NOTICE_ORDER: MergeOrder = {
  key: { type: 'timestamptz', nullable: false },
  direction: 'desc',
};

type NoticesInput = z.output<typeof ListNoticesInput>;

interface ListedNotices {
  rows: { place: RowPlace; item: NoticeDto }[];
  more: boolean;
}

function noticePage(input: NoticesInput, parts: readonly ListedNotices[]): NoticePageDto {
  const { rows, more } = mergeParts(NOTICE_ORDER, parts, input.limit);
  const last = rows.at(-1)?.place;
  return {
    items: rows.map((r) => r.item),
    nextCursor: more && last !== undefined ? encodeCursor({ t: last.value, id: last.id }) : null,
  };
}

/** A name as it is said: the empty one of a customer whose data was erased is none. */
const saidName = (name: string | undefined): string | null =>
  name === undefined || name === '' ? null : name;

/** One request context's page of the caller's notices after the cursor, in order. */
async function readNotices(ctx: Ctx, input: NoticesInput): Promise<ListedNotices> {
  const after = input.cursor === undefined ? undefined : decodeCursor(NoticeCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = (await ctx.tx.execute(
    noticeListSql(ctx, input.limit + 1, after),
  )) as unknown as NoticeRow[];
  const page = rows.slice(0, input.limit);
  // Whoever sends an order without reading it in full is still told which one it is.
  const orders = await orderNamesForDispatcher(
    ctx,
    page.flatMap((r) => {
      if (r.subject_type === 'sales_order' && r.order_no === null) return [r.subject_id];
      return r.customer_name === null && r.dispatch_order_id !== null ? [r.dispatch_order_id] : [];
    }),
  );
  return {
    rows: page.map((r) => {
      const payload = NoticePayloadSchema.catch({}).parse(r.payload_json);
      const item = NoticeDto.parse({
        id: r.id,
        entityId: r.entity_id,
        type: r.type,
        subjectType: r.subject_type,
        subjectId: r.subject_id,
        accountId: payload.accountId ?? null,
        opportunityId: payload.opportunityId ?? null,
        quoteId: payload.quoteId ?? null,
        customerName:
          r.customer_name ??
          // Whoever sends the goods without reading the order in full; an erased name is none.
          saidName(
            r.dispatch_order_id === null
              ? undefined
              : orders.get(r.dispatch_order_id)?.customerName,
          ),
        quoteNo: r.quote_no,
        orderNo: r.order_no ?? orders.get(r.subject_id)?.soNo ?? null,
        feedback:
          r.feedback_screen === null || r.feedback_text === null
            ? null
            : { screen: r.feedback_screen, text: r.feedback_text, from: r.feedback_from },
        agent: payload.agent ?? null,
        actionType: payload.actionType ?? null,
        companyName: r.company_name,
        projectId: payload.projectId ?? null,
        projectNo: r.project_no,
        dispatchNo: r.dispatch_no,
        poNo: r.po_no,
        vendorName: r.vendor_name,
        alertOpen: r.alert_open,
        phone:
          r.phone_person === null || r.phone_asked_by === null
            ? null
            : { person: r.phone_person, askedBy: r.phone_asked_by },
        left:
          r.left_user === null
            ? null
            : {
                userId: r.left_user,
                name: r.left_name,
                leftOn: r.left_on,
                takenOff: r.left_taken_off,
                canSignIn: r.left_can_sign_in,
              },
        createdAt: toIso(r.created_at),
        readAt: r.read_at === null ? null : toIso(r.read_at),
      });
      return { place: { value: r.created_text, id: r.id }, item };
    }),
    more: rows.length > input.limit,
  };
}

/** The bell's count as a query (`countNotices`), for the notifications spike. */
export function noticeCountQuery(ctx: Ctx) {
  const n = schema.notifications;
  const unread = ctx.tx
    .select({ one: sql`1` })
    .from(n)
    .where(
      and(
        eq(n.userId, ctx.principal.id),
        inArray(n.entityId, [...ctx.entityIds]),
        isNull(n.readAt),
      ),
    )
    .limit(NOTICE_COUNT_LIMIT)
    .as('unread_notices');
  return ctx.tx.select({ unread: sql<number>`count(*)::int` }).from(unread);
}

/** How many unread notices the caller has in the request's companies, up to the bell's limit. */
export async function countNotices(ctx: Ctx): Promise<NoticeCountDto> {
  const [row] = await noticeCountQuery(ctx);
  return { unread: row?.unread ?? 0 };
}
