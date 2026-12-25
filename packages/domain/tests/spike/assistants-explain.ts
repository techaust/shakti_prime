// The plans of the assistants' area (vs-assistants):
// `pnpm --filter @shakti/domain exec tsx tests/spike/assistants-explain.ts [--days 120] [--out file]`.
// Fills the local database with 50,000 decided and 5,000 open inbox items of every kind over the four
// companies (60, 20, 10 and 10 of every 100), decided evenly over `--days` days, four in ten of them
// for one of 40 callers in 5 teams, each about a made-up lead or customer with its account, or a
// project; 2,000 vault files, one of 400 passages of 1,500 characters among 20,000; 500 Playbook
// rules, 40 of them from that file; and 5,000 confirmed requests of Talk to Shakti. Then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under row security of each read's own statement for each kind of
// reader, and the time of the whole read through `executeQuery`. Rows are written with the triggers
// off and removed at the end. Local database only. Not part of CI.
import {
  AGENT_PRINCIPAL_IDS,
  KNOWLEDGE_MAX_CHUNKS,
  newId,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { writeFile } from 'node:fs/promises';
import { AGENT_ACTION_TYPES } from '../../src/ai/action-types';
import { executeQuery } from '../../src/command/execute';
import { listInbox, inboxPageQuery } from '../../src/queries/agents/inbox';
import { inboxDecidedQuery, listInboxDecided } from '../../src/queries/agents/inbox-decided';
import { countInboxWaiting, inboxWaitingQuery } from '../../src/queries/agents/inbox-waiting';
import {
  fileTextCountQuery,
  fileTextQuery,
  readKnowledgeFileText,
} from '../../src/queries/knowledge/file-text';
import {
  countPlaybook,
  listRulesFromFile,
  loadPlaybookPeople,
  playbookCountQuery,
  rulesFromFileQuery,
} from '../../src/queries/knowledge/playbook-rules';
import {
  getKnowledgeFile,
  knowledgeListQuery,
  listKnowledgeFiles,
} from '../../src/queries/knowledge/vault';
import { listVoiceCommandLinks } from '../../src/queries/voice/command-links';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const args = process.argv.slice(2);
const option = (name: string): string | undefined =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined;
const DAYS = Number(option('days') ?? 120);
const OUT = option('out');
const DECIDED = 50_000;
const OPEN = 5_000;
const FILES = 2_000;
const PASSAGES = 20_000;
const RULES = 500;
const COMMANDS = 5_000;
const RUNS = 30;

const RUN = '01990000-0000-7000-8000-00000000e0e2';
const LONG_FILE = '01990000-0000-7000-8000-00000000e0e3';
const SESSION = '01990000-0000-7000-8000-00000000e0e4';

let output = '';
const print = (text: string) => {
  output += text;
  process.stdout.write(text);
};

const asOwner = (
  work: (tx: Parameters<Parameters<typeof asMigrator>[0]>[0]) => Promise<unknown>,
): Promise<unknown> =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await work(tx as unknown as typeof m);
    }),
  );

const remove = () =>
  asOwner(async (tx) => {
    await tx`delete from voice_commands where session_id = ${SESSION}`;
    await tx`delete from playbook_directives where title like 'EXPLA rule %'`;
    await tx`delete from knowledge_chunks where knowledge_file_id in
              (select id from knowledge_files where title like 'EXPLA file %')`;
    await tx`delete from files where key like 'expla/%'`;
    await tx`delete from knowledge_files where title like 'EXPLA file %'`;
    await tx`delete from opportunities where account_id in (select id from accounts where name like 'EXPLA customer %')`;
    await tx`delete from account_entities where account_id in (select id from accounts where name like 'EXPLA customer %')`;
    await tx`delete from accounts where name like 'EXPLA customer %'`;
    await tx`delete from projects where project_no like 'EXPLA/%'`;
    await tx`delete from inbox_items where agent_action_id in (select id from agent_actions where run_id = ${RUN})
              or note = 'EXPLA note'`;
    await tx`delete from agent_actions where run_id = ${RUN}`;
    await tx`delete from agent_runs where id = ${RUN}`;
  });

