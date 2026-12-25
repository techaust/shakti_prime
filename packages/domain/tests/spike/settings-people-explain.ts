// The plans of Admin › People: the people of a filter, one page of the list, the refusals by the
// sign-in lock, who is without a team, and the open leads of people who are suspended or gone
// (docs/runs/phase7/vs-settings.md, New in the domain):
// `pnpm --filter @shakti/domain exec tsx tests/spike/settings-people-explain.ts`. Fills the local database
// with 600 made-up people in the four companies (named `EXPPL person …`; one in eight invited, one
// in eight suspended; all on the staff list of their first company, which 60 of them left, half of
// those with a closed sign-in), 40,000 leads over them, and 600,000 rows of the audit trail over 90 days: a
// third of them sign-ins and 20,000 about a person, 3,000 refused tries within the hour on one account under attack, and one
// or two on 40 others, half of whom were let in again. Then prints `EXPLAIN (ANALYZE, BUFFERS)` of
// each statement as `app_reader`, under the policies, as an Executive of the four companies and of
// one, with the middle time of 20 runs of each read. What it makes stays, so run it on a database
// that is made fresh afterwards, and once: it stops when it finds its own people. Local database
// only (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the
// helpers.
import { newId, ListUsersInput, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  prepareDatabase,
  roleId,
  stageId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { executeQuery } from '../../src/command/execute';
import { leadsByPersonQuery } from '../../src/queries/crm/open-leads';
import {
  countUsers,
  listUsers,
  peopleFactsQuery,
  peoplePageQuery,
  readUser,
} from '../../src/queries/admin/list-users';
import { withoutTeamQuery } from '../../src/queries/admin/teams';
import { refusedByLockQuery } from '../../src/queries/admin/person-needs';

const PEOPLE = 600;
const LEADS = 40_000;
const AUDIT_ROWS = 600_000;
const ATTACKED = 3_000;
const RUNS = 20;

interface Query {
  toSQL(): { sql: string; params: unknown[] };
}

/** The query with its parameters written in, so `explain` can run it as one statement. */
function inline(query: { sql: string; params: unknown[] }): string {
  let text = query.sql;
  for (let i = query.params.length; i >= 1; i -= 1) {
    const value = query.params[i - 1];
    const plain = value instanceof Date ? value.toISOString() : String(value);
    const literal = typeof value === 'number' ? plain : `'${plain.replaceAll("'", "''")}'`;
    text = text.replaceAll(`$${String(i)}`, literal);
  }
  return text;
}

/** Long lists of ids say nothing in a printed plan. */
const shorten = (plan: string) => plan.replaceAll(/\{[0-9a-f-]{36}(,[0-9a-f-]{36})+\}/g, '{ids}');

const onReader = <T>(principal: Principal, fn: (ctx: RequestContext) => Promise<T>): Promise<T> =>
  executeQuery(principal, {}, fn, { name: 'peopleExplain', pool: 'reader' });

async function explain(
  label: string,
  principal: Principal,
  build: (ctx: RequestContext) => Query,
): Promise<void> {
  const plan = await onReader(principal, async (ctx) => {
    const [who] = (await ctx.tx.execute(sql`select current_user as role`)) as unknown as {
      role: string;
    }[];
    const rows = (await ctx.tx.execute(
      sql.raw(`explain (analyze, buffers, costs off) ${inline(build(ctx).toSQL())}`),
    )) as unknown as Record<string, string>[];
    return `as ${who?.role ?? '?'}\n${rows.map((r) => Object.values(r)[0]).join('\n')}`;
  });
  process.stdout.write(`\n=== ${label} ===\n${shorten(plan)}\n`);
}

async function time(
  label: string,
  principal: Principal,
  run: (ctx: RequestContext) => Promise<string>,
): Promise<void> {
  const times: number[] = [];
  let answer = '';
  for (let n = 0; n < RUNS; n += 1) {
    times.push(
      await onReader(principal, async (ctx) => {
        const started = performance.now();
        answer = await run(ctx);
        return performance.now() - started;
      }),
    );
  }
  times.sort((a, b) => a - b);
  const at = (n: number) => (times[n] ?? 0).toFixed(1);
  process.stdout.write(
    `\n--- ${label}: ${answer}; middle of ${String(RUNS)} runs ${at(RUNS / 2)} ms, longest ${at(RUNS - 1)} ms\n`,
  );
}

async function fill(exec: Principal): Promise<void> {
  const ids = Array.from({ length: PEOPLE }, () => newId());
  const role = roleId('tele_caller_cc');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const people = tx`unnest(${ids}::uuid[]) with ordinality as p (id, n)`;
      await tx`insert into principals (id, kind, display_name)
               select p.id, 'user', 'EXPPL person ' || p.n from ${people}`;
      await tx`insert into users (id, name, email, status, last_login_at)
               select p.id, 'EXPPL person ' || p.n, 'exppl-' || p.n || '@shakti.test',
                      case when p.n % 20 = 7 then 'offboarded' when p.n % 8 = 1 then 'invited'
                           when p.n % 8 = 2 then 'suspended' else 'active' end,
                      case when p.n % 8 <> 1 then now() - (p.n || ' hours')::interval end
                 from ${people}`;
      // Everybody in one company, one in five in a second one too.
      await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
               select app.uuid_v7(), p.id, 1 + p.n % 4, ${role}::uuid from ${people}
                union all
               select app.uuid_v7(), p.id, 1 + (p.n + 1) % 4, ${role}::uuid from ${people} where p.n % 5 = 0`;
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on,
                                      created_by, updated_by)
               select app.uuid_v7(), 1 + p.n % 4, p.id, 'EXPPL person ' || p.n, '2024-04-01',
                      p.n % 20 not in (7, 8), case when p.n % 20 in (7, 8) then current_date - 5 end,
                      ${exec.id}::uuid, ${exec.id}::uuid
                 from ${people}`;
      // One in ten of the places without a team, as on a day when some are still to be given one.
      await tx`insert into teams (id, entity_id, name)
               select app.uuid_v7(), e, 'EXPPL team ' || e from generate_series(1, 4) e`;
      await tx`update user_entity_roles uer set team_id = t.id
                 from teams t, ${people}
                where t.name = 'EXPPL team ' || uer.entity_id and t.entity_id = uer.entity_id
                  and p.id = uer.user_id and p.n % 10 <> 0`;
      await tx`insert into accounts (id, type, name, created_by)
               select app.uuid_v7(), 'farm', 'EXPPL customer ' || g, ${exec.id}::uuid
                 from generate_series(1, ${LEADS}::int) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               select app.uuid_v7(), a.id, 1 + p.n % 4, p.id, ${exec.id}::uuid
                 from (select id, row_number() over (order by id) as n from accounts
                        where name like 'EXPPL customer %') a
                 join ${people} on p.n = 1 + a.n % ${PEOPLE}::int`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                          state, created_by)
               select app.uuid_v7(), a.entity_id, a.account_id, ${PIPELINE_SEED[0]?.id ?? ''}::uuid,
                      ${stageId(1, 1)}::uuid, a.owner_id,
                      case when a.n % 10 = 0 then 'won' else 'open' end, ${exec.id}::uuid
                 from (select ae.*, row_number() over (order by ae.id) as n
                         from account_entities ae join accounts c on c.id = ae.account_id
                        where c.name like 'EXPPL customer %') a`;
      await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                       aggregate_type, aggregate_id, outcome, input_json, created_at)
               select app.uuid_v7(), case when g % 3 > 0 then 1 + g % 4 end, p.id, 'user',
                      case when g % 3 > 0 then 'crm.activity.log' else 'auth.sign_in' end,
                      case when g % 30 = 1 then 'user' when g % 3 > 0 then 'activity' end,
                      case when g % 30 = 1 then p.id::text when g % 3 > 0 then g::text end,
                      'ok', case when g % 3 = 0 then '{"detail": "complete"}'::jsonb end,
                      now() - g * interval '90 days' / ${AUDIT_ROWS}::int
                 from generate_series(1, ${AUDIT_ROWS}::int) g
                 join ${people} on p.n = 1 + g % ${PEOPLE}::int`;
      const refused = tx`insert into audit_logs (id, actor_principal_id, actor_kind, command, outcome,
                                                 error_code, input_json, created_at)`;
      await tx`${refused}
               select app.uuid_v7(), ${ids[2] ?? ''}::uuid, 'user', 'auth.sign_in', 'denied',
                      'ACCOUNT_LOCKED', '{"detail": "account_capped"}'::jsonb,
                      now() - g * interval '55 minutes' / ${ATTACKED}::int
                 from generate_series(1, ${ATTACKED}::int) g`;
      await tx`${refused}
               select app.uuid_v7(), p.id, 'user', 'auth.sign_in', 'denied', 'ACCOUNT_LOCKED',
                      '{"detail": "locked"}'::jsonb, now() - interval '50 minutes' + g * interval '1 minute'
                 from ${people}, generate_series(1, 2) g where p.n % 15 = 0`;
      await tx`insert into audit_logs (id, actor_principal_id, actor_kind, command, aggregate_type,
                                       aggregate_id, outcome, created_at)
               select app.uuid_v7(), ${exec.id}::uuid, 'user', 'admin.user.lock.clear', 'user', p.id::text,
                      'ok', now() - interval '20 minutes'
                 from ${people} where p.n % 30 = 0`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of [
      'users',
      'user_entity_roles',
      'employees',
      'opportunities',
      'audit_logs',
    ]) {
      await m`vacuum analyze ${m(table)}`;
    }
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const [earlier] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from users where name like 'EXPPL person %' limit 1`,
  );
  if (earlier !== undefined) throw new Error('make the database fresh: this ran on it before');
  const exec = await createTestPrincipal('executive');
  await fill(exec);

  const now = new Date();
  const page = ListUsersInput.parse({});
  for (const [who, principal] of [
    ['Executive, four companies', exec],
    ['Executive, one company', await createTestPrincipal('executive', [1], { id: exec.id })],
  ] as const) {
    const people = await onReader(principal, async (ctx) => await peopleFactsQuery(ctx, {}));
    const idsOf = (...statuses: string[]) =>
      people.filter((p) => statuses.includes(p.status)).map((p) => p.id);
    const active = idsOf('active', 'invited');
    const left = idsOf('suspended', 'offboarded');
    await explain(`everyone of the companies, ${who}`, principal, (ctx) =>
      peopleFactsQuery(ctx, {}),
    );
    await explain(
      `refused by the lock, of ${String(active.length)} people, ${who}`,
      principal,
      (ctx) => refusedByLockQuery(ctx, active, now),
    );
    await explain(`without a team, of ${String(active.length)} people, ${who}`, principal, (ctx) =>
      withoutTeamQuery(
        ctx,
        ['sales_team_lead', 'tele_caller_cc', 'tele_caller_lc', 'store_manager'],
        active,
      ),
    );
    await explain(
      `open leads of ${String(left.length)} suspended people, ${who}`,
      principal,
      (ctx) => leadsByPersonQuery(ctx, left, ctx.entityIds),
    );
    await explain(`a page of everyone, ${who}`, principal, (ctx) =>
      peoplePageQuery(ctx, page, undefined),
    );
    await explain(`a page by name, role and company, ${who}`, principal, (ctx) =>
      peoplePageQuery(
        ctx,
        ListUsersInput.parse({ q: 'person 1', entityId: 1, roleKey: 'tele_caller_cc' }),
        undefined,
      ),
    );
    await time(`the counts, ${who}`, principal, async (ctx) =>
      JSON.stringify(await countUsers(ctx, {}), (key, value: unknown) =>
        // Their names say nothing in a printed answer.
        key === 'people' || key === 'nightClosed' ? (value as unknown[]).length : value,
      ),
    );
    for (const view of ['needs_you', 'working', 'left', 'all'] as const) {
      await time(`the list, ${view}, ${who}`, principal, async (ctx) => {
        const { items } = await listUsers(ctx, { view });
        return `${String(items.length)} rows`;
      });
    }
    await time(`one person, ${who}`, principal, async (ctx) => {
      const one = await readUser(ctx, { userId: left.at(-1) ?? '' });
      return `needs ${JSON.stringify(one.needs)}`;
    });
  }
}

main()
  .then(() => closeDb())
  .catch(async (error: unknown) => {
    console.error(error);
    await closeDb();
    process.exit(1);
  });
