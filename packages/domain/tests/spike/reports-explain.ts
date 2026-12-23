// The report library's and the home figures' plans (RP1a, docs/runs/phase6/rp1a-reports.md point
// 11): `pnpm --filter @shakti/domain exec tsx tests/spike/reports-explain.ts`. Fills the local
// database with made-up rows in company 2 at the `spike:lists` volume (50,000 leads over the last
// year, 25 callers of one team, 15,000 quotes, 5,000 orders, 3,000 projects with 8 steps each,
// 2,000 loans and 10,000 callbacks; D2's part: two in three confirmed orders delivered, in full or
// in part, by a dispatch each, and 300 dispatches ready above the e-way bill threshold, half with a
// bill; TC3's: a receipt for each order over the year and 1,000 Tally entries waiting to be
// matched; J4's: one in three projects under PM Surya Ghar, each with its application and three
// gates) and prints `EXPLAIN (ANALYZE, BUFFERS)` for every query each
// report and home figure runs, as the Executive, the General Manager and the team lead run them,
// under the policies. The report pages' own reads (docs/runs/phase7/vs-insight.md: a report and the
// earlier days beside it, leads by business line, one kind of project) are timed over 100 runs
// each too, on both pools, against NFR-01's 300 ms. Everything it made is removed at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  prepareDatabase,
  PIPELINE_SEED,
  stageId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { homeAgents, homeCash, homeSalesBySegment, homeSlas } from '../../src/queries/home/home';
import {
  readAdRoi,
  readFulfilment,
  readFunnel,
  readLeadsAndOrders,
  readLoanStatus,
  readProjectCycle,
  readQuoteToOrder,
  readReportPage,
  readSubsidyStatus,
} from '../../src/queries/reports/index';
import { timed } from './finance-volume';

const E = 2;
const NOW = new Date();
const MARK = 'EXPLR';
const LEADS = 50_000;
const HUB = `${MARK}-HUB`;

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Runs a report as `principal` with its transaction's `execute` wrapped: every statement it sends
 * is first run under `EXPLAIN (ANALYZE, BUFFERS)` in the same transaction, and the plan printed.
 */
