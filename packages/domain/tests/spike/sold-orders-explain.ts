// What whoever sold an order is told, at volume (docs/runs/phase7/fu-seller-sees.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/sold-orders-explain.ts`.
// Fills the local database with 30,000 made-up orders of company 3 (numbers under `SOX/`), each on a
// lead of one of 60 sellers in 6 teams, with its customer, two pumps delivered, a pump project of
// five steps with a visit, and a claim on every third; one customer with 60 of them; and a dealer
// with 3,000 orders of its own. Then prints the time of each read as the person who sold it, the
// third run of each, and the plans of the statements inside the definers through `auto_explain`.
// Removes what it made at the end. Local database only (prepareDatabase refuses any other host).
// Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  STAGE_SEED,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { readSoldWarranty } from '../../src/queries/inventory/sold-warranty';
import { namedOnProject } from '../../src/queries/projects/list-projects';
import { readSoldProjects } from '../../src/queries/projects/sold';

const PREFIX = 'SOX/';
const E = 3;
const ORDERS = 30_000;
const DEALER_ORDERS = 3_000;
const PLANS = process.argv.includes('--plans');

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];
type Tx = Parameters<Parameters<Migrator['begin']>[1]>[0];

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table gone on commit drop as
        select id, account_id, opportunity_id from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`create temp table gone_projects on commit drop as
        select id from projects where sales_order_id in (select id from gone)`;
      await tx`delete from schedule_slots where project_id in (select id from gone_projects)`;
      await tx`delete from project_milestones where project_id in (select id from gone_projects)`;
      await tx`delete from projects where id in (select id from gone_projects)`;
      await tx`delete from warranty_claims where sales_order_id in (select id from gone)`;
      await tx`delete from dispatch_lines where dispatch_id in
                 (select id from dispatches where sales_order_id in (select id from gone))`;
      await tx`delete from dispatches where sales_order_id in (select id from gone)`;
      await tx`delete from sales_orders where id in (select id from gone)`;
      await tx`delete from opportunities where id in (select opportunity_id from gone)`;
      await tx`delete from account_entities where account_id in (select account_id from gone)`;
      await tx`delete from accounts where id in (select account_id from gone)`;
      await tx`delete from items where sku like ${`${PREFIX}%`}`;
      await tx`delete from teams where name like ${`${PREFIX}%`}`;
      await tx`delete from principals where display_name like ${`${PREFIX}%`}`;
    }),
  );
}

