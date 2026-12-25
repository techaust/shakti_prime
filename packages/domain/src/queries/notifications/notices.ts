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
  ended_at: Date | string | null;
  order_state: string | null;
  order_held: boolean | null;
  lead_called: boolean | null;
  lead_qualified: boolean | null;
  customer_name: string | null;
  quote_no: string | null;
  order_no: string | null;
  feedback_screen: string | null;
  feedback_text: string | null;
  feedback_from: string | null;
  company_name: string | null;
  project_no: string | null;
  alert_open: boolean | null;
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
         where p.type = 'left_can_sign_in' and u.id = p.subject_id
      ) gone on true`;
}

/**
 * One page of the caller's notices as SQL, `limit` rows after the keyset `after`, exported so the
 * notifications spike explains the very statement the centre runs. The page is cut first from
 * the person's own notices, and only its rows look up their customer and quote, each by its key
 * under the policies, so a reader of many customers never pays for all of them.
 */
export function noticeListSql(ctx: Ctx, limit: number, after?: z.output<typeof NoticeCursor>): SQL {
  const keyset =
    after === undefined
      ? sql`true`
      : sql`(n.created_at, n.id) < (${after.t}::text::timestamptz, ${after.id}::uuid)`;
  return sql`
    select p.id, p.entity_id, p.type, p.subject_type, p.subject_id, p.payload_json, p.created_at,
           p.created_at::text as created_text, p.read_at, p.ended_at,
           (select a.name from accounts a
             where a.id = (p.payload_json ->> 'accountId')::uuid) as customer_name,
           (select qt.quote_no from quotes qt
             where qt.id = (p.payload_json ->> 'quoteId')::uuid
               and qt.entity_id = p.entity_id) as quote_no,
           (select so.so_no from sales_orders so
             where p.subject_type = 'sales_order' and so.id = p.subject_id
               and so.entity_id = p.entity_id) as order_no,
           fb.screen as feedback_screen, fb.body as feedback_text, fb.display_name as feedback_from,
           -- What an accepted quote's order still waits for, and how a passed on lead stands.
           sale.state as order_state, sale.held as order_held,
           enquiry.called as lead_called, enquiry.qualified as lead_qualified,
           -- AU1: an agent notice names the company it is about; so does one that counts there.
           (select e.brand_name from entities e
             where (p.type = 'agent_demoted' or p.payload_json ? 'count')
               and e.id = p.entity_id) as company_name,
           -- AG2: a late step names its project, and whether its alert still stands.
           (select pr.project_no from projects pr
             where pr.id = (p.payload_json ->> 'projectId')::uuid
               and pr.entity_id = p.entity_id) as project_no,
           (select sa.dismissed_at is null from project_sla_alerts sa
             where p.subject_type = 'project_sla_alert' and sa.id = p.subject_id
               and sa.entity_id = p.entity_id) as alert_open,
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
        select so.state, so.credit_held_at is not null as held from sales_orders so
         where p.type = 'quote_accepted' and p.ended_at is null
           and so.quote_id = p.subject_id and so.entity_id = p.entity_id
         order by so.created_at desc, so.id desc
         limit 1
      ) sale on true
      left join lateral (
        select exists (select 1 from calls c where c.opportunity_id = o.id) as called,
               ps.position >= q.position as qualified
          from opportunities o
          join pipeline_stages ps on ps.id = o.stage_id
          left join pipeline_stages q
            on q.pipeline_id = o.pipeline_id and q.key = 'qualified' and q.archived_at is null
         where p.type = 'enquiry_routed' and p.ended_at is null
           and o.id = (p.payload_json ->> 'opportunityId')::uuid and o.entity_id = p.entity_id
         -- One row by its key, looked up for the notices it is about and never joined as a whole.
         limit 1
      ) enquiry on true
      ${leftPersonSql(ctx)}
     order by p.created_at desc, p.id desc`;
}

const toIso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();

/**
 * The caller's notices in the request's companies that show in the centre, newest first, keyset
 * on `(created_at, id)` (docs/03-roadmap-appendix/phase1.md §8.1). The customer's name and the quote's number
 * and the order's number, and a feedback's screen, words and sender (HP1), are read only where the
 * caller may read them (RLS), so a notice about a record the caller no longer reads still shows,
 * without them.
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
  return new Map(rows.map((r) => [r.id, r.name]));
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
    page
      .filter((r) => r.subject_type === 'sales_order' && r.order_no === null)
      .map((r) => r.subject_id),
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
        customerName: r.customer_name,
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
        alertOpen: r.alert_open,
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
        count: payload.count ?? null,
        orderWaits:
          r.order_state !== 'draft' || r.order_held === true
            ? null
            : hasGrant(ctx.principal.permissions, 'sales.order.confirm', 'own')
              ? 'confirm'
              : 'others',
        // Told how the lead stands only to whoever can give it to somebody else.
        enquiry:
          r.lead_called !== false || !hasGrant(ctx.principal.permissions, 'crm.lead.assign', 'team')
            ? null
            : r.lead_qualified === true
              ? 'qualified'
              : 'uncalled',
        createdAt: toIso(r.created_at),
        readAt: r.read_at === null ? null : toIso(r.read_at),
        endedAt: r.ended_at === null ? null : toIso(r.ended_at),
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
        isNull(n.endedAt),
      ),
    )
    .limit(NOTICE_COUNT_LIMIT)
    .as('unread_notices');
  return ctx.tx.select({ unread: sql<number>`count(*)::int` }).from(unread);
}

/**
 * How many notices of the caller, in the request's companies, wait: neither read nor over
 * (`ended_at`), up to the bell's limit.
 */
export async function countNotices(ctx: Ctx): Promise<NoticeCountDto> {
  const [row] = await noticeCountQuery(ctx);
  return { unread: row?.unread ?? 0 };
}

/**
 * Whether the push of a notice written a moment ago may still leave (`app.notice_push_due()`): not
 * when what it asks for was done since, when it was read, or when its person left. For the notify
 * worker, right before it sends.
 */
export async function noticePushDue(
  ctx: Pick<RequestContext, 'tx'>,
  notice: { entityId: number; id: string },
): Promise<boolean> {
  const [row] = (await ctx.tx.execute(
    sql`select app.notice_push_due(${notice.entityId}::smallint, ${notice.id}::uuid) as due`,
  )) as unknown as { due: boolean }[];
  return row?.due === true;
}
