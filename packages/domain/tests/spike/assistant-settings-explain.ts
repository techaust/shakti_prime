// The plans of the assistants' pages (docs/runs/phase7/vs-settings-systems.md points 4, 6 and 7):
// `pnpm --filter @shakti/domain exec tsx tests/spike/assistant-settings-explain.ts`. Fills the local
// database with made-up rows and prints `EXPLAIN (ANALYZE, BUFFERS)` of every statement
// `loadAgentSettings()`, `loadAgentSpendSummary()`, `loadAgentWeeks()` and `listAgentRuns()` run, as an Executive and a
// General Manager under the policies: 400,000 runs of four agents in four companies over a year,
// 100,000 of them company 2's with a trace about one of its 3,000 leads, and in company 2 over 92
// days 9,000 practised proposals each of the Triage agent and the Co-pilot and 9,000 decisions on
// the Co-pilot's. And the definers of Is everything working? over 200,000 messages of Google's lead
// forms, 2,000 of them set aside for one form, and 3,000 of WhatsApp to a number of no company: the whole time of each, since a plan shows only the
// call. Everything it made is removed at the end. Local database only (prepareDatabase
// refuses any other host). Not part of CI.
import { AGENT_PRINCIPAL_IDS, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  PIPELINE_SEED,
  principalFor,
  stageId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { listAgentRuns } from '../../src/queries/agents/runs';
import { loadAgentWeeks } from '../../src/queries/agents/record-weeks';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { loadAgentSpendSummary } from '../../src/queries/agents/spend';
import { readWebhookHealth } from '../../src/queries/platform/webhook-health';

const E = 2;
const TRIAGE = AGENT_PRINCIPAL_IDS['agent:triage'];
const COPILOT = AGENT_PRINCIPAL_IDS['agent:copilot'];
const PURPOSE = 'explain_assistants';
/** The lead form its messages wait for, and the id its connection gets. */
const FORM = '799990001';
const SOURCE = '0197a000-0000-7000-8000-00000000e001';

/** Runs `read` with each of its raw statements explained first, exactly as it sends them. */
async function explained(
  label: string,
  who: Principal,
  read: (ctx: RequestContext) => Promise<unknown>,
): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    let n = 0;
    const tx = new Proxy(ctx.tx, {
      get(target, key) {
        if (key !== 'execute') return Reflect.get(target, key) as unknown;
        return async (query: SQL) => {
          const plan = (await target.execute(
            sql`explain (analyze, buffers, costs off) ${query}`,
          )) as unknown as Record<string, string>[];
          n += 1;
          const text = plan.map((r) => Object.values(r)[0]).join('\n');
          process.stdout.write(`\n=== ${label}, statement ${String(n)} ===\n${text}\n`);
          return target.execute(query);
        };
      },
    });
    const started = performance.now();
    await read(ctx);
    const took = performance.now() - started;
    process.stdout.write(`\n### ${label}: ${took.toFixed(1)} ms for the whole read\n`);
    await read({ ...ctx, tx });
  });
}

