// The work that follows a person into their team (`app.move_work_to_team()`, docs/05-database.md
// §4.1), measured: `pnpm --filter @shakti/domain exec tsx --env-file=../../.env
// tests/spike/team-move-explain.ts`. In one transaction that is never committed, writes in SQL 5,000
// made-up leads of one person in company 2, each with its own customer, 2,000 open tasks and 500
// open inbox items about them, among 20,000 leads of twenty colleagues; then changes the person's
// team as an Executive's request does and prints how long the definer takes, moving everything and
// moving nothing, and `EXPLAIN (ANALYZE, BUFFERS)` of its statements, with the time of the trigger
// that takes each lead's work along. Local database only (prepareDatabase refuses any other host).
// Not part of CI.
import { newId } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  prepareDatabase,
} from '@shakti/db/testing';

const E = 2;
const MINE = 5_000;
const OTHERS = 20_000;
const TASKS = 2_000;
const ITEMS = 500;
const MARK = 'EXPLTM customer';

type Tx = Parameters<Parameters<Parameters<Parameters<typeof asMigrator>[0]>[0]['begin']>[0]>[0];

/** The rows, written past the triggers, which then stand for the measured statements. */
async function fill(tx: Tx, me: string, others: readonly string[]): Promise<void> {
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
  await tx`set local session_replication_role = origin`;
  for (const table of ['accounts', 'account_entities', 'opportunities', 'tasks', 'inbox_items'])
    await tx`analyze ${tx(table)}`;
}

async function main(): Promise<void> {
  await prepareDatabase();
  const me = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
  const others = Array.from({ length: 20 }, () => newId());
  const exec = await createTestPrincipal('executive');
  const [one, two] = [
    await createTestTeam(E, 'explain move one'),
    await createTestTeam(E, 'explain move two'),
  ];
  const rollback = new Error('rollback');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await fill(tx, me.id, others);
      await tx`select set_config('app.user_id', ${exec.id}, true),
                      set_config('app.role', 'executive', true),
                      set_config('app.entity_ids', ${`{${String(E)}}`}, true),
                      set_config('app.permissions', 'admin.users.write:all', true)`;
      const move = async (label: string, team: string) => {
        await tx`update user_entity_roles set team_id = ${team}
                  where user_id = ${me.id} and entity_id = ${E}`;
        const started = performance.now();
        const [moved] = await tx`
          select leads, customers, tasks, inbox_items from app.move_work_to_team(${me.id}, ${E})`;
        const ms = Math.round(performance.now() - started);
        process.stdout.write(`\n${label}: ${String(ms)} ms ${JSON.stringify(moved)}\n`);
      };
      await move('from no team to one', one);
      await move('from one to another', two);
      await move('the same team again, nothing to move', two);

      const statements: [string, string][] = [
        [
          'leads, each taking its open tasks and items along',
          `update opportunities o set team_id = '${one}' where o.entity_id = ${String(E)}
              and o.owner_id = '${me.id}' and o.anonymised_at is null
              and o.team_id is distinct from '${one}'`,
        ],
        [
          'customers',
          `update account_entities ae set team_id = '${one}' where ae.entity_id = ${String(E)}
              and ae.owner_id = '${me.id}' and ae.team_id is distinct from '${one}'
              and not exists (select 1 from accounts a
                               where a.id = ae.account_id and a.anonymised_at is not null)`,
        ],
        ['what is left on a team', `select * from app.team_work_left('${one}')`],
      ];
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
  await closeDb();
}

await main();
