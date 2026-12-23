// The work that follows a person into their team (`app.move_work_to_team()`, docs/05-database.md
// §4.1), measured: `pnpm --filter @shakti/domain exec tsx --env-file=../../.env
// tests/spike/team-move-explain.ts`. Fills the local database in SQL with 5,000 made-up leads of one
// person in company 2, each with its own customer, 2,000 open tasks and 500 open inbox items, among
// 20,000 leads of twenty colleagues; prints `EXPLAIN (ANALYZE, BUFFERS)` of the definer's statements
// in a transaction that is rolled back, then the time of `admin.user.role.set` itself, moving
// everything and moving nothing. Everything it made is removed at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import { newId } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  prepareDatabase,
} from '@shakti/db/testing';
import { memoryAuditSink } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { memoryOutboxSink } from '../../src/outbox/sink';

const E = 2;
const MINE = 5_000;
const OTHERS = 20_000;
const TASKS = 2_000;
const ITEMS = 500;
const MARK = 'EXPLTM customer';

async function remove(people: readonly string[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from inbox_items where assignee_id = any(${people as string[]}::uuid[])`;
      await tx`delete from tasks where assignee_id = any(${people as string[]}::uuid[])`;
      await tx`delete from opportunities where account_id in (select id from accounts where name like ${`${MARK}%`})`;
      await tx`delete from account_entities where account_id in (select id from accounts where name like ${`${MARK}%`})`;
      await tx`delete from accounts where name like ${`${MARK}%`}`;
    }),
  );
}

async function fill(me: string, others: readonly string[]): Promise<void> {
  const people = [me, ...others];
  await asMigrator(async (m) => {
    await m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table made on commit drop as
        select g as n, app.new_uuid7() as account, app.new_uuid7() as lead,
               case when g <= ${MINE} then ${me}::uuid
                    else (${others as string[]}::uuid[])[1 + g % ${others.length}] end as owner
          from generate_series(1, ${MINE + OTHERS}) g`;
      await tx`insert into accounts (id, type, name, created_by)
        select account, 'farm', ${MARK} || ' ' || n, owner from made`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        select app.new_uuid7(), account, ${E}, owner, owner from made`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                          state, updated_at, created_by)
        select x.lead, ${E}, x.account, s.pipeline_id, s.id, x.owner,
               (array['open', 'open', 'nurture', 'won', 'lost'])[1 + x.n % 5],
               now() - make_interval(days => x.n % 400), x.owner
          from made x, (select s.id, s.pipeline_id from pipeline_stages s
                          join pipelines p on p.id = s.pipeline_id
                         where p.entity_id is null order by p.key, s.position limit 1) s`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at,
                                  created_by)
        select app.new_uuid7(), ${E}, lead, account, owner, 'follow_up', now(), owner from made
         where n <= ${TASKS} or n > ${MINE}`;
      await tx`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id,
                                        state, segment, created_by)
        select app.new_uuid7(), ${E}, 'routed_work', owner, 'opportunity', lead, 'open',
               'farmer_pumps', owner from made
         where n <= ${ITEMS} or n > ${MINE}`;
    });
    for (const table of ['accounts', 'account_entities', 'opportunities', 'tasks', 'inbox_items'])
      await m`analyze ${m(table)}`;
  });
  process.stdout.write(`${String(people.length)} people, ${String(MINE)} leads of one of them\n`);
}

/** The definer's statements, one by one, on the same rows, then rolled back. */
async function plans(me: string, team: string): Promise<void> {
  const statements: [string, string][] = [
    [
      'inbox items',
      `update inbox_items i set team_id = '${team}' where i.assignee_id = '${me}' and i.state = 'open'
          and i.entity_id = ${String(E)} and i.team_id is distinct from '${team}'`,
    ],
    [
      'leads, held in the order of their id',
      `select 1 from opportunities o where o.entity_id = ${String(E)} and o.owner_id = '${me}'
          and o.anonymised_at is null and o.team_id is distinct from '${team}'
        order by o.id for no key update`,
    ],
    [
      'leads',
      `update opportunities o set team_id = '${team}' where o.entity_id = ${String(E)}
          and o.owner_id = '${me}' and o.anonymised_at is null
          and o.team_id is distinct from '${team}'`,
    ],
    [
      'tasks',
      `update tasks t set team_id = '${team}' where t.assignee_id = '${me}' and t.state = 'open'
          and t.entity_id = ${String(E)} and t.team_id is distinct from '${team}'`,
    ],
    [
      'customers',
      `update account_entities ae set team_id = '${team}' where ae.entity_id = ${String(E)}
          and ae.owner_id = '${me}' and ae.team_id is distinct from '${team}'
          and not exists (select 1 from accounts a
                           where a.id = ae.account_id and a.anonymised_at is not null)`,
    ],
  ];
  const rollback = new Error('rollback');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [label, statement] of statements) {
        const rows = await tx.unsafe(`explain (analyze, buffers, costs off) ${statement}`);
        process.stdout.write(
          `\n${label}\n${rows.map((r) => String(Object.values(r)[0])).join('\n')}\n`,
        );
      }
      throw rollback;
    }),
  ).catch((e: unknown) => {
    if (e !== rollback) throw e;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  await remove([]);
  const me = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
  const others = Array.from({ length: 20 }, () => newId());
  const exec = await createTestPrincipal('executive');
  const teams = [
    await createTestTeam(E, 'explain move one'),
    await createTestTeam(E, 'explain move two'),
  ];
  try {
    await fill(me.id, others);
    await plans(me.id, teams[0] ?? '');
    for (const [label, team] of [
      ['from no team to one', teams[0]],
      ['from one to another', teams[1]],
      ['the same team again, nothing to move', teams[1]],
    ] as const) {
      const sink = memoryAuditSink();
      const started = performance.now();
      await asPrincipal(exec, (context) =>
        runCommand(
          setUserRoles,
          { context, audit: sink, outbox: memoryOutboxSink() },
          {
            userId: me.id,
            entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: team ?? '' }],
          },
        ),
      );
      const ms = Math.round(performance.now() - started);
      const { movedLeads, movedCustomers, movedTasks, movedInboxItems } = (sink.records[0]?.after ??
        {}) as Record<string, number | undefined>;
      const moved = JSON.stringify({ movedLeads, movedCustomers, movedTasks, movedInboxItems });
      process.stdout.write(`\nadmin.user.role.set, ${label}: ${String(ms)} ms ${moved}\n`);
    }
  } finally {
    await remove([me.id, ...others]);
    await closeDb();
  }
}

await main();