async function seedInbox(callers: readonly string[], teams: readonly string[], by: string) {
  const agent = AGENT_PRINCIPAL_IDS['agent:copilot'];
  const kinds = Object.values(AGENT_ACTION_TYPES).filter((t) => t.command !== undefined);
  await asOwner(async (tx) => {
    await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, duration_ms, request_id)
      values (${RUN}, 1, 'agent:copilot', ${agent}, 'assistants_explain', 'crm.task.create', 'proposed', 1, ${RUN})`;
    await tx`
      create temporary table expla on commit drop as
      select g, app.uuid_v7() as item, app.uuid_v7() as action, app.uuid_v7() as subject, app.uuid_v7() as account,
             case when g % 20 = 0 then null else (${kinds.map((k) => k.name)}::text[])[1 + g % ${kinds.length}] end as kind,
             case when g % 20 = 0 then 'account'
                  else (${kinds.map((k) => k.subjectType)}::text[])[1 + g % ${kinds.length}] end as subject_type,
             (array[1, 1, 1, 1, 1, 1, 2, 2, 3, 4])[1 + (g / 10) % 10] as entity_id,
             g <= ${OPEN} as open, (hashint4(g) & 3) as roll,
             case when (hashint4(g) & 1023) < 410 or g % 20 = 0 then 1 + (hashint4(g * 7) & 1023) % ${callers.length} end as person,
             case when g <= ${OPEN} then now() - g * interval '5 minutes'
                  else now() - (g - ${OPEN}) * (${DAYS} * interval '1 day' / ${DECIDED}) end as at
        from generate_series(1, ${OPEN + DECIDED}) g`;
    await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, edited, decided_by, decided_at, created_at, created_by)
      select action, entity_id, ${RUN}, 'agent:copilot', kind,
             jsonb_build_object('entityId', entity_id, 'otherOpportunityId', subject, 'facts', jsonb_build_object('pumpDepthFt', 200)),
             'needs_approval', case when open then 'proposed' when roll = 0 then 'rejected' else 'approved' end, not open and roll = 1,
             case when open then null else ${by}::uuid end, case when open then null else at end, at - interval '1 hour', ${agent}
        from expla where kind is not null`;
    await tx`insert into accounts (id, type, name, created_by)
      select account, 'farm', 'EXPLA customer ' || g, ${agent} from expla`;
    await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
      select app.uuid_v7(), account, entity_id, (${callers}::uuid[])[person],
             (${teams}::uuid[])[1 + person % ${teams.length}], ${agent} from expla`;
    await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
      select subject, entity_id, account, s.pipeline_id, s.id, (${callers}::uuid[])[person],
             (${teams}::uuid[])[1 + person % ${teams.length}], ${agent}
        from expla, (select id, pipeline_id from pipeline_stages where entity_id is null order by position, id limit 1) s
       where subject_type = 'opportunity'`;
    await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, owner_id, created_by)
      select subject, entity_id, 'EXPLA/' || g, '2098-99', app.uuid_v7(), account, 'farmer_pumps', 'none', 'standard', null, ${agent}
        from expla where subject_type = 'project'`;
    await tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type, subject_id, note, segment, agent_action_id, state, done_by, done_at, created_at, created_by)
      select item, entity_id, case when kind is null then 'routed_work' else 'agent_suggestion' end,
             (${callers}::uuid[])[person], (${teams}::uuid[])[1 + person % ${teams.length}], subject_type,
             case when subject_type = 'account' then account else subject end,
             case when kind is null then 'EXPLA note' end, case when kind is null then 'farmer_pumps' end,
             case when kind is null then null else action end, case when open then 'open' else 'done' end,
             case when open then null when person is not null and roll > 1 then (${callers}::uuid[])[person] else ${by}::uuid end,
             case when open then null else at end, at - interval '1 hour', ${agent} from expla`;
  });
}

