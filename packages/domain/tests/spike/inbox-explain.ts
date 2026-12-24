// The Agent Inbox's plans: `pnpm --filter @shakti/domain exec tsx tests/spike/inbox-explain.ts`.
// Fills the local database with 6,000 open and 24,000 decided suggestions of every kind in company 1,
// each about a made-up lead, customer or project, a tenth of them for one caller, then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under row security of the list's first page and the top bar's count for
// each kind of reader: a General Manager and an Executive (every kind), a Project Manager (three),
// Accounts (none, so every open item is passed over), the caller, and an Executive whose role lacks
// the work on leads, for whom each such item asks whether anybody could decide it, and a General
// Manager can. Last, the plan of the messages a page of 50 drafted replies answers and of when each
// customer last wrote since, over 50 chats of 2,000 messages each. Rows are written with the triggers
// off and removed at the end. Local database only. Not part of CI.
import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { AGENT_ACTION_TYPES } from '../../src/ai/action-types';
import {
  answeredMessagesSql,
  inboxCountQuery,
  inboxPageQuery,
} from '../../src/queries/agents/inbox';

const RUN = '01990000-0000-7000-8000-00000000e0e1';
const ITEMS = 30_000;

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from opportunities where id in (select subject_id from inbox_items
                where agent_action_id in (select id from agent_actions where run_id = ${RUN}))`;
      await tx`delete from inbox_items where agent_action_id in
                (select id from agent_actions where run_id = ${RUN})`;
      await tx`delete from agent_actions where run_id = ${RUN}`;
      await tx`delete from agent_runs where id = ${RUN}`;
    }),
  );
}

async function seed(caller: string): Promise<void> {
  await remove();
  const agent = AGENT_PRINCIPAL_IDS['agent:copilot'];
  const kinds = Object.values(AGENT_ACTION_TYPES).filter((t) => t.command !== undefined);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, duration_ms, request_id)
        values (${RUN}, 1, 'agent:copilot', ${agent}, 'inbox_explain', 'crm.task.create', 'proposed', 1, ${RUN})`;
      await tx`
        with n as (
          select g, app.uuid_v7() as action, app.uuid_v7() as subject,
                 (${kinds.map((k) => k.name)}::text[])[1 + g % ${kinds.length}] as kind,
                 (${kinds.map((k) => k.subjectType)}::text[])[1 + g % ${kinds.length}] as subject_type,
                 (g / 10) % 5 = 0 as open, case when (g / 100) % 10 = 0 then ${caller}::uuid end as assignee,
                 now() - g * interval '1 minute' as at
            from generate_series(1, ${ITEMS}) g),
        actions as (
          insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, decided_by, decided_at, created_at, created_by)
          select action, 1, ${RUN}, 'agent:copilot', kind, jsonb_build_object('entityId', 1),
                 'needs_approval', case when open then 'proposed' else 'rejected' end,
                 case when open then null else ${caller}::uuid end, case when open then null else at end, at, ${agent}
            from n returning id),
        leads as (
          insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
          select subject, 1, app.uuid_v7(), app.uuid_v7(), app.uuid_v7(), assignee, ${agent}
            from n where subject_type = 'opportunity' returning id)
        insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, agent_action_id, state, done_by, done_at, created_at, created_by)
        select app.uuid_v7(), 1, 'agent_suggestion', assignee, subject_type, subject, action,
               case when open then 'open' else 'done' end, case when open then null else ${caller}::uuid end,
               case when open then null else at end, at, ${agent} from n`;
    }),
  );
  await asMigrator((m) => m`analyze inbox_items, agent_actions, opportunities`);
}

