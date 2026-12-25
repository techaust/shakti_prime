// The plans and times of the reads of the leads and customers screens
// (docs/runs/phase7/vs-customers.md, R8 to R13):
// `pnpm --filter @shakti/domain exec tsx tests/spike/customers-area-explain.ts [--plans]`. Fills the
// local database with 50,000 made-up customers (named
// `… EXPLC customer`), one lead each, in the
// four companies, over 80 callers in two teams of ten per company, with their calls, tasks,
// history, orders, projects, papers and pairs that may be one; `fill()` holds the shares. The Farmer
// Pumps pipeline has a limit for its first call while this runs, so that part of Needs attention is
// measured too. Then prints, for an Executive, a General Manager, a team lead of one and of two companies
// and a tele-caller, the middle and the longest of 20 runs of each read, and with `--plans` the
// `EXPLAIN (ANALYZE, BUFFERS)` of the statements that find or count. What it makes stays, and it is
// filled once: a second run measures the rows of the first. Local database only (prepareDatabase
// refuses any other host). Not part of CI; it lives under tests/ for the helpers.
import {
  CUSTOMERS_COUNTED,
  newId,
  type CustomerView,
  type LeadView,
  type ListLeadRowsInput,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { customerScope, type CompanyRead } from '../../src/queries/across-companies';
import {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from '../../src/queries/crm/customer-page';
import {
  countCustomerViewsAcross,
  countWithWorkQuery,
  customerCountsQuery,
  customerViewsOf,
  listCustomersWithWorkAcross,
  withWorkQuery,
} from '../../src/queries/crm/customer-views';
import { listCustomersAcross, listTimeline } from '../../src/queries/crm/customers';
import { loadDuplicatePairAcross } from '../../src/queries/crm/duplicate-pair';
import { openPairPlacesQuery } from '../../src/queries/crm/duplicates';
import {
  countLeadViewsAcross,
  leadScope,
  leadViewCountsQuery,
  leadViewSql,
  leadViewsOf,
} from '../../src/queries/crm/lead-views';
import {
  countBoardKindsAcross,
  listBoardLeadsAcross,
} from '../../src/queries/crm/list-board-leads';
import { leadRowsQuery, listLeadRowsAcross } from '../../src/queries/crm/list-lead-rows';

const CUSTOMERS = 50_000;
const COMPANIES = [1, 2, 3, 4] as const;
const TEAM_SIZE = 10;
const HISTORY = 2_000;
const RUNS = 20;
/** The village of the customers whose number ends in 004 or 504, `md5('4')` cut: their leads are open. */
const VILLAGE = 'A87ff679a';
const PLANS = process.argv.includes('--plans');
const TARGET_MS = 300;
const PIPELINES = PIPELINE_SEED.map((p) => p.id);
const [FARMER] = PIPELINES;

interface Person {
  id: string;
  entity_id: number;
  team_id: string;
}

const NO_FILTER = { where: undefined, candidates: undefined };

const say = (text: string) => process.stdout.write(`${text}\n`);
const reader =
  (who: Principal): CompanyRead =>
  (scope, fn) =>
    withRequestContext(who, scope, fn);

async function explain(
  label: string,
  who: Principal,
  build: (ctx: RequestContext) => Promise<SQL>,
): Promise<void> {
  if (!PLANS) return;
  // A lead of several companies reads them one by one, so the plan is that of the first.
  const scope = customerScope(who, who.entityIds[0]);
  const plan = await withRequestContext(who, scope, async (ctx) => {
    const query = await build(ctx);
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${query}`,
    )) as unknown as Record<string, string>[];
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  say(`\n=== ${label} ===\n${plan}`);
}

/** The middle and the longest of 20 runs of a read, after one that is not counted. */
async function time(label: string, run: () => Promise<number>): Promise<void> {
  const times: number[] = [];
  let answer = await run();
  for (let n = 0; n < RUNS; n += 1) {
    const started = performance.now();
    answer = await run();
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const at = (n: number) => times[n] ?? 0;
  const late = at(RUNS / 2) > TARGET_MS ? ' OVER' : '';
  say(
    `| ${label} | ${String(answer)} | ${at(RUNS / 2).toFixed(1)} | ${at(RUNS - 1).toFixed(1)} |${late}`,
  );
}

async function makePeople(): Promise<Person[]> {
  const people: Person[] = [];
  for (const entityId of COMPANIES) {
    for (const half of [1, 2]) {
      const teamId = await createTestTeam(entityId, `EXPLC team ${String(half)}`);
      for (let n = 0; n < TEAM_SIZE; n += 1) {
        const { id } = await createTestPrincipal('tele_caller_lc', [entityId], { teamId });
        people.push({ id, entity_id: entityId, team_id: teamId });
      }
    }
  }
  return people;
}

/**
 * One customer in fifty is a dealer. Of the leads 40 % are open, 10 % set to follow up later and
 * half won or lost; one open lead in 80 has no owner, half the open ones have a call set, a
 * tenth of those late, and every later one has its call, a twentieth late. Seven leads in ten were
 * called, twice. One customer in five has an order, 35 % of them still open, one in 25 a project,
 * three in ten of them under way, one in ten a paper; there are 2,000 open pairs. Each lead has
 * three rows of history, and one customer 2,000.
 */
async function fill(by: string, people: readonly Person[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The rows are written as they stand, without the triggers of a customer's life.
      await tx`set local session_replication_role = replica`;
      await tx`
        create temp table explc on commit drop as
        select n, app.uuid_v7() as account_id, app.uuid_v7() as lead_id, app.uuid_v7() as contact_id,
               app.uuid_v7() as site_id, app.uuid_v7() as order_id, p.id as owner_id, p.entity_id,
               p.team_id, s.pipeline_id, s.id as stage_id,
               case when n % 10 < 4 then 'open' when n % 10 = 4 then 'nurture'
                    when n % 10 < 7 then 'won' else 'lost' end as state,
               now() - ((n * 7919 % 260000) || ' minutes')::interval as came
          from generate_series(1, ${CUSTOMERS}::int) n
          join unnest(${people.map((x) => x.id)}::uuid[], ${people.map((x) => x.entity_id)}::int[],
                      ${people.map((x) => x.team_id)}::uuid[]) with ordinality
               as p (id, entity_id, team_id, place) on p.place = 1 + (n / 10) % ${people.length}::int
          join (select id, pipeline_id, row_number() over (order by pipeline_id, position) as place,
                       count(*) over () as stages
                  from pipeline_stages
                 where pipeline_id = any (${PIPELINES}::uuid[]) and kind = 'open'
                   and archived_at is null) s on s.place = 1 + n % s.stages`;
      await tx`insert into accounts (id, type, name, created_by)
               select account_id, case when n % 50 = 1 then 'dealer' else 'farm' end,
                      initcap(left(md5(n::text), 9)) || ' EXPLC customer', ${by} from explc`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
               select app.uuid_v7(), account_id, entity_id, owner_id, team_id, ${by} from explc`;
      await tx`insert into contacts (id, name, created_by)
               select contact_id, initcap(left(md5(n::text), 9)) || ' EXPLC person', ${by} from explc`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
               select account_id, contact_id, 'owner', ${by} from explc`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
               select app.uuid_v7(), contact_id, '+9155' || lpad(n::text, 8, '0'), true, ${by}
                 from explc`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
               select site_id, account_id, 'borewell', initcap(left(md5((n % 500)::text), 9)), ${by}
                 from explc`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                 owner_id, team_id, state, score, created_at, updated_at, state_changed_at, created_by)
               select lead_id, entity_id, account_id, site_id, pipeline_id, stage_id,
                      case when n % 200 = 1 then null else owner_id end, team_id, state, n % 100,
                      came, came + (now() - came) * random(), came, ${by}
                 from explc`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                  kind, due_at, created_by)
               select app.uuid_v7(), entity_id, lead_id, account_id, owner_id, team_id,
                      case when state = 'open' then 'callback' else 'nurture' end,
                      now() + case when (n / 800) % 20 = 0 or (state = 'open' and (n / 800) % 20 = 1)
                                   then -(n % 200) else 1 + n % 700 end * interval '1 hour',
                      ${by}
                 from explc where state = 'nurture' or (state = 'open' and n % 2 = 0)`;
      await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                  disposition_id, attempt_no, started_at)
               select app.uuid_v7(), x.entity_id, x.lead_id, x.owner_id, 'outbound', 'manual', d.id, k,
                      x.came + k * interval '1 hour'
                 from explc x, generate_series(1, 2) k,
                      (select id from call_dispositions where entity_id is null and segment is null
                          and archived_at is null order by position limit 1) d
                where (x.n / 800) % 10 < 7`;
      const moved = '{"from":"New enquiry","to":"Attempted contact"}';
      await tx`insert into activities (id, entity_id, opportunity_id, account_id, type,
                                       actor_principal_id, payload_json, body, created_at)
               select app.uuid_v7(), x.entity_id, x.lead_id, x.account_id, k.type, x.owner_id,
                      k.payload::jsonb, k.body, now() - (x.n % 20) * interval '1 day'
                 from explc x, (values ('lead_created', '{}', null), ('stage_moved', ${moved}, null),
                                       ('note', '{}', 'Asked about the size of the pump'))
                                 as k (type, payload, body)`;
      await tx`insert into activities (id, entity_id, opportunity_id, account_id, type,
                                       actor_principal_id, payload_json, body, created_at)
               select app.uuid_v7(), x.entity_id, x.lead_id, x.account_id,
                      case when k % 4 = 0 then 'note' else 'stage_moved' end, x.owner_id,
                      case when k % 4 = 0 then '{}' else ${moved} end::jsonb,
                      case when k % 4 = 0 then 'Asked about the subsidy, time ' || k end,
                      now() - k * interval '10 minutes'
                 from explc x, generate_series(1, ${HISTORY}::int) k where x.n = 10`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id,
                 account_id, account_type, tier_id, place_of_supply_state, supply_kind, state, state_changed_at,
                 confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
               select x.order_id, x.entity_id, 'EXPLC/' || x.n, '2026-27',
                      case when x.n % 50 = 1 then null else app.uuid_v7() end,
                      case when x.n % 50 = 1 then null else x.lead_id end, x.account_id,
                      case when x.n % 50 = 1 then 'dealer' else 'farm' end, ${tierId('retail')}, '08',
                      'intra', y.state, x.came,
                      case when y.state = 'draft' then null else x.came end,
                      case when y.state = 'draft' then null else x.owner_id end,
                      1000, 90, 90, 0, 180, 0, 1180, x.owner_id
                 from explc x, lateral (select case when (x.n / 800) % 20 < 2 then 'draft'
                                                    when (x.n / 800) % 20 < 6 then 'confirmed'
                                                    when (x.n / 800) % 20 < 7 then 'partially_dispatched'
                                                    else 'closed' end as state) y
                where x.n % 10 in (1, 5)`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                 segment, scheme, flow, state, state_changed_at, owner_id, created_by)
               select app.uuid_v7(), entity_id, 'EXPLC/P/' || n, '2026-27', order_id, account_id,
                      'farmer_pumps', 'none', 'standard',
                      case when n % 1000 < 300 then 'active' else 'completed' end, came, ${by}, ${by}
                 from explc where n % 50 in (5, 15)`;
      await tx`insert into documents (id, entity_id, account_id, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
               select app.uuid_v7(), entity_id, account_id, 'site_photo', app.uuid_v7(), false,
                      'person', owner_id from explc where n % 10 = 0`;
      await tx`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
                 opportunity_id, other_opportunity_id, reason, confidence, created_by)
               select app.uuid_v7(), a.entity_id, k.kind,
                      case when k.kind = 'customer' then least(a.account_id, b.account_id) end,
                      case when k.kind = 'customer' then greatest(a.account_id, b.account_id) end,
                      case when k.kind = 'lead' then least(a.lead_id, b.lead_id) end,
                      case when k.kind = 'lead' then greatest(a.lead_id, b.lead_id) end,
                      'name_village', 1 + a.n % 100, ${by}
                 from explc a join explc b on b.n = a.n + 1,
                      (values ('customer'), ('lead')) k (kind)
                where a.n % 50 = 0`;
    }),
  );
  await asMigrator(async (m) => {
    await m`vacuum analyze`;
  });
}