async function fill(tx: Tx, maker: string): Promise<void> {
  const stage = STAGE_SEED[0];
  if (stage === undefined) throw new Error('no pipeline stage is seeded');
  await tx`set local session_replication_role = replica`;
  await tx`insert into principals (id, kind, display_name)
    select app.uuid_v7(), 'user', ${PREFIX} || g from generate_series(0, 59) g`;
  await tx`insert into teams (id, entity_id, name)
    select app.uuid_v7(), ${E}, ${PREFIX} || g from generate_series(0, 5) g`;
  await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
    select app.uuid_v7(), ${PREFIX} || g, 'Plan pump ' || g, 'pump', '8413', 'nos', true
      from generate_series(0, 199) g`;
  // The first 60 orders are one customer's, from the first seller; the last ones a dealer's own.
  await tx`create temp table plan on commit drop as
    select g, app.uuid_v7() as order_id, app.uuid_v7() as lead_id, app.uuid_v7() as project_id,
           app.uuid_v7() as dispatch_id, g > ${ORDERS} as dealer,
           case when g <= 60 then 0 else g % 60 end as seller, app.uuid_v7() as own_account
      from generate_series(1, ${ORDERS + DEALER_ORDERS}::int) g`;
  await tx`create temp table plan_rows on commit drop as
    select p.*,
           case when g <= 60 then (select own_account from plan where g = 1)
                when dealer then (select own_account from plan where g = ${ORDERS + 1})
                else own_account end as account_id,
           (select id from principals w where w.display_name = ${PREFIX} || p.seller) as owner_id,
           (select id from teams t where t.name = ${PREFIX} || (p.seller % 6)) as team_id
      from plan p`;
  await tx`insert into accounts (id, type, name, created_by)
    select distinct account_id, case when dealer then 'dealer' else 'farm' end,
           'Plan customer ' || md5(account_id::text), ${maker}::uuid from plan_rows`;
  await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
    select app.uuid_v7(), x.account_id, ${E}, x.owner_id, x.team_id, ${maker}::uuid
      from (select distinct on (account_id) account_id, owner_id, team_id from plan_rows
             order by account_id, g) x`;
  await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
    select lead_id, ${E}, account_id, ${stage.pipelineId}, ${stage.id}, owner_id, team_id, ${maker}::uuid
      from plan_rows where not dealer`;
  await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
      tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
      grand_total, confirmed_at, confirmed_by, created_by)
    select order_id, ${E}, ${PREFIX} || g, '2097-98', case when not dealer then app.uuid_v7() end,
           case when not dealer then lead_id end, account_id, case when dealer then 'dealer' else 'farm' end,
           ${tierId('dealer')}, '08', 'intra', 'dispatched', 0, 0, 0, 0, 0, 0, 0, now(), ${maker}::uuid,
           ${maker}::uuid from plan_rows`;
  await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
      consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
    select dispatch_id, ${E}, 6000000 + g, 'delivery', order_id, app.uuid_v7(), 'delivered', 1, now(),
           now() - make_interval(mins => g), app.uuid_v7(), ${maker}::uuid from plan_rows`;
  await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, created_by)
    select app.uuid_v7(), ${E}, p.dispatch_id, n.pos,
           (select id from items where sku = ${PREFIX} || ((p.g + n.pos * 17) % 200)), 1, 1, ${maker}::uuid
      from plan_rows p cross join (values (1), (2)) as n(pos)`;
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow,
      state, owner_id, created_by, created_at)
    select project_id, ${E}, ${PREFIX} || 'P/' || g, '2097-98', order_id, account_id, 'farmer_pumps', 'none',
           'standard', case when g % 5 = 0 then 'completed' else 'active' end, ${maker}::uuid, ${maker}::uuid,
           now() - make_interval(mins => g)
      from plan_rows where not dealer`;
  await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
    select app.uuid_v7(), ${E}, p.project_id, s.pos, s.key,
           case when s.pos <= p.g % 5 then 'done' else 'open' end,
           case when s.pos <= p.g % 5 then now() end, case when s.pos <= p.g % 5 then ${maker}::uuid end
      from plan_rows p
      cross join (values (1, 'survey'), (2, 'dispatch'), (3, 'install'), (4, 'commission'), (5, 'handover'))
            as s(pos, key)
     where not p.dealer`;
  await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
      state, confirmed_at, confirmed_by, proposed_by, created_by)
    select app.uuid_v7(), ${E}, m.project_id, m.id, app.uuid_v7(), now() + interval '3 days',
           now() + interval '3 days 2 hours', 'confirmed', now(), ${maker}::uuid, ${maker}::uuid, ${maker}::uuid
      from project_milestones m join plan_rows p on p.project_id = m.project_id where m.key = 'install'`;
  await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, sales_order_id, item_id,
      reported_fault, state, created_by)
    select app.uuid_v7(), ${E}, ${PREFIX} || g, p.account_id, p.order_id, l.item_id, 'Plan fault', 'raised',
           ${maker}::uuid
      from plan_rows p join dispatch_lines l on l.dispatch_id = p.dispatch_id and l.position = 1
     where p.g % 3 = 0`;
}

const TABLES = [
  'accounts',
  'account_entities',
  'opportunities',
  'sales_orders',
  'dispatches',
  'dispatch_lines',
  'projects',
  'project_milestones',
  'schedule_slots',
  'warranty_claims',
];

/** The time of the third run of a read, as the caller; the slowest of three when it is worse. */
async function time(
  label: string,
  who: Principal,
  read: (ctx: RequestContext) => Promise<unknown>,
) {
  await asPrincipal(who, async (ctx) => {
    const took: number[] = [];
    let size = 0;
    for (let run = 0; run < 3; run += 1) {
      const from = performance.now();
      size = JSON.stringify(await read(ctx)).length;
      took.push(performance.now() - from);
    }
    process.stdout.write(
      `${label}: ${took.map((ms) => ms.toFixed(1)).join(', ')} ms, ${String(size)} characters\n`,
    );
  });
}