async function explained(
  label: string,
  principal: Principal,
  read: (ctx: Ctx) => Promise<unknown>,
): Promise<void> {
  await asPrincipal(principal, async (ctx) => {
    const tx = ctx.tx;
    let n = 0;
    const execute = async (query: SQL) => {
      n += 1;
      const statement = n;
      const rows = (await tx.execute(
        sql`explain (analyze, buffers, costs off) ${query}`,
      )) as unknown as Record<string, string>[];
      const plan = rows.map((r) => Object.values(r)[0]).join('\n');
      process.stdout.write(`\n=== ${label}, statement ${String(statement)} ===\n${plan}\n`);
      return tx.execute(query);
    };
    const wrapped = new Proxy(tx, {
      get(target, key, receiver) {
        if (key === 'execute') return execute;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    await read({ ...ctx, tx: wrapped });
  });
}

async function clean(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const accounts = tx`select id from accounts where name like ${`${MARK} %`}`;
      const hubs = tx`select id from warehouses where code = ${HUB}`;
      await tx`delete from payments where account_id in (${accounts})`;
      await tx`delete from tally_vouchers where tally_company = ${MARK}`;
      await tx`delete from eway_bills where dispatch_id in (select id from dispatches where from_warehouse_id in (${hubs}))`;
      await tx`delete from dispatches where from_warehouse_id in (${hubs})`;
      await tx`delete from warehouses where code = ${HUB}`;
      await tx`delete from tasks where account_id in (${accounts})`;
      await tx`delete from customer_loans where account_id in (${accounts})`;
      await tx`delete from project_milestones where project_id in (select id from projects where account_id in (${accounts}))`;
      await tx`delete from subsidy_gates where project_id in (select id from projects where account_id in (${accounts}))`;
      await tx`delete from subsidy_applications where project_id in (select id from projects where account_id in (${accounts}))`;
      await tx`delete from projects where account_id in (${accounts})`;
      await tx`delete from sales_orders where account_id in (${accounts})`;
      await tx`delete from quotes where account_id in (${accounts})`;
      await tx`delete from opportunities where account_id in (${accounts})`;
      await tx`delete from account_entities where account_id in (${accounts})`;
      await tx`delete from accounts where name like ${`${MARK} %`}`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  await clean();
  const team = await createTestTeam(E, `${MARK} team`);
  const callers: Principal[] = [];
  for (let i = 0; i < 25; i += 1) {
    const u = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc', teamId: team }], {
      name: `${MARK} caller ${String(i)}`,
    });
    callers.push(await createTestPrincipal('tele_caller_cc', [E], { id: u.id, teamId: team }));
  }
  const leadUser = await createTestUser([
    { entityId: E, roleKey: 'sales_team_lead', teamId: team },
  ]);
  const lead = await createTestPrincipal('sales_team_lead', [E], { id: leadUser.id, teamId: team });
  const gm = await createTestPrincipal('general_manager', [E]);
  const exec = await createTestPrincipal('executive', [E]);
  const pm = await createTestPrincipal('project_manager', [E]);
  const accounts = await createTestPrincipal('accounts', [E]);
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('no pipeline');
  const ids = callers.map((c) => c.id);
  const fy = '2098-99';

  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        select gen_random_uuid(), 'farm', ${`${MARK} account `} || g, ${exec.id}
          from generate_series(1, ${LEADS}) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        select gen_random_uuid(), a.id, ${E}, ${ids[0] ?? ''}, ${team}, ${exec.id}
          from accounts a where a.name like ${`${MARK} %`}`;
      // Half the leads are the team's (25 callers); the rest are other callers' of the company.
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                                          source_id, campaign_json, state, qualified_at, created_by, created_at)
        select gen_random_uuid(), ${E}, a.id, ${pipeline.id}, ${stageId(1, 1)},
               case when r % 2 = 0 then (${ids}::uuid[])[1 + r % 25] else null end,
               case when r % 2 = 0 then ${team}::uuid else null end,
               (select id from lead_sources order by code offset (r % 5) limit 1),
               jsonb_build_object('campaignId', 'c-' || (r % 200)),
               case when r % 10 = 0 then 'won' when r % 7 = 0 then 'lost' else 'open' end,
               case when r % 3 = 0 then now() else null end,
               ${exec.id}, now() - (r % 365) * interval '1 day'
          from (select a.id, row_number() over () as r from accounts a where a.name like ${`${MARK} %`}) a`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id, scheme,
                  place_of_supply_state, supply_kind, valid_until, state, accepted_via, subtotal, cgst, sgst, igst, tax_total,
                  round_off, grand_total, created_by, created_at, sent_at)
        select gen_random_uuid(), ${E}, ${`${MARK}/`} || r, ${fy}, o.id, o.account_id, gen_random_uuid(), gen_random_uuid(),
               'none', '08', 'intra', now() + (r % 48) * interval '1 hour',
               case when r % 3 = 0 then 'accepted' when r % 3 = 1 then 'sent' else 'draft' end,
               case when r % 3 = 0 then 'whatsapp_reply' else null end,
               0, 0, 0, 0, 0, 0, 0, ${exec.id}, o.created_at + interval '1 day',
               case when r % 3 < 2 and r % 20 <> 0 then o.created_at + interval '2 days' else null end
          from (select o.id, o.account_id, o.created_at, row_number() over () as r
                  from opportunities o join accounts a on a.id = o.account_id
                 where a.name like ${`${MARK} %`} limit 15000) o`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type, tier_id,
                  place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, credit_held_at, credit_hold_reason,
                  credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        select gen_random_uuid(), ${E}, ${`${MARK}/`} || r, ${fy}, q.id, q.opportunity_id, q.account_id, 'farm', gen_random_uuid(),
               '08', 'intra', case when r % 50 = 0 then 'draft' else 'confirmed' end,
               case when r % 50 = 0 then null else q.created_at + interval '2 days' end,
               case when r % 50 = 0 then null else ${exec.id}::uuid end,
               case when r % 50 = 0 then now() - interval '3 days' else null end,
               case when r % 50 = 0 then 'credit_limit_exceeded' else null end,
               case when r % 50 = 0 then '{}'::jsonb else null end,
               1000, 0, 0, 0, 0, 0, 1000, ${exec.id}, q.created_at + interval '2 days'
          from (select q.*, row_number() over () as r from quotes q
                 where q.quote_no like ${`${MARK}/%`} and q.state = 'accepted') q`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, state,
                  created_by, created_at)
        select gen_random_uuid(), ${E}, ${`${MARK}/`} || r, ${fy}, so.id, so.account_id, 'farmer_pumps', 'none', 'standard',
               'active', ${exec.id}, so.created_at + interval '1 day'
          from (select so.*, row_number() over () as r from sales_orders so
                 where so.so_no like ${`${MARK}/%`} and so.state = 'confirmed' limit 3000) so`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, skip_reason, done_at, done_by)
        select gen_random_uuid(), ${E}, p.id, g, 'step_' || g,
               case when g <= 4 then 'done' when g = 5 then 'skipped' else 'open' end,
               case when g = 5 then 'not needed' else null end,
               case when g <= 4 then p.created_at + g * interval '3 days' else null end,
               case when g <= 4 then ${exec.id}::uuid else null end
          from projects p cross join generate_series(1, 8) g
         where p.project_no like ${`${MARK}/%`}`;
      // J4's part: one in three projects under PM Surya Ghar, each with its application at a stage
      // of the flow and its three gates: registration answered, feasibility sent and one in two
      // answered, the net meter not sent yet.
      await tx`update projects set flow = 'surya_ghar', scheme = 'pm_surya_ghar', segment = 'residential_rooftop'
                where project_no like ${`${MARK}/%`} and (split_part(project_no, '/', 2))::int % 3 = 0`;
      await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, cancel_reason,
                                                 created_by, created_at)
        select gen_random_uuid(), ${E}, p.id,
               (array['survey', 'portal_registration', 'feasibility', 'agreement', 'installation', 'net_metering',
                      'dbt_tracking', 'cancelled'])[1 + r % 8],
               p.created_at + (r % 30) * interval '1 day',
               case when r % 8 = 7 then 'order cancelled' else null end, ${exec.id}, p.created_at
          from (select p.*, row_number() over () as r from projects p
                 where p.project_no like ${`${MARK}/%`} and p.flow = 'surya_ghar') p`;
      await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                                          submitted_at, submitted_by, decided_at, decided_by)
        select gen_random_uuid(), ${E}, a.id, a.project_id, g.gate, g.ord,
               case when g.ord = 1 then 'approved' when g.ord = 2 and r % 2 = 0 then 'approved'
                    when g.ord = 2 then 'submitted' else 'pending' end,
               case when g.ord <= 2 then a.created_at + g.ord * interval '2 days' end,
               case when g.ord <= 2 then ${exec.id}::uuid end,
               case when g.ord = 1 or (g.ord = 2 and r % 2 = 0) then a.created_at + (g.ord * 2 + 1 + r % 9) * interval '1 day' end,
               case when g.ord = 1 or (g.ord = 2 and r % 2 = 0) then ${gm.id}::uuid end
          from (select a.*, row_number() over () as r from subsidy_applications a
                 join projects p on p.id = a.project_id where p.project_no like ${`${MARK}/%`}) a
         cross join unnest(array['portal_registration', 'feasibility', 'net_metering']::text[])
               with ordinality as g(gate, ord)`;
      await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name, amount, state, created_by, created_at)
        select gen_random_uuid(), ${E}, so.account_id, so.id, 'Spike Bank', 50000, 'applied', ${exec.id}, so.created_at
          from sales_orders so where so.so_no like ${`${MARK}/%`} and so.state = 'confirmed' limit 2000`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind, due_at, created_by, updated_by)
        select gen_random_uuid(), ${E}, o.id, o.account_id, o.owner_id, o.team_id, 'callback',
               now() - (r % 72) * interval '1 hour' + interval '24 hours', ${exec.id}, ${exec.id}
          from (select o.*, row_number() over () as r from opportunities o join accounts a on a.id = o.account_id
                 where a.name like ${`${MARK} %`} and o.owner_id is not null limit 10000) o`;
      // D2's part: a hub; one in three confirmed orders delivered in full and one in three in part,
      // each by one dispatch 1 to 20 days after it was confirmed; 300 of the rest with a dispatch
      // ready above the e-way bill threshold, every other one with its bill recorded.
      const hub = (
        await tx<
          { id: string }[]
        >`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
          values (gen_random_uuid(), ${HUB}, ${`${MARK} hub`}, 'godown', '08', '302001', ${exec.id}) returning id`
      )[0]?.id;
      if (hub === undefined) throw new Error('no hub');
      await tx`with x as (select so.id, row_number() over (order by so.id) as r from sales_orders so
                           where so.so_no like ${`${MARK}/%`} and so.state = 'confirmed')
               update sales_orders so
                  set state = case when x.r % 3 = 0 then 'dispatched' else 'partially_dispatched' end
                 from x where x.id = so.id and x.r % 3 <> 2`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                                       consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                                       created_by, updated_by, created_at)
        select gen_random_uuid(), ${E}, (select coalesce(max(d.dispatch_no), 0) from dispatches d where d.entity_id = ${E}) + r,
               'delivery', so.id, ${hub}, 'delivered', 1000,
               so.confirmed_at + (r % 20) * interval '1 day', so.confirmed_at + (1 + r % 20) * interval '1 day',
               gen_random_uuid(), ${exec.id}, ${exec.id}, so.confirmed_at
          from (select so.*, row_number() over () as r from sales_orders so
                 where so.so_no like ${`${MARK}/%`} and so.state in ('dispatched', 'partially_dispatched')) so`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                                       consignment_value, created_by, updated_by, created_at)
        select gen_random_uuid(), ${E}, (select coalesce(max(d.dispatch_no), 0) from dispatches d where d.entity_id = ${E}) + r,
               'delivery', so.id, ${hub}, 'ready', 60000, ${exec.id}, ${exec.id}, now() - (r % 10) * interval '1 day'
          from (select so.*, row_number() over () as r from sales_orders so
                 where so.so_no like ${`${MARK}/%`} and so.state = 'confirmed' limit 300) so`;
      // TC3's part: a receipt for every confirmed order, dated over the year; and 1,000 Tally
      // entries waiting in the review queue, a fifth of them gone from Tally.
      await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id, tally_voucher_id,
                                     reconciliation_link_id, source, amount, paid_on, created_by)
        select gen_random_uuid(), ${E}, so.account_id, so.id, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
               'tally_receipt', 500, (so.confirmed_at + interval '3 days')::date, ${exec.id}
          from sales_orders so where so.so_no like ${`${MARK}/%`} and so.confirmed_at is not null`;
      await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
                                           voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json,
                                           state, state_changed_at, received_at, updated_at, deleted_at)
        select gen_random_uuid(), ${E}, ${MARK}, gen_random_uuid(), gen_random_uuid()::text, g, 'receipt', 'Receipt',
               ${`${MARK}-`} || g, current_date - (g % 300), 500, false, false, '{}'::jsonb,
               case when g % 5 = 0 then 'tombstoned' else 'unlinked' end, now() - (g % 300) * interval '1 day',
               now() - (g % 300) * interval '1 day', now(), case when g % 5 = 0 then now() end
          from generate_series(1, 1000) g`;
      await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                                       linked_ref_type, linked_ref, recorded_by)
        select gen_random_uuid(), ${E}, d.id, lpad((100000000000 + r)::text, 12, '0'), now(), now() + interval '1 day',
               'RJ14AB1234', 'challan', ${MARK}, ${exec.id}
          from (select d.id, row_number() over (order by d.id) as r from dispatches d
                 where d.from_warehouse_id = ${hub} and d.state = 'ready') d
         where r % 2 = 0`;
    }),
  );
  await asMigrator((m) => m`analyze`);

  const year = { from: '2025-12-02', to: '2026-12-01' };
  const month = {};
  for (const [who, name] of [
    [exec, 'Executive'],
    [lead, 'team lead'],
  ] as const) {
    for (const groupBy of ['source', 'campaign', 'caller'] as const) {
      await explained(`funnel by ${groupBy}, a year, the ${name}`, who, (c) =>
        readFunnel(c, { entityId: E, ...year, groupBy }, NOW),
      );
    }
    await explained(`funnel by source, this month, the ${name}`, who, (c) =>
      readFunnel(c, { entityId: E, ...month }, NOW),
    );
    await explained(`ad ROI, a year, the ${name}`, who, (c) =>
      readAdRoi(c, { entityId: E, ...year }, NOW),
    );
    await explained(`quote to order by caller, a year, the ${name}`, who, (c) =>
      readQuoteToOrder(c, { entityId: E, ...year, groupBy: 'caller' }, NOW),
    );
    await explained(`quote to order by segment, this month, the ${name}`, who, (c) =>
      readQuoteToOrder(c, { entityId: E, ...month }, NOW),
    );
  }
  for (const [who, name] of [
    [exec, 'Executive'],
    [gm, 'General Manager'],
  ] as const) {
    await explained(`fulfilment, a year, the ${name}`, who, (c) =>
      readFulfilment(c, { entityId: E, ...year }, NOW),
    );
  }
  await explained('project cycle, a year, the Project Manager', pm, (c) =>
    readProjectCycle(c, { entityId: E, ...year }, NOW),
  );
  await explained('loan status, a year, the General Manager', gm, (c) =>
    readLoanStatus(c, { entityId: E, ...year }, NOW),
  );
  for (const [who, name] of [
    [gm, 'General Manager'],
    [pm, 'Project Manager'],
  ] as const) {
    await explained(`subsidy status, a year, the ${name}`, who, (c) =>
      readSubsidyStatus(c, { entityId: E, ...year }, NOW),
    );
  }

  // The report pages. The rows run over the last year, so a year's page has nothing in the year
  // before it; the comparison of a full year is read by asking for the year ahead, whose earlier
  // days are the year that holds every row. A year's page with a full year beside it takes at most
  // the two together.
  const day = (n: number) =>
    new Date(NOW.getTime() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const lastYear = { from: day(-364), to: day(0) };
  const yearAhead = { from: day(1), to: day(365) };
  const page = async (label: string, who: Principal, read: (ctx: Ctx) => Promise<unknown>) => {
    await explained(label, who, read);
    for (const reader of [false, true]) await timed(label, who, reader, read);
  };
  for (const [who, name] of [
    [exec, 'Executive'],
    [lead, 'team lead'],
    [accounts, 'Accounts'],
  ] as const) {
    await page(`page: leads and orders by source, this month, the ${name}`, who, (c) =>
      readLeadsAndOrders(c, { entityId: E, filters: {} }, NOW),
    );
    await page(`page: leads and orders by source, last 3 months, the ${name}`, who, (c) =>
      readLeadsAndOrders(c, { entityId: E, period: 'last_3_months', filters: {} }, NOW),
    );
    for (const groupBy of ['source', 'campaign', 'caller', 'segment'] as const) {
      await page(`page: leads and orders by ${groupBy}, a year, the ${name}`, who, (c) =>
        readLeadsAndOrders(
          c,
          { entityId: E, period: 'dates', filters: { ...lastYear, groupBy } },
          NOW,
        ),
      );
    }
    await page(
      `page: leads and orders, only the comparison of a full year, the ${name}`,
      who,
      (c) => readLeadsAndOrders(c, { entityId: E, period: 'dates', filters: yearAhead }, NOW),
    );
    await page(`page: quote to order by caller, a year, the ${name}`, who, (c) =>
      readReportPage(
        c,
        {
          report: 'quote_to_order',
          entityId: E,
          period: 'dates',
          filters: { ...lastYear, groupBy: 'caller' },
        },
        NOW,
      ),
    );
    await page(`page: quote to order, only the comparison of a full year, the ${name}`, who, (c) =>
      readReportPage(
        c,
        { report: 'quote_to_order', entityId: E, period: 'dates', filters: yearAhead },
        NOW,
      ),
    );
    if (who === lead) continue;
    for (const report of ['fulfilment', 'project_cycle'] as const) {
      await page(`page: ${report}, a year, the ${name}`, who, (c) =>
        readReportPage(c, { report, entityId: E, period: 'dates', filters: lastYear }, NOW),
      );
      await page(`page: ${report}, only the comparison of a full year, the ${name}`, who, (c) =>
        readReportPage(c, { report, entityId: E, period: 'dates', filters: yearAhead }, NOW),
      );
    }
    await page(`page: project cycle of farmer pumps, a year, the ${name}`, who, (c) =>
      readReportPage(
        c,
        {
          report: 'project_cycle',
          entityId: E,
          period: 'dates',
          filters: { ...lastYear, kind: 'farmer_pumps' },
        },
        NOW,
      ),
    );
  }

  // The same year a second time, a year earlier, for the two reports whose parts together come near
  // the limit: 50,000 leads and 15,000 quotes on each side of the comparison, 100,000 leads held.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table earlier on commit drop as
        select o.id as old_id, gen_random_uuid() as new_id from opportunities o
          join accounts a on a.id = o.account_id where a.name like ${`${MARK} %`}`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                                          source_id, campaign_json, state, qualified_at, created_by, created_at)
        select e.new_id, o.entity_id, o.account_id, o.pipeline_id, o.stage_id, o.owner_id, o.team_id, o.source_id,
               o.campaign_json, o.state, o.qualified_at, o.created_by, o.created_at - interval '365 days'
          from earlier e join opportunities o on o.id = e.old_id`;
      await tx`create temp table earlier_quotes on commit drop as
        select q.id as old_id, gen_random_uuid() as new_id from quotes q where q.quote_no like ${`${MARK}/%`}`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id, scheme,
                  place_of_supply_state, supply_kind, valid_until, state, accepted_via, subtotal, cgst, sgst, igst, tax_total,
                  round_off, grand_total, created_by, created_at, sent_at)
        select eq.new_id, q.entity_id, q.quote_no || '-E', '2097-98', e.new_id, q.account_id, q.tier_id, q.price_list_id,
               q.scheme, q.place_of_supply_state, q.supply_kind, q.valid_until, q.state, q.accepted_via, q.subtotal, q.cgst,
               q.sgst, q.igst, q.tax_total, q.round_off, q.grand_total, q.created_by, q.created_at - interval '365 days',
               q.sent_at - interval '365 days'
          from earlier_quotes eq join quotes q on q.id = eq.old_id join earlier e on e.old_id = q.opportunity_id`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type, tier_id,
                  place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total,
                  round_off, grand_total, created_by, created_at)
        select gen_random_uuid(), so.entity_id, so.so_no || '-E', '2097-98', eq.new_id, e.new_id, so.account_id,
               so.account_type, so.tier_id, so.place_of_supply_state, so.supply_kind, so.state,
               so.confirmed_at - interval '365 days', so.confirmed_by, so.subtotal, so.cgst, so.sgst, so.igst, so.tax_total,
               so.round_off, so.grand_total, so.created_by, so.created_at - interval '365 days'
          from sales_orders so join earlier_quotes eq on eq.old_id = so.quote_id
          join earlier e on e.old_id = so.opportunity_id where so.confirmed_at is not null`;
    }),
  );
  await asMigrator((m) => m`analyze`);
  for (const [who, name] of [
    [exec, 'Executive'],
    [lead, 'team lead'],
    [accounts, 'Accounts'],
  ] as const) {
    await page(`page: leads and orders by source, two full years, the ${name}`, who, (c) =>
      readLeadsAndOrders(c, { entityId: E, period: 'dates', filters: lastYear }, NOW),
    );
    await page(`page: leads and orders by source, two times 3 months, the ${name}`, who, (c) =>
      readLeadsAndOrders(c, { entityId: E, period: 'last_3_months', filters: {} }, NOW),
    );
    await page(`page: quote to order by caller, two full years, the ${name}`, who, (c) =>
      readReportPage(
        c,
        {
          report: 'quote_to_order',
          entityId: E,
          period: 'dates',
          filters: { ...lastYear, groupBy: 'caller' },
        },
        NOW,
      ),
    );
  }

  await explained('sales by segment this month, the Executive', exec, (c) =>
    homeSalesBySegment(c, NOW),
  );
  await explained('service figures, the General Manager', gm, (c) => homeSlas(c, NOW));
  await explained('cash, the Executive', exec, (c) => homeCash(c, NOW));
  await explained('agents, the Executive', exec, (c) => homeAgents(c, NOW));

  await clean();
  await closeDb();
}

main().catch(async (e: unknown) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  await clean().catch(() => undefined);
  await closeDb();
  process.exitCode = 1;
});
