// The plans of the pipelines settings (docs/runs/phase7/vs-settings-work.md, points 1 and 2):
// `pnpm --filter @shakti/domain exec tsx tests/spike/pipeline-settings-explain.ts`. Fills the local
// database with 50,000 made-up leads in the four companies (customers named `EXPLPS customer …`)
// over the seeded pipelines' stages, a tenth of them set to follow up later and a tenth lost, and a
// pipeline of its own with a stage that holds 5,000 lost leads and one that holds none. Prints
// `EXPLAIN (ANALYZE, BUFFERS)` of the count of leads by stage as the page asks it, for an Executive
// of every company and one of one company, and of what `app.stage_has_open_leads()` asks; then the
// middle and the longest time of 20 runs of the page's reads, of that function and of a whole
// `crm.pipeline.save`. What it makes stays, so run it on a database that is made fresh afterwards,
// and once: it stops when it finds its own customers. Local database only (prepareDatabase refuses
// any other host). Not part of CI; it lives under tests/ for the helpers.
import { newId, type Principal, type SavedStageInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { savePipeline } from '../../src/commands/crm/save-pipeline';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { leadsByStageQuery, openLeadsByStage } from '../../src/queries/crm/open-leads';
import { listPipelineSettings } from '../../src/queries/crm/pipeline-settings';
import { pipelineMaker } from '../fixtures/pipelines';

const LEADS = 50_000;
const LOST = 5_000;
const RUNS = 20;
const PIPELINES = PIPELINE_SEED.map((p) => p.id);

/** A query with its parameters written in, so `explain` can run it as one statement. */
function inline(query: { sql: string; params: unknown[] }): string {
  let text = query.sql;
  for (let i = query.params.length; i >= 1; i -= 1) {
    const value = query.params[i - 1];
    const literal =
      typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
    text = text.replaceAll(`$${String(i)}`, literal);
  }
  return text;
}

const print = (label: string, rows: readonly Record<string, string>[]) =>
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);

async function time(
  label: string,
  principal: Principal,
  run: (ctx: RequestContext, n: number) => Promise<unknown>,
): Promise<void> {
  const times: number[] = [];
  for (let n = 0; n < RUNS; n += 1) {
    times.push(
      await asPrincipal(principal, async (ctx) => {
        const started = performance.now();
        await run(ctx, n);
        return performance.now() - started;
      }),
    );
  }
  times.sort((a, b) => a - b);
  const at = (n: number) => (times[n] ?? 0).toFixed(1);
  process.stdout.write(
    `--- ${label}: middle of ${String(RUNS)} runs ${at(RUNS / 2)} ms, longest ${at(RUNS - 1)} ms\n`,
  );
}

async function fill(exec: Principal, pipelineId: string, closedStage: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
               select app.uuid_v7(), 'farm', 'EXPLPS customer ' || g, ${exec.id}
                 from generate_series(1, ${LEADS + LOST}::int) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               select app.uuid_v7(), id, 1 + row_number() over (order by id) % 4, ${exec.id}, ${exec.id}
                 from accounts where name like 'EXPLPS customer %'`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                          state, updated_at, created_by)
               select app.uuid_v7(), a.entity_id, a.account_id,
                      case when a.n <= ${LEADS}::int then s.pipeline_id else ${pipelineId}::uuid end,
                      case when a.n <= ${LEADS}::int then s.id else ${closedStage}::uuid end, ${exec.id},
                      case when a.n > ${LEADS}::int or a.n % 10 = 3 then 'lost'
                           when a.n % 10 = 7 then 'nurture' else 'open' end,
                      now() - (a.n || ' minutes')::interval, ${exec.id}
                 from (select ae.*, row_number() over (order by md5(ae.account_id::text)) as n
                         from account_entities ae join accounts c on c.id = ae.account_id
                        where c.name like 'EXPLPS customer %') a
                 join (select id, pipeline_id, row_number() over (order by pipeline_id, position) as place,
                              count(*) over () as stages
                         from pipeline_stages
                        where pipeline_id = any (${PIPELINES}::uuid[]) and archived_at is null) s
                      on s.place = 1 + a.n % s.stages`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of ['accounts', 'account_entities', 'opportunities']) {
      await m`vacuum analyze ${m(table)}`;
    }
  });
}