async function explain(label: string, who: Principal, of: 'count' | 'page'): Promise<void> {
  const rows = await asPrincipal(who, async (ctx) => {
    const query: SQL = (
      of === 'count' ? inboxCountQuery(ctx) : inboxPageQuery(ctx, { limit: 50 }, undefined)
    ).getSQL();
    return (await ctx.tx.execute(sql`explain (analyze, buffers) ${query}`)) as unknown as Record<
      string,
      string
    >[];
  });
  process.stdout.write(
    `\n=== ${label}: ${of} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
  );
}

/**
 * The page's drafted replies: 50 open items of the run, each on a chat of its own. `named`: each
 * names the last message the assistant had read, here the chat's last, so none is found since.
 */
async function explainAnswers(who: Principal, readable: boolean, named: boolean): Promise<void> {
  const channel = newId();
  try {
    const drafts = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const made = await tx<{ item: string; thread: string }[]>`
          with picked as (
            select i.id as item, app.uuid_v7() as thread, app.uuid_v7() as account
              from inbox_items i join agent_actions a on a.id = i.agent_action_id
             where a.run_id = ${RUN} and i.state = 'open'
             order by i.created_at desc limit 50),
          threads as (
            insert into whatsapp_threads (id, entity_id, channel_id, account_id, created_by)
            select thread, 1, ${channel}, account, ${who.id} from picked),
          customers as (
            insert into account_entities (id, account_id, entity_id, created_by)
            select app.uuid_v7(), account, 1, ${who.id} from picked where ${readable})
          select item, thread from picked`;
        await tx`
          insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, provider_message_id, created_at)
          select app.uuid_v7(), 1, t.id, 'inbound', 'text', 'Is it in stock?', 'explain-' || app.uuid_v7(),
                 now() - n * interval '5 minutes'
            from whatsapp_threads t, generate_series(1, 2000) n where t.channel_id = ${channel}`;
        const last = await tx<{ thread: string; id: string }[]>`
          select m.thread_id as thread, max(m.id::text) as id from whatsapp_messages m
            join whatsapp_threads t on t.id = m.thread_id where t.channel_id = ${channel} group by 1`;
        const lastOf = new Map(last.map((l) => [l.thread, l.id]));
        return made.map((d) => ({
          ...d,
          entity: 1,
          read: named ? (lastOf.get(d.thread) ?? null) : null,
        }));
      }),
    );
    await asMigrator((m) => m`analyze whatsapp_messages, whatsapp_threads`);
    const rows = await asPrincipal(
      who,
      async (ctx) =>
        (await ctx.tx.execute(
          sql`explain (analyze, buffers) ${answeredMessagesSql(drafts)}`,
        )) as unknown as Record<string, string>[],
    );
    process.stdout.write(
      `\n=== The messages 50 drafts answer, on chats the reader ${readable ? 'reads' : 'may not read'}, by ${named ? 'the last message read' : 'the moment they were filed'} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
    );
  } finally {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from account_entities where account_id in
                  (select account_id from whatsapp_threads where channel_id = ${channel})`;
        await tx`delete from whatsapp_messages where thread_id in
                  (select id from whatsapp_threads where channel_id = ${channel})`;
        await tx`delete from whatsapp_threads where channel_id = ${channel}`;
      }),
    );
  }
}

await prepareDatabase();
const manager = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }]);
const caller = await createTestPrincipal('tele_caller_lc', [1]);
try {
  await seed(caller.id);
  const executive = await createTestPrincipal('executive', [1]);
  const readers: [string, Principal][] = [
    ['General Manager', await createTestPrincipal('general_manager', [1])],
    ['Executive', executive],
    ['Project Manager', await createTestPrincipal('project_manager', [1])],
    ['Accounts', await createTestPrincipal('accounts', [1])],
    ['Lead Converter', caller],
    [
      'Executive without crm.lead.write',
      {
        ...executive,
        permissions: executive.permissions.filter((p) => p.key !== 'crm.lead.write'),
      },
    ],
  ];
  for (const [label, who] of readers) {
    await explain(label, who, 'count');
    await explain(label, who, 'page');
  }
  for (const named of [true, false]) {
    await explainAnswers(executive, true, named);
    await explainAnswers(executive, false, named);
  }
} finally {
  await remove();
  await asMigrator((m) => m`delete from user_entity_roles where user_id = ${manager.id}`);
  await closeDb();
}
