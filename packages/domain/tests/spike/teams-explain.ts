// The reads of Admin › Teams and of the choice of a team, measured: from `packages/domain`,
// `pnpm exec tsx --env-file=../../.env tests/spike/teams-explain.ts`. In one transaction that is
// never committed, as an Executive under the policies, adds 40 made-up teams, 600 people of company
// 2 (one in six with no team) and 1,500 leads of the Executive's own, left on one team, runs each
// query, and prints `EXPLAIN (ANALYZE, BUFFERS)` of the statements it sent. The planner knows nothing of rows
// that were never committed, so the plans are those of tables it believes small. Local database
// only (the testing helpers refuse any other host). Not part of CI.
import { newId } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { asPrincipal, closeDb, createTestPrincipal, testPhone } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { memoryAuditSink } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { memoryOutboxSink } from '../../src/outbox/sink';
import {
  countOpenLeads,
  listTeamOptions,
  listTeamPeople,
  teamsScreen,
} from '../../src/queries/admin/teams';
import { unreviewedSizings } from '../../src/queries/crm/latest-sizing';

const E = 2;
const MARK = 'EXPLTP';
/** The leads added, all the Executive's own. */
const LEADS = 1_500;

interface Statement {
  sql: string;
  params: unknown[];
}

/** The statement with its parameters written in, so `explain` can run it. */
function inline(statement: Statement): string {
  let text = statement.sql;
  for (let i = statement.params.length; i >= 1; i -= 1) {
    const value = statement.params[i - 1];
    const literal =
      typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
    text = text.replaceAll(`$${String(i)}`, literal);
  }
  return text;
}

/** Runs the read and answers the statements it sent. */
async function sentBy(
  ctx: RequestContext,
  read: (ctx: RequestContext) => Promise<unknown>,
): Promise<string[]> {
  const session = (ctx.tx as unknown as { session: Record<string, unknown> }).session;
  const prepare = session.prepareQuery as (query: Statement, ...rest: unknown[]) => unknown;
  const sent: string[] = [];
  session.prepareQuery = (query: Statement, ...rest: unknown[]) => {
    sent.push(inline(query));
    return prepare.call(session, query, ...rest);
  };
  try {
    await read(ctx);
  } finally {
    session.prepareQuery = prepare;
  }
  return sent;
}

async function explain(ctx: RequestContext, label: string, statements: string[]): Promise<void> {
  process.stdout.write(`\n=== ${label}: ${String(statements.length)} statement(s) ===\n`);
  for (const text of statements) {
    const rows = (await ctx.tx.execute(
      sql.raw(`explain (analyze, buffers, costs off) ${text}`),
    )) as unknown as Record<string, string>[];
    process.stdout.write(`${rows.map((r) => Object.values(r)[0]).join('\n')}\n--\n`);
  }
}

/** The made-up rows, written as the Executive under the policies. */
async function fill(ctx: RequestContext, team: string): Promise<void> {
  await ctx.tx.execute(sql`insert into teams (id, entity_id, name)
    select case when g = 2 then ${team}::uuid else app.new_uuid7() end, ${E}::smallint,
           ${MARK} || ' team ' || g from generate_series(1, 40) g`);
  const people = await ctx.tx.execute(sql`insert into principals (id, kind, display_name)
    select app.new_uuid7(), 'user',
           ${MARK} || ' person ' || g from generate_series(1, 600) g
    returning id, substring(display_name from '[0-9]+$')::int as n`);
  const made = sql`json_to_recordset(${JSON.stringify(people)}::json) as x(id uuid, n int)`;
  await ctx.tx.execute(sql`insert into users (id, name, email, status)
    select id, ${MARK} || ' person ' || n, 'expltp-' || n || '@shakti.test', 'active' from ${made}`);
  await ctx.tx.execute(sql`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
    select app.new_uuid7(), x.id, ${E}::smallint, r.id, t.id
      from ${made}
      join roles r on r.key = (array['sales_team_lead', 'tele_caller_cc', 'tele_caller_lc',
                                     'accounts'])[1 + x.n % 4]
      left join teams t on x.n % 6 <> 0 and t.name = ${MARK} || ' team ' || (1 + x.n % 40)`);
  for (let i = 0; i < LEADS; i += 1)
    await runCommand(
      createLead,
      { context: ctx, audit: memoryAuditSink(), outbox: memoryOutboxSink() },
      {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: `${MARK} customer`, phone: testPhone() },
        account: { type: 'farm' },
        site: { type: 'borewell', village: `${MARK} village`, pin: '303338' },
      },
    );
  // Left on a team their owner is not in, so the page and the team's people count them.
  await ctx.tx.execute(sql`update opportunities set team_id = ${team}::uuid
    where owner_id = ${ctx.principal.id}::uuid`);
}

async function main(): Promise<void> {
  const team = newId();
  const exec = await createTestPrincipal('executive');
  const undo = new Error('never committed');
  await asPrincipal(exec, async (ctx) => {
    await fill(ctx, team);
    const leads = (await ctx.tx.execute(
      sql`select id from opportunities where owner_id = ${exec.id}::uuid limit 10`,
    )) as unknown as { id: string }[];
    const reads: [string, (c: RequestContext) => Promise<unknown>][] = [
      ['Admin › Teams', (c) => teamsScreen(c)],
      ['the choice of teams', (c) => listTeamOptions(c)],
      ['the people of a team', (c) => listTeamPeople(c, { teamId: team })],
      ['the open leads of a person', (c) => countOpenLeads(c, { userId: exec.id })],
      [
        'the unreviewed sizings of ten leads',
        (c) =>
          unreviewedSizings(
            c.tx,
            E,
            leads.map((l) => l.id),
          ),
      ],
    ];
    for (const [label, read] of reads) await explain(ctx, label, await sentBy(ctx, read));
    throw undo;
  }).catch((e: unknown) => {
    if (e !== undo) throw e;
  });
  await closeDb();
}

await main();