const LEAD_CASES: [string, Partial<ListLeadRowsInput>][] = [
  ['', {}],
  [', one company', { entityId: 1 }],
  [', one stage', { stageKey: 'qualified' }],
  [', a village searched', { q: VILLAGE }],
];

async function leads(label: string, who: Principal): Promise<void> {
  const read = reader(who);
  const now = new Date();
  for (const view of leadViewsOf(who)) {
    for (const [narrowed, filters] of LEAD_CASES) {
      await time(`R8 ${view}${narrowed}, ${label}`, async () => {
        const page = await listLeadRowsAcross(who, read, { view, ...filters }, now);
        return page.items.length;
      });
    }
    await time(`R8 ${view}, the first page and the second, ${label}`, async () => {
      const { nextCursor } = await listLeadRowsAcross(who, read, { view }, now);
      if (nextCursor === null) return 0;
      return (await listLeadRowsAcross(who, read, { view, cursor: nextCursor }, now)).items.length;
    });
    await explain(`R8 ${view}, ${label}`, who, async (ctx) =>
      leadRowsQuery({ view, limit: 25 }, leadViewSql(ctx, view, await leadScope(ctx, {}), now)),
    );
  }
  const sum = (views: readonly { view: LeadView | CustomerView; count: number }[]) =>
    views.reduce((n, v) => n + v.count, 0);
  for (const [narrowed, filters] of LEAD_CASES) {
    await time(`R9 the views' counts${narrowed}, ${label}`, async () =>
      sum(await countLeadViewsAcross(who, read, filters, now)),
    );
  }
  await explain(`R9 the views' counts, ${label}`, who, async (ctx) =>
    leadViewCountsQuery(ctx, leadViewsOf(who), await leadScope(ctx, {}), now),
  );
  await time(`R9 the board of Farmer Pumps, ${label}`, async () => {
    const board = await listBoardLeadsAcross(who, read, { pipelineKey: 'farmer_pumps' }, now);
    return board.items.length;
  });
  await time(`R9 the board's kinds, ${label}`, async () =>
    (await countBoardKindsAcross(who, read, {})).reduce((n, k) => n + k.count, 0),
  );

  await time(
    `R10 with open work, ${label}`,
    async () => (await listCustomersWithWorkAcross(who, read, {}, now)).items.length,
  );
  await time(
    `R10 with open work, a village searched, ${label}`,
    async () => (await listCustomersWithWorkAcross(who, read, { q: VILLAGE }, now)).items.length,
  );
  await explain(`R10 with open work, ${label}`, who, (ctx) =>
    Promise.resolve(withWorkQuery(ctx, { limit: 25 }, NO_FILTER)),
  );
  for (const type of [undefined, 'dealer'] as const) {
    await time(
      `R10 ${type === undefined ? 'all' : 'dealers'}, ${label}`,
      async () => (await listCustomersAcross(who, read, { type }, now)).items.length,
    );
  }
  await time(`R10 the views' counts (${customerViewsOf(who).join(', ')}), ${label}`, async () =>
    sum(await countCustomerViewsAcross(who, read, {})),
  );
  await explain(`R10 count of with open work, ${label}`, who, (ctx) =>
    Promise.resolve(countWithWorkQuery(ctx, NO_FILTER)),
  );
  await explain(`R10 count of all and dealers, ${label}`, who, (ctx) =>
    Promise.resolve(customerCountsQuery(ctx, undefined, CUSTOMERS_COUNTED)),
  );
}