async function clean(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from agent_run_traces where run_id in (select id from agent_runs where purpose = ${PURPOSE})`;
      await tx`delete from agent_actions where run_id in (select id from agent_runs where purpose = ${PURPOSE})`;
      await tx`delete from agent_runs where purpose = ${PURPOSE}`;
      await tx`delete from opportunities where account_id in (select id from accounts where name like 'EXPLA %')`;
      await tx`delete from account_entities where account_id in (select id from accounts where name like 'EXPLA %')`;
      await tx`delete from accounts where name like 'EXPLA %'`;
      await tx`delete from ingest_sources where id = ${SOURCE}`;
      await tx`delete from webhook_inbox where provider_event_id like ${`${PURPOSE}%`}`;
    }),
  );
}

async function fill(by: string): Promise<void> {
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('no pipeline');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The ids the reads answer with are of version 7, as the app makes them. Rows straight in, without the triggers and foreign keys that slow a bulk load.
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, 'farm', 'EXPLA account ' || g, ${by} from generate_series(1, 3000) g`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        select gen_random_uuid(), a.id, ${E}, ${by} from accounts a where a.name like 'EXPLA %'`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by, created_at)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, ${E}, a.id, ${pipeline.id}, ${stageId(1, 1)}, ${by},
               now() - random() * interval '92 days'
          from accounts a where a.name like 'EXPLA %'`;
      await tx`create temporary table expla_leads on commit drop as
        select o.id, row_number() over () as n from opportunities o
          join accounts a on a.id = o.account_id where a.name like 'EXPLA %'`;
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome,
                                       cost_paise, request_id, created_at)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, 1 + g % 4,
               (array['agent:copilot', 'agent:triage', 'agent:concierge', 'agent:sizing'])[1 + (g / 4) % 4],
               ${COPILOT}, ${PURPOSE}, 'crm.task.create', 'nothing_to_do', 3, 'explain',
               now() - random() * interval '365 days'
          from generate_series(1, 400000) g`;
      await tx`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id,
                                             calls_json, created_at)
        select gen_random_uuid(), r.entity_id, r.id, r.agent, 'opportunity', l.id,
               jsonb_build_array(jsonb_build_object('model', 'claude-haiku-5-5', 'system', 'Rules',
                 'prompt', repeat('A masked prompt. ', 120), 'answer', '{}')), r.created_at
          from (select r.*, 1 + (row_number() over ()) % 3000 as n from agent_runs r
                 where r.purpose = ${PURPOSE} and r.entity_id = ${E}) r
          join expla_leads l on l.n = r.n`;
      // The proposals share one run: the reads never look at it.
      const [run] = await tx<{ id: string }[]>`
        select id from agent_runs where purpose = ${PURPOSE} and entity_id = ${E} limit 1`;
      const runId = run?.id ?? '';
      await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy,
                                          state, created_by, created_at)
        select gen_random_uuid(), ${E}, ${runId}, 'agent:triage',
               (array['triage.pipeline.choose', 'triage.score.adjust', 'crm.opportunity.assign'])[1 + g % 3],
               jsonb_build_object('entityId', ${E}::int, 'opportunityId', l.id)
                 || (array[jsonb_build_object('pipelineKey', 'farmer_pumps'),
                           jsonb_build_object('adjustment', 5, 'score', 55),
                           jsonb_build_object('ownerId', ${by}::uuid)])[1 + g % 3],
               'shadow', 'shadowed', ${TRIAGE}, now() - random() * interval '92 days'
          from generate_series(1, 9000) g join expla_leads l on l.n = 1 + g % 3000`;
      await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy,
                                          state, edited, decided_by, decided_at, created_by, created_at)
        select gen_random_uuid(), ${E}, ${runId}, 'agent:copilot', 'crm.task.create',
               jsonb_build_object('entityId', ${E}::int, 'opportunityId', l.id, 'kind', 'call',
                                  'title', 'Call back', 'dueAt', d.at + interval '1 day'),
               case when d.g <= 9000 then 'shadow' else 'needs_approval' end,
               case when d.g <= 9000 then 'shadowed' when d.g % 20 = 0 then 'rejected' else 'approved' end,
               d.g > 9000 and d.g % 20 = 1,
               case when d.g > 9000 then ${by}::uuid end, case when d.g > 9000 then d.at end,
               ${COPILOT}, d.at
          from (select g, now() - random() * interval '92 days' as at from generate_series(1, 18000) g) d
          join expla_leads l on l.n = 1 + d.g % 3000`;
      await tx`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
        values (${SOURCE}, ${E}, 'google_leadform', ${FORM}, 'Explained form', ${pipeline.id}, ${by})`;
      // One in a hundred waits for the form; the rest were read over the last 90 days.
      await tx`insert into webhook_inbox (id, provider, provider_event_id, payload_json, payload_sha256,
                                          signature_ok, attempts, received_at, processed_at, failed_at,
                                          error_code)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, 'google_leadform', ${PURPOSE} || g,
               jsonb_build_object('form_id', case when g % 100 = 0 then ${FORM}::bigint else 799990002 end),
               encode(sha256(convert_to(${PURPOSE} || g, 'UTF8')), 'hex'), true, 1, d.at,
               case when g % 100 <> 0 then d.at end, case when g % 100 = 0 then d.at end,
               case when g % 100 = 0 then 'form_unmapped' end
          from generate_series(1, 200000) g,
               lateral (select now() - (g % 90) * interval '1 day' - interval '1 hour' as at) d`;
      // And three thousand WhatsApp messages of the month, to a number no company has.
      await tx`insert into webhook_inbox (id, provider, provider_event_id, payload_json, payload_sha256,
                                          signature_ok, attempts, received_at, processed_at, error_code)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, 'meta_whatsapp', ${PURPOSE} || 'w' || g,
               jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes', jsonb_build_array(
                 jsonb_build_object('value', jsonb_build_object('messages', jsonb_build_array(jsonb_build_object('id', g)))))))),
               encode(sha256(convert_to(${PURPOSE} || 'w' || g, 'UTF8')), 'hex'), true, 1, d.at, d.at,
               'whatsapp_number_unknown'
          from generate_series(1, 3000) g,
               lateral (select now() - (g % 30) * interval '1 day' - interval '1 hour' as at) d`;
      // And as many calls of the month to such a number.
      await tx`insert into webhook_inbox (id, provider, provider_event_id, payload_json, payload_sha256,
                                          signature_ok, attempts, received_at, processed_at, error_code)
        select overlay(gen_random_uuid()::text placing '7' from 15 for 1)::uuid, 'exotel_incoming', ${PURPOSE} || 'c' || g,
               jsonb_build_object('CallSid', g),
               encode(sha256(convert_to(${PURPOSE} || 'c' || g, 'UTF8')), 'hex'), true, 1, d.at, d.at,
               'call_number_unknown'
          from generate_series(1, 3000) g,
               lateral (select now() - (g % 30) * interval '1 day' - interval '1 hour' as at) d`;
    }),
  );
  await asMigrator(async (m) => {
    await m`analyze webhook_inbox`;
    await m`analyze accounts`;
    await m`analyze account_entities`;
    await m`analyze opportunities`;
    await m`analyze agent_runs`;
    await m`analyze agent_run_traces`;
    await m`analyze agent_actions`;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  await clean();
  const exec = await createTestPrincipal('executive');
  const inCompany = principalFor('executive', [E], { id: exec.id });
  const gm = await createTestPrincipal('general_manager', [E]);
  await fill(exec.id);
  try {
    await explained('settings and standings, every company, the Executive', exec, (c) =>
      loadAgentSettings(c),
    );
    await explained('messages by cause, every company, the Executive', exec, readWebhookHealth);
    await asPrincipal(inCompany, async ({ tx }) => {
      const started = performance.now();
      const ids = (await tx.execute(
        sql`select inbox_id from app.ingest_source_release(${SOURCE}::uuid, '{form_unmapped}'::text[])`,
      )) as unknown as { inbox_id: string }[];
      const released = performance.now();
      await tx.execute(
        sql`select * from app.ingest_source_outcomes(${SOURCE}::uuid, ${`{${ids.map((r) => r.inbox_id).join(',')}}`}::uuid[])`,
      );
      process.stdout.write(
        `\n### ${String(ids.length)} messages put back: ${(released - started).toFixed(1)} ms, counted: ${(performance.now() - released).toFixed(1)} ms\n`,
      );
    });
    // Those that wait and those set aside alike, filed under the company that lets the form go.
    await asMigrator(
      (m) => m`update webhook_inbox set entity_id = ${E}
                where provider_event_id like ${`${PURPOSE}%`} and provider = 'google_leadform'
                  and processed_at is null`,
    );
    await asPrincipal(inCompany, async ({ tx }) => {
      await tx.execute(
        sql`update ingest_sources set archived_at = now(), updated_by = ${exec.id} where id = ${SOURCE}`,
      );
      const started = performance.now();
      await tx.execute(sql`select app.ingest_source_let_go(${SOURCE}::uuid)`);
      process.stdout.write(
        `\n### the form let go: ${(performance.now() - started).toFixed(1)} ms\n`,
      );
    });
    await explained('spend, every company, the Executive', exec, (c) => loadAgentSpendSummary(c));
    await explained('spend, one company, the General Manager', gm, (c) => loadAgentSpendSummary(c));
    const day = (back: number) =>
      new Date(Date.now() + 330 * 60_000 - back * 86_400_000).toISOString().slice(0, 10);
    const period = { entityId: E, from: day(91), to: day(0) };
    for (const agent of ['agent:triage', 'agent:copilot'] as const) {
      await explained(`weeks of ${agent}, 92 days, the Executive`, inCompany, (c) =>
        loadAgentWeeks(c, { ...period, agent }),
      );
    }
    await explained('weeks of agent:copilot, 92 days, the General Manager', gm, (c) =>
      loadAgentWeeks(c, { ...period, agent: 'agent:copilot' }),
    );
    await explained('runs with their names, first page of 50, the Executive', inCompany, (c) =>
      listAgentRuns(c, { entityId: E }),
    );
  } finally {
    await clean();
    await closeDb();
  }
}

await main();