/** The plans of the statements inside a definer, the slowest first (see `count-explain.ts`). */
async function insideDefiner(label: string, who: Principal, call: string): Promise<void> {
  const [settings] = (await asPrincipal(who, ({ tx }) =>
    tx.execute(sql`select current_setting('app.user_id') as "user", current_setting('app.entity_ids') as entities,
      current_setting('app.role') as role, current_setting('app.permissions') as permissions,
      coalesce(current_setting('app.team_id', true), '') as team`),
  )) as unknown as Record<string, string>[];
  await asMigrator(async (m) => {
    const notices: string[] = [];
    (m.options as { onnotice?: (notice: { message: string }) => void }).onnotice = (notice) => {
      notices.push(notice.message);
    };
    const reserved = await m.reserve();
    try {
      for (const setting of [
        'log_min_duration = 0',
        'log_analyze = on',
        'log_buffers = on',
        'log_nested_statements = on',
        "log_level = 'notice'",
      ]) {
        await reserved.unsafe(`set auto_explain.${setting}`);
      }
      await reserved`set client_min_messages = notice`;
      await reserved`begin`;
      await reserved`select set_config('app.user_id', ${settings?.user ?? ''}, true),
        set_config('app.entity_ids', ${settings?.entities ?? ''}, true),
        set_config('app.role', ${settings?.role ?? ''}, true),
        set_config('app.permissions', ${settings?.permissions ?? ''}, true),
        set_config('app.team_id', ${settings?.team ?? ''}, true),
        set_config('app.agent_thread_id', '', true), set_config('app.voice_session_id', '', true)`;
      notices.length = 0;
      await reserved.unsafe(call);
      await reserved`rollback`;
    } finally {
      reserved.release();
    }
    const ms = (notice: string) => Number(/duration: ([\d.]+) ms/.exec(notice)?.[1] ?? '0');
    process.stdout.write(`\n=== inside ${label}: ${String(notices.length)} statements ===\n`);
    for (const notice of notices.sort((a, b) => ms(b) - ms(a)).slice(0, PLANS ? 4 : 2)) {
      const plan = notice.slice(notice.search(/\n\S.*\(cost=/) + 1);
      process.stdout.write(
        `-- ${ms(notice).toFixed(2)} ms\n${plan
          .split('\n')
          .slice(0, PLANS ? 400 : 45)
          .join('\n')}\n`,
      );
    }
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  await remove();
  const maker = (await createTestPrincipal('executive')).id;
  await asMigrator((m) => m.begin((tx) => fill(tx, maker)));
  await asMigrator(async (m) => {
    for (const table of TABLES) await m`analyze ${m(table)}`;
  });
  const rows = await asMigrator(
    (m) => m<{ so_no: string; id: string; account: string; owner: string; team: string }[]>`
      select so.so_no, so.id::text, so.account_id::text as account, ae.owner_id::text as owner,
             ae.team_id::text as team
        from sales_orders so
        join account_entities ae on ae.account_id = so.account_id and ae.entity_id = so.entity_id
       where so.so_no in (${`${PREFIX}7`}, ${`${PREFIX}15003`}, ${`${PREFIX}${String(ORDERS + 7)}`})`,
  );
  const of = (no: number) => {
    const row = rows.find((r) => r.so_no === `${PREFIX}${String(no)}`);
    if (row === undefined) throw new Error('no order');
    return row;
  };
  const [many, one, dealer] = [of(7), of(15_003), of(ORDERS + 7)];
  const as = (role: 'tele_caller_lc' | 'sales_team_lead' | 'store_manager', of: typeof many) =>
    createTestPrincipal(role, [E]).then((p): Principal => ({
      ...p,
      ...(role === 'sales_team_lead' ? {} : { id: of.owner }),
      teamId: of.team,
    }));
  const seller = await as('tele_caller_lc', one);
  const lead = await as('sales_team_lead', one);
  const first = await as('tele_caller_lc', many);
  const store = await as('store_manager', dealer);

  const cases: [string, Principal, { orderId: string } | { accountId: string }][] = [
    ['one order, its seller', seller, { orderId: one.id }],
    ['one customer, the team lead', lead, { accountId: one.account }],
    ['a customer of 60 orders, their seller', first, { accountId: many.account }],
    ['a dealer of 3,000 own orders, its owner', store, { accountId: dealer.account }],
    ['an order that is not theirs', first, { orderId: one.id }],
  ];
  for (const [label, who, input] of cases) {
    await time(`projects, ${label}`, who, (ctx) =>
      readSoldProjects(ctx, { entityId: E, ...input }),
    );
    await time(`warranty, ${label}`, who, (ctx) =>
      readSoldWarranty(ctx, { entityId: E, ...input }),
    );
  }
  await time('named on a project, a seller on none', seller, (ctx) => namedOnProject(ctx));
  const args = `${String(E)}::smallint, '${many.account}'::uuid, null`;
  await insideDefiner(
    'app.sold_projects(), 60 orders',
    first,
    `select * from app.sold_projects(${args})`,
  );
  await insideDefiner(
    'app.sold_warranty_goods(), 60 orders',
    first,
    `select * from app.sold_warranty_goods(${args})`,
  );
  await insideDefiner(
    'app.sold_warranty_claims(), 60 orders',
    first,
    `select * from app.sold_warranty_claims(${args})`,
  );
  await insideDefiner(
    'app.sold_warranty_goods(), 3,000 orders of a dealer',
    store,
    `select * from app.sold_warranty_goods(${String(E)}::smallint, '${dealer.account}'::uuid, null)`,
  );
  await remove();
  await closeDb();
}

await main();