async function onePerson(label: string, who: Principal, accountId: string): Promise<void> {
  const inCompany = <T>(fn: (ctx: RequestContext) => Promise<T>) =>
    withRequestContext(who, customerScope(who, 1), fn);
  const input = { accountId, entityId: 1 };
  for (const [what, filter] of [
    ['the newest', {}],
    ['notes', { kind: 'notes' }],
    ['calls, none', { kind: 'calls' }],
    ['words found', { q: 'subsidy' }],
    ['words not found', { q: 'nowhere in it' }],
  ] as const) {
    await time(`R11 history of 2,000 rows, ${what}, ${label}`, () =>
      inCompany(async (ctx) => (await listTimeline(ctx, { ...input, ...filter })).items.length),
    );
  }
  await time(`R12 header, ${label}`, () =>
    inCompany(async (ctx) => (await loadCustomerHeader(ctx, input)).entityId),
  );
  await time(`R12 open now, ${label}`, () =>
    inCompany(async (ctx) => (await loadCustomerOpen(ctx, input)).work.length),
  );
  await time(`R12 quotes and orders, ${label}`, () =>
    inCompany(async (ctx) => (await loadCustomerSales(ctx, input)).orders.length),
  );
  await time(`R12 people and places, ${label}`, () =>
    inCompany(async (ctx) => (await loadCustomerPeople(ctx, input)).contacts.length),
  );
}