async function seedKnowledge(by: string) {
  await asOwner(async (tx) => {
    await tx`
      create temporary table expla on commit drop as
      select g, case when g = 1 then ${LONG_FILE}::uuid else app.uuid_v7() end as id, app.uuid_v7() as upload,
             (array[1, 1, 2, 3, 4, null])[1 + g % 6]::smallint as entity_id,
             case when g = 1 then 'staff_ai_ok' when g % 10 < 7 then 'staff_ai_ok' when g % 10 < 9 then 'management' else 'exec_only' end as sensitivity,
             (array['pdf', 'pdf', 'photo', 'word', 'excel', 'audio'])[1 + (g / 6) % 6] as source_type,
             'EXPLA file ' || (array['pump', 'panel', 'inverter', 'subsidy', 'warranty'])[1 + g % 5]
               || (array[' care guide ', ' price note ', ' site form ', ' training '])[1 + g % 4] || g as title
        from generate_series(1, ${FILES}) g`;
    await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      select upload, coalesce(entity_id, 1), 'knowledge', 'spike', 'expla/' || g, 'spike.pdf', 'application/pdf', 1, ${'e'.repeat(64)}, 'ready', ${by} from expla`;
    await tx`insert into knowledge_files (id, entity_id, file_id, title, sensitivity, source_type, state, chunks, indexed_at, created_at, created_by)
      select id, entity_id, upload, title, sensitivity, source_type, 'indexed', case when g = 1 then ${KNOWLEDGE_MAX_CHUNKS} else 10 end, now(),
             now() - g * interval '3 hours', ${by} from expla`;
    // The other files' passages: ten each, their vectors told apart by one number.
    await tx`insert into knowledge_chunks (id, knowledge_file_id, entity_id, sensitivity, position, chunk_text, embedding)
      select app.uuid_v7(), id, entity_id, sensitivity, p, repeat('pump care at the borewell ', 57),
             (array_fill(0.03::real, array[1023]) || (g * 10 + p)::real)::vector
        from expla, generate_series(0, case when g = 1 then ${KNOWLEDGE_MAX_CHUNKS - 1} else 9 end) p
       where g * 10 <= ${PASSAGES}`;
    await tx`insert into playbook_directives (id, entity_id, type, audience, title, text, source_file_id, source_position, state, approved_by, approved_at, checked_at, retired_reason, retired_at, created_by)
      select app.uuid_v7(), (array[1, 2, 3, 4, null])[1 + g % 5]::smallint, (array['policy', 'sop', 'faq', 'tone'])[1 + g % 4],
             (array['staff', 'customer', 'management'])[1 + g % 3], 'EXPLA rule ' || g, 'Synthetic rule ' || g,
             case when g <= 40 then ${LONG_FILE}::uuid end, case when g <= 40 then g end, state,
             case when state = 'approved' then ${by}::uuid end, case when state = 'approved' then now() end, now(),
             case when state = 'retired' then 'Old' end, case when state = 'retired' then now() end, ${by}
        from (select g, (array['draft', 'approved', 'approved', 'approved', 'retired'])[1 + (g / 3) % 5] as state
                from generate_series(1, ${RULES}) g) r`;
  });
}

/** Confirmed requests of `by`, on the leads seeded; answers the last twenty. */
async function seedCommands(by: string): Promise<string[]> {
  await asOwner(
    (
      tx,
    ) => tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type, input_json, state, expires_at, decided_at, result_id)
      select app.uuid_v7(), o.entity_id, ${SESSION}, ${by}, app.uuid_v7(), 'crm.task.create',
             jsonb_build_object('entityId', o.entity_id, 'opportunityId', o.id), 'confirmed', now() + interval '15 minutes', now(), app.uuid_v7()
        from opportunities o join accounts a on a.id = o.account_id
       where a.name like 'EXPLA customer %' limit ${COMMANDS}`,
  );
  const rows = await asMigrator(
    (m) =>
      m<
        { id: string }[]
      >`select id from voice_commands where session_id = ${SESSION} order by id desc limit 20`,
  );
  return rows.map((r) => r.id);
}

async function explain(label: string, who: Principal, of: (ctx: Ctx) => SQLWrapper): Promise<void> {
  const plan = await asPrincipal(who, async (ctx) => {
    const statement: SQL = of(ctx).getSQL();
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers) ${statement}`,
    )) as unknown as Record<string, string>[];
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  print(`\n=== ${label} ===\n${plan}\n`);
}

const timings: string[] = [];
/** The whole read, as a page asks for it. */
async function time(
  label: string,
  who: Principal,
  read: (ctx: Ctx) => Promise<unknown>,
): Promise<void> {
  const took: number[] = [];
  for (let i = 0; i < RUNS + 5; i += 1) {
    const started = performance.now();
    await executeQuery(who, {}, read, {
      name: 'spike.assistants',
      logger: { log: () => undefined },
    });
    if (i >= 5) took.push(performance.now() - started);
  }
  took.sort((a, b) => a - b);
  const at = (p: number) =>
    (took[Math.min(took.length - 1, Math.floor(p * took.length))] ?? 0).toFixed(1);
  timings.push(`${label}: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms`);
}

await prepareDatabase();
await remove();
const teams: string[] = [];
for (let i = 0; i < 5; i += 1) teams.push(await createTestTeam(null, `EXPLA team ${String(i)}`));
const callers: Principal[] = [];
for (let i = 0; i < 40; i += 1) {
  callers.push(
    await createTestPrincipal('tele_caller_cc', [1], { teamId: teams[(i + 1) % 5] ?? newId() }),
  );
}
try {
  const executive = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('general_manager');
  const started = Date.now();
  await seedInbox(
    callers.map((c) => c.id),
    teams,
    executive.id,
  );
  await seedKnowledge(executive.id);
  const commands = await seedCommands(executive.id);
  await asMigrator(
    (
      m,
    ) => m`analyze inbox_items, agent_actions, opportunities, accounts, account_entities, projects,
                     knowledge_files, knowledge_chunks, playbook_directives, voice_commands`,
  );
  print(
    `seeded in ${String(Math.round((Date.now() - started) / 1000))} s, decided over ${String(DAYS)} days\n`,
  );

  const from = new Date(Date.now() - 30 * 86_400_000);
  const one = (who: Principal): Principal => ({ ...who, entityIds: [1] });
  const small = (who: Principal): Principal => ({ ...who, entityIds: [4] });
  const caller = callers[0] ?? executive;
  const readers: [string, Principal][] = [
    ['Executive, all companies', executive],
    ['General Manager, all companies', manager],
    ['General Manager, the largest company', one(manager)],
    ['General Manager, the smallest company', small(manager)],
    ['Project Manager, one company', await createTestPrincipal('project_manager', [1])],
    ['Accounts, one company (work passed on alone)', await createTestPrincipal('accounts', [1])],
    ['Accounts, all companies', await createTestPrincipal('accounts')],
    ['a caller', caller],
    [
      'a team lead',
      await createTestPrincipal('sales_team_lead', [1], { teamId: caller.teamId ?? newId() }),
    ],
    [
      'Executive without crm.lead.write, all companies',
      {
        ...executive,
        permissions: executive.permissions.filter((p) => p.key !== 'crm.lead.write'),
      },
    ],
  ];
  for (const [label, who] of readers) {
    await explain(`decided: ${label}`, who, (ctx) => inboxDecidedQuery(ctx, from, 50));
    await time(`decided: ${label}`, who, (ctx) => listInboxDecided(ctx, { limit: 50 }));
  }
  for (const [label, who] of readers) {
    await explain(`waiting: ${label}`, who, (ctx) => inboxWaitingQuery(ctx));
    await time(`waiting: ${label}`, who, (ctx) => countInboxWaiting(ctx));
  }
  const kind = 'crm.duplicate.suggest';
  await explain('the list of one kind, General Manager, all companies', manager, (ctx) =>
    inboxPageQuery(ctx, { limit: 50, group: kind }, undefined),
  );
  await time('the list, General Manager, all companies', manager, (ctx) =>
    listInbox(ctx, { limit: 50 }),
  );
  await time('the list of one kind, with its details', manager, (ctx) =>
    listInbox(ctx, { limit: 50, group: kind }),
  );
  const [oldest] = await asMigrator(
    (m) =>
      m<
        { id: string }[]
      >`select id from inbox_items where state = 'open' and entity_id = 1 order by created_at limit 1`,
  );
  await explain('one item of the list, General Manager', manager, (ctx) =>
    inboxPageQuery(ctx, { limit: 1, itemId: oldest?.id }, undefined),
  );

  const filter = { query: 'subsidy site', sourceType: null, company: null } as const;
  for (const [label, who] of [
    ['a caller', caller],
    ['an Executive', executive],
  ] as const) {
    await explain(`files by name: ${label}`, who, (ctx) =>
      knowledgeListQuery(ctx, undefined, filter),
    );
    await time(`files by name: ${label}`, who, (ctx) =>
      listKnowledgeFiles(ctx, { query: filter.query }),
    );
    await time(`files by name, none found: ${label}`, who, (ctx) =>
      listKnowledgeFiles(ctx, { query: 'nothing has this' }),
    );
    await time(`files, one kind and company: ${label}`, who, (ctx) =>
      listKnowledgeFiles(ctx, { sourceType: 'audio', company: 1 }),
    );
  }
  await explain('a file’s page, General Manager', manager, (ctx) =>
    fileTextCountQuery(ctx, LONG_FILE),
  );
  for (const place of [0, 200, KNOWLEDGE_MAX_CHUNKS - 1]) {
    await explain(`a file’s text from ${String(place)}, a caller`, caller, (ctx) =>
      fileTextQuery(ctx, LONG_FILE, place),
    );
    await time(`a file’s text from ${String(place)}, a caller`, caller, (ctx) =>
      readKnowledgeFileText(ctx, { knowledgeFileId: LONG_FILE, from: place }),
    );
  }
  await time('a file’s facts, General Manager', manager, (ctx) => getKnowledgeFile(ctx, LONG_FILE));
  await explain('the rules from a file, General Manager', manager, (ctx) =>
    rulesFromFileQuery(ctx, LONG_FILE),
  );
  await time('the rules from a file, General Manager', manager, (ctx) =>
    listRulesFromFile(ctx, { knowledgeFileId: LONG_FILE }),
  );
  await explain('the Playbook’s counts, General Manager', manager, (ctx) =>
    playbookCountQuery(ctx, { type: null, company: null }),
  );
  await time('the Playbook’s counts, General Manager', manager, (ctx) => countPlaybook(ctx, {}));
  const [rule] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from playbook_directives where title = 'EXPLA rule 250'`,
  );
  await time('a rule’s people, General Manager', manager, (ctx) =>
    loadPlaybookPeople(ctx, { directiveId: rule?.id }),
  );
  await time('the links of twenty requests, Executive', executive, (ctx) =>
    listVoiceCommandLinks(ctx, { commandIds: commands }),
  );
  print(
    `\n=== Whole reads through executeQuery, ${String(RUNS)} runs ===\n${timings.join('\n')}\n`,
  );
  if (OUT !== undefined) await writeFile(OUT, output);
} finally {
  await remove();
  await asOwner(async (tx) => {
    await tx`delete from teams where id = any(${teams})`;
    await tx`delete from principals where id = any(${callers.map((c) => c.id)})`;
  });
  await closeDb();
}