/** One save of a pipeline as a person might make it: two stages renamed, one new, one removed. */
async function saveOnce(ctx: RequestContext, pipelineId: string, n: number): Promise<void> {
  const view = (await listPipelineSettings(ctx)).find((v) => v.pipeline.id === pipelineId);
  if (view === undefined) throw new Error('the pipeline is not shown');
  const { name, lockHours, firstContactSlaMinutes } = view.pipeline;
  const stages = view.stages.map((s) => ({
    id: s.id,
    name: s.name,
    requiredFields: s.requiredFields,
  }));
  const rows = stages.map((s, i): SavedStageInput =>
    i === 1
      ? { removed: true, id: s.id }
      : { ...s, removed: false, name: i < 4 && i > 1 ? `Stage ${String(i)}.${String(n)}` : s.name },
  );
  const added = { removed: false as const, id: null, name: `Added ${String(n)}` };
  await runCommand(
    savePipeline,
    { context: ctx, audit, outbox },
    {
      pipelineId,
      opened: { name, lockHours, firstContactSlaMinutes, stages },
      name: `Pipeline ${String(n)}`,
      lockHours,
      firstContactSlaMinutes,
      stages: rows.toSpliced(1, 0, { ...added, requiredFields: ['pin'] }),
    },
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const [earlier] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from accounts where name like 'EXPLPS customer %' limit 1`,
  );
  if (earlier !== undefined) throw new Error('make the database fresh: this ran on it before');

  const exec = await createTestPrincipal('executive');
  const execOne = await createTestPrincipal('executive', [1]);
  const closed = await pipelineMaker().make();
  await fill(exec, closed.id, closed.stages.contacted);
  const [seeded] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from pipeline_stages where pipeline_id = ${PIPELINES[0] ?? ''} order by position limit 1`,
  );

  for (const [who, principal] of [
    ['an Executive of four companies', exec],
    ['an Executive of one company', execOne],
  ] as const) {
    const plan = await asPrincipal(principal, async (ctx) => {
      const query = leadsByStageQuery(ctx, PIPELINES, ctx.entityIds, ['open', 'nurture']);
      return (await ctx.tx.execute(
        sql.raw(`explain (analyze, buffers, costs off) ${inline(query.toSQL())}`),
      )) as unknown as Record<string, string>[];
    });
    print(`leads by stage, open and followed up later, ${who}`, plan);
    await time(`leads by stage, ${who}`, principal, (ctx) =>
      openLeadsByStage(ctx, { pipelineIds: PIPELINES, states: ['open', 'nurture'] }),
    );
    await time(`the pipelines with their stages, ${who}`, principal, listPipelineSettings);
  }

  // What the function asks, with the text of its own body, as the owner it runs as.
  const [body] = await asMigrator(
    (m) => m<{ src: string }[]>`
      select prosrc as src from pg_proc where oid = 'app.stage_has_open_leads(uuid)'::regprocedure`,
  );
  const asked = /return (exists \([\s\S]*\));\s*end/.exec(body?.src ?? '')?.[1];
  if (asked === undefined) throw new Error('the body of app.stage_has_open_leads() has changed');
  for (const [what, stage] of [
    ['a stage with no lead', closed.stages.qualified],
    [`a stage with ${String(LOST)} lost leads`, closed.stages.contacted],
    ['a stage with open leads', seeded?.id ?? newId()],
  ] as const) {
    const plan = await asMigrator((m) =>
      m.unsafe<Record<string, string>[]>(
        `explain (analyze, buffers, costs off) select ${asked.replaceAll('p_stage', `'${stage}'::uuid`)}`,
      ),
    );
    print(`app.stage_has_open_leads(), ${what}`, plan);
    await time(`app.stage_has_open_leads(), ${what}`, exec, (ctx) =>
      ctx.tx.execute(sql`select app.stage_has_open_leads(${stage}::uuid)`),
    );
  }

  // Each run removes the stage the run before added, so the pipeline keeps its size.
  const saved = await pipelineMaker().make();
  await time('crm.pipeline.save, five changes and the read before it', exec, (ctx, n) =>
    saveOnce(ctx, saved.id, n),
  );
}

main()
  .then(() => closeDb())
  .catch(async (error: unknown) => {
    console.error(error);
    await closeDb();
    process.exit(1);
  });
