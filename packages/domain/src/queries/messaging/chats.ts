import {
  CHAT_WORDS_MAX,
  ChatDto,
  ChatPageDto,
  DomainError,
  ListChatsInput,
  type ChatView,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { istDayStart } from '../../numbering/financial-year';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import {
  afterCursor,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type KeysetOrder,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { shownFiles, THREAD_COLUMNS, toThread, type ThreadRow } from './whatsapp';

// The chats of `/messages` in its three views (docs/runs/phase7/vs-leads.md, reads R5 and R6), each
// row with the customer's last words. Every view holds only chats the caller may answer, by the rule
// the send command checks, under the chat's own read rule.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const entityList = (ids: readonly number[]): SQL => sql`${`{${ids.join(',')}}`}::int[]`;

/**
 * A chat the caller may answer, over the alias `t`. The rule is `app.whatsapp_send_scope_ok()`;
 * whoever may write to the whole company passes its first line, which is asked once here instead of
 * for each chat (500 ms over 6,600 waiting chats, else).
 */
const ANSWERABLE = sql`((select app.has_perm('messaging.send:entity'))
  or app.whatsapp_send_scope_ok(t.entity_id, t.account_id, t.opportunity_id))`;

/** One of those that waits for an answer from us: what the list holds and the count counts. */
const WAITS = sql`t.needs_reply and ${ANSWERABLE}`;

/**
 * When the customer last wrote, or when the chat began for one they have not written in: the
 * expression of `whatsapp_threads_entity_latest_idx`, as `case` for the reason given there.
 */
const LATEST = sql`(case when t.last_inbound_at is null then t.created_at else t.last_inbound_at end)`;

/** The order a view is read in: the longest wait first, else the latest chat first. */
function orderOf(view: ChatView): KeysetOrder {
  return {
    name: view,
    // A waiting chat always has the message it waits on.
    key: {
      expr: view === 'waiting' ? sql`t.last_inbound_at` : LATEST,
      type: 'timestamptz',
      nullable: false,
    },
    direction: view === 'waiting' ? 'asc' : 'desc',
    id: sql`t.id`,
  };
}

function inView(view: ChatView, now: Date): SQL {
  switch (view) {
    case 'waiting':
      return sql`t.last_inbound_at is not null and ${WAITS}`;
    case 'answered':
      return sql`not t.needs_reply and t.last_inbound_at is not null
        and ${LATEST} >= ${istDayStart(now).toISOString()}::timestamptz and ${ANSWERABLE}`;
    case 'all':
      return ANSWERABLE;
  }
}

interface ChatRow extends ThreadRow {
  sort_value: string;
  words: string | null;
  words_kind: string | null;
  file_id: string | null;
}

interface ChatFilter {
  view: ChatView;
  cursor?: string | undefined;
  limit: number;
}

/**
 * One view of the chats the caller may answer, with how many wait for them on the first page. A
 * team lead of several companies is read company by company, each with the team they lead there
 * (`readAcrossCompanies()`).
 */
export async function listChatsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<ChatPageDto> {
  const input = parseQueryInput(ListChatsInput, rawInput, 'messaging.chats');
  const parts = await readAcrossCompanies(
    principal,
    ['messaging.send', 'crm.account.read', 'crm.lead.read'],
    input.entityId,
    read,
    (ctx) => readChats(ctx, input, now),
  );
  const order = orderOf(input.view);
  const { rows, more } = mergeParts(order, parts, input.limit);
  return ChatPageDto.parse({
    items: rows.map((r) => r.chat),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
    waiting: input.cursor === undefined ? parts.reduce((sum, part) => sum + part.waiting, 0) : null,
  });
}

/** One request context's page of a view after the cursor, each chat with its place in the order. */
async function readChats(ctx: Ctx, input: ChatFilter, now: Date) {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the chats are for people, not agents');
  }
  checkPermission(ctx.principal, 'messaging.send', 'own');
  const found = (await ctx.tx.execute(chatsSql(input, ctx.entityIds, now))) as unknown as ChatRow[];
  const page = found.slice(0, input.limit);
  const files = await shownFiles(ctx, page);
  const [count] =
    input.cursor === undefined
      ? ((await ctx.tx.execute(waitingCountSql(ctx.entityIds))) as unknown as { n: number }[])
      : [];
  return {
    rows: page.map((row) => ({
      chat: ChatDto.parse({
        ...toThread(row),
        lastWords:
          row.words_kind === null
            ? null
            : {
                text: row.words,
                hasFile: row.words_kind === 'media',
                fileKind: files.get(row.file_id ?? '')?.kind ?? null,
              },
      }),
      place: { value: row.sort_value, id: row.id },
    })),
    more: found.length > input.limit,
    waiting: count?.n ?? 0,
  };
}

/** How many chats wait for the caller, exported so its plan can be explained. */
export function waitingCountSql(entityIds: readonly number[]): SQL {
  return sql`
    select count(*)::int as n from whatsapp_threads t
     where t.entity_id = any(${entityList(entityIds)}) and ${WAITS}`;
}

/**
 * One page of a view and the row after it, as SQL, exported so the plan of the very statement can
 * be explained. Each company is read on its own, in the order of an index, so each stops after as
 * many chats as the page takes; the companies' pages are merged, and only then is the customer's
 * last message looked up, one row for each chat of the page.
 */
export function chatsSql(input: ChatFilter, entityIds: readonly number[], now: Date): SQL {
  const order = orderOf(input.view);
  const after = afterCursor(order, input.cursor) ?? sql`true`;
  const dir = order.direction === 'asc' ? sql`asc` : sql`desc`;
  return sql`
    select w.*, m.words, m.words_kind, m.file_id
      from (
        select p.*
          from unnest(${entityList(entityIds)}) c(entity_id)
         cross join lateral (
           select ${THREAD_COLUMNS}, ${order.key.expr} as sorted, ${sortText(order)} as sort_value
             from whatsapp_threads t
            where t.entity_id = c.entity_id and ${inView(input.view, now)} and ${after}
            order by ${sql.join(orderTerms(order), sql`, `)}
            limit ${input.limit + 1}) p
         order by p.sorted ${dir}, p.id ${dir}
         limit ${input.limit + 1}) w
      left join lateral (
        select left(btrim(regexp_replace(m.body_masked, '\\s+', ' ', 'g')), ${CHAT_WORDS_MAX}) as words,
               m.kind as words_kind, m.file_id
          from whatsapp_messages m
         where m.thread_id = w.id and m.entity_id = w.entity_id and m.direction = 'inbound'
         order by m.created_at desc, m.id desc
         limit 1) m on true
     order by w.sorted ${dir}, w.id ${dir}`;
}