/** Farmer Pumps' limit for its first call, which has none until the client gives one. */
const firstCallLimit = (minutes: number | null) =>
  asMigrator(
    (m) =>
      m`update pipelines set first_contact_sla_minutes = ${minutes} where id = ${FARMER ?? ''}`,
  );

async function main(): Promise<void> {
  await prepareDatabase();
  const [filled] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from accounts where name like '% EXPLC customer' limit 1`,
  );
  const exec = await createTestPrincipal('executive');
  if (filled === undefined) await fill(exec.id, await makePeople());

  // The customer with the long history, and their caller and team in company 1.
  const [long] = await asMigrator(
    (m) => m<{ account_id: string; owner_id: string; team_id: string; entity_id: number }[]>`
      select o.account_id, o.owner_id, o.team_id, o.entity_id from opportunities o
       where o.id = (select opportunity_id from activities where body = 'Asked about the subsidy, time 4'
                      limit 1)`,
  );
  const [second] = await asMigrator(
    (m) => m<{ team_id: string }[]>`
      select ae.team_id from account_entities ae join accounts a on a.id = ae.account_id
       where ae.entity_id = 2 and a.name like '% EXPLC customer' limit 1`,
  );
  if (long === undefined || second === undefined || long.entity_id !== 1) {
    throw new Error('the made-up customers are not as expected');
  }
  const people: [string, Principal][] = [
    ['Executive, four companies', exec],
    ['General Manager, one company', await createTestPrincipal('general_manager', [1])],
    [
      'team lead, one company',
      await createTestPrincipal('sales_team_lead', [1], { teamId: long.team_id }),
    ],
    [
      'team lead, two companies',
      await createTestPrincipal('sales_team_lead', [1, 2], {
        entityTeams: [
          { entityId: 1, teamId: long.team_id },
          { entityId: 2, teamId: second.team_id },
        ],
      }),
    ],
    [
      'tele-caller',
      await createTestPrincipal('tele_caller_lc', [1], { id: long.owner_id, teamId: long.team_id }),
    ],
  ];
  await firstCallLimit(30);
  say('| Read | Answer | Middle, ms | Longest, ms |\n|---|---|---|---|');
  for (const [label, who] of people) {
    await leads(label, who);
    await onePerson(label, who, long.account_id);
    if (!customerViewsOf(who).includes('may_be_same')) continue;
    const [pair] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select d.id from duplicate_candidates d join account_entities ae on ae.account_id = d.account_id
         where d.state = 'open' and d.kind = 'customer' and ae.team_id = ${long.team_id}
         order by d.confidence limit 1`,
    );
    await time(`R13 one pair, ${label}`, async () => {
      const page = await loadDuplicatePairAcross(who, reader(who), {
        entityId: 1,
        candidateId: pair?.id ?? newId(),
      });
      return page.place?.of ?? 0;
    });
    await explain(`R13 the open pairs, ${label}`, who, (ctx) =>
      Promise.resolve(openPairPlacesQuery(ctx).getSQL()),
    );
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await firstCallLimit(null);
    await closeDb();
  });
