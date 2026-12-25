// The ⌘K search's plans and times at volume (docs/04-architecture-appendix/lists.md, "Records at
// volume"): `pnpm --filter @shakti/domain exec tsx tests/spike/records-explain.ts`.
// Fills the local database with 70,000 made-up customers over the four companies, held by ten
// callers each (one in fifty a dealer with no lead, one in twenty dealing with two companies),
// some 64,000 leads of them, 35,000 orders with a project each, 60,000 dispatches with a delivery
// challan, 60,000 purchase orders, 2,000 vendors and 400 of the staff, one phone in twenty beginning
// with the same five digits, written as the table owner; prints
// `EXPLAIN (ANALYZE, BUFFERS)` of each new kind's query and of the whole statement, under the
// policies; then times the whole search (`searchRecords` through `executeQuery`) for each caller,
// and the reads of the box as it is (`searchLeads` and the searches beside it). Removes what it
// made at the end (`--keep` leaves it). Local database only (prepareDatabase refuses any other
// host). Not part of CI.
import { hasGrant, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  prepareDatabase,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { executeQuery } from '../../src/command/execute';
import type { Logger } from '../../src/ports/logger';
import { searchPeople } from '../../src/queries/admin/search-people';
import { customerSearchQuery } from '../../src/queries/crm/search-customers';
import { searchLeads } from '../../src/queries/crm/search-leads';
import { staffSearchQuery } from '../../src/queries/hr/search-staff';
import { dispatchSearchQuery } from '../../src/queries/inventory/search-dispatches';
import { searchSerials } from '../../src/queries/inventory/serial-search';
import {
  purchaseOrderSearchQuery,
  vendorSearchQuery,
} from '../../src/queries/procurement/search-procurement';
import { projectSearchQuery } from '../../src/queries/projects/search-projects';
import { searchSalesOrders } from '../../src/queries/sales/list-orders';
import { searchQuotes } from '../../src/queries/sales/list-quotes';
import {
  recordSearchQuery,
  searchRecords,
  searchRecordsAcross,
} from '../../src/queries/search/records';

const CUSTOMERS = 70_000;
const PROJECTS = 35_000;
const DISPATCHES = 60_000;
const PURCHASE_ORDERS = 60_000;
const VENDORS = 2_000;
const HITS = 8;
const RUNS = 40;
const WARMUP = 4;
const KEEP = process.argv.includes('--keep');

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Every row is written by `maker`; the callers are given leads and customers in turn. */
async function seed(
  maker: string,
  callers: readonly string[],
  team: string,
  second: string,
  engineer: string,
) {
  const pipeline = PIPELINE_SEED[0]?.id ?? '';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The guards of single rows are for the commands; the rows here are made whole.
      await tx`set local session_replication_role = replica`;
      // Syllables put together, as the lists spike makes them, so no row names a real person.
      await tx`
        create temp table made on commit drop as
        select g, app.uuid_v7() as account, app.uuid_v7() as contact, app.uuid_v7() as site,
               1 + g % 4 as company,
               -- Ten callers a company, the companies in turn.
               (${callers}::uuid[])[1 + g % 4 + 4 * ((g / 4) % 10)] as caller,
               (array['Ra','Ke','Mi','Ta','Jo','Pa','Sa','Di','He','Vo','Lu','Ba','Ni'])[1 + g % 13]
                 || (array['vok','luv','vra','nor','ruk','vid','nko','lum','rav','desh','mil'])[1 + (g / 13) % 11]
                 || ' ' || (array['Kantarvi','Velorin','Dharvik','Sumelok','Tordan','Pakhrin','Lovantu'])[1 + (g / 143) % 7]
                 || (array['','wal','dar','ot'])[1 + (g / 1001) % 4] as name,
               (array['Kher','Bal','Soti','Mand','Rupal','Tikh','Vera','Gond','Pith','Lun'])[1 + (g * 7) % 10]
                 || (array['ovan','vanti','kul','ravi','ko','alam','jun','wara','sar','pura'])[1 + (g / 10 * 3) % 10]
                 || (array['',' Kalan',' Khurd',' Bujurg',' Tanda'])[1 + (g / 100) % 5] as village,
               case when g % 20 = 0 then '+9198765' || lpad((g / 20)::text, 5, '0')
                    else '+917' || lpad((100000000 + (g::bigint * 7919) % 900000000)::text, 9, '0')
               end as phone
          from generate_series(1, ${CUSTOMERS}::int) g`;
      await tx`
        insert into accounts (id, type, name, created_by, updated_at)
        select account, case when g % 50 = 0 then 'dealer' else 'farm' end, name, ${maker},
               now() - make_interval(mins => g) from made`;
      await tx`insert into contacts (id, name, created_by) select contact, name, ${maker} from made`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        select account, contact, 'owner', ${maker} from made`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        select app.uuid_v7(), contact, phone, true, ${maker} from made`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        select site, account, 'borewell', village, ${maker} from made`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        select app.uuid_v7(), account, company, caller,
               case company when 1 then ${team}::uuid when 2 then ${second}::uuid end, ${maker}::uuid from made
        union all
        select app.uuid_v7(), account, 1 + company % 4, null, null, ${maker}::uuid from made where g % 20 = 0`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                                          owner_id, team_id, created_by, updated_at)
        select app.uuid_v7(), company, account, site, ${pipeline}, ${stageId(1, 1)},
               caller, case company when 1 then ${team}::uuid when 2 then ${second}::uuid end, ${maker},
               now() - make_interval(mins => g)
          from made where g % 14 <> 0 and g % 50 <> 0`;
      await tx`
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                  tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), company, 'RSX/SO/2098-99/' || lpad(g::text, 6, '0'), '2098-99', account,
               'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
               ${maker}, ${maker}
          from made where g <= ${PROJECTS}`;
      await tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                              flow, state, owner_id, created_by, updated_at)
        select app.uuid_v7(), so.entity_id, replace(so.so_no, '/SO/', '/PRJ/'), '2098-99', so.id,
               so.account_id, 'farmer_pumps', 'none', 'standard', 'active',
               case when so.entity_id = 1 and right(so.so_no, 2) = '00' then ${engineer}::uuid end,
               ${maker}, so.created_at
          from sales_orders so where so.so_no like 'RSX/%'`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (app.uuid_v7(), 'RSX-H1', 'Plan hub RSX', 'godown', '08', '302001', ${maker})`;
      await tx`
        insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                state, consignment_value, created_at, created_by)
        select app.uuid_v7(), so.entity_id, 5000000 + row_number() over (), 'delivery', so.id, w.id,
               'ready', 1000, now() - make_interval(mins => n.n * 40000), ${maker}
          from sales_orders so, generate_series(1, 2) n(n), warehouses w
         where so.so_no like 'RSX/%' and w.code = 'RSX-H1' limit ${DISPATCHES}`;
      await tx`
        insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
        select app.uuid_v7(), entity_id, id, 'RSX/DC/2098-99/' || dispatch_no, '2098-99', dispatch_no,
               ${maker}
          from dispatches where dispatch_no > 5000000`;
      await tx`
        insert into vendors (id, name, address_json, created_by)
        select app.uuid_v7(),
               (array['Ravok','Keluv','Mivra','Tanvor','Joruk','Pavid','Sanko'])[1 + g % 7]
                 || (array[' Pumps ',' Solar ',' Cables ',' Pipes '])[1 + g % 4] || g || ' RSX',
               jsonb_build_object('city', 'Kherovan'), ${maker}
          from generate_series(1, ${VENDORS}::int) g`;
      await tx`
        insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                                     drafted_by, place_of_supply_state_code, created_at, created_by)
        select app.uuid_v7(), 1 + g % 4, 'RSX/PO/2098-99/' || lpad(g::text, 6, '0'), v.id, w.id, 'draft',
               ${maker}, '08', now() - make_interval(mins => g), ${maker}
          from generate_series(1, ${PURCHASE_ORDERS}::int) g,
               (select id from vendors where name like '% RSX' limit 1) v, warehouses w
         where w.code = 'RSX-H1'`;
    }),
  );
  await asMigrator(async (m) => {
    await m`insert into employees (id, entity_id, name, office, joined_on, created_by)
      select app.uuid_v7(), 1 + g % 4, 'Ravok Tordan ' || g, 'Plan office', '2026-04-01', ${maker}
        from generate_series(1, 400) g`;
    await m`analyze employees`;
    await m`analyze accounts, contacts, account_contacts, contact_phones, customer_sites,
                    account_entities, opportunities, sales_orders, projects, dispatches,
                    delivery_challans, vendors, purchase_orders`;
  });
}

async function remove(maker: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of [
        'employees',
        'delivery_challans',
        'dispatches',
        'projects',
        'sales_orders',
        'purchase_orders',
        'vendors',
        'warehouses',
        'opportunities',
        'account_entities',
        'customer_sites',
        'contact_phones',
        'account_contacts',
        'contacts',
        'accounts',
      ]) {
        await tx`delete from ${tx(table)} where created_by = ${maker}`;
      }
    }),
  );
}

async function explain(label: string, who: Principal, query: (ctx: Ctx) => SQL | undefined) {
  await asPrincipal(who, async (ctx) => {
    const statement = query(ctx);
    if (statement === undefined) return;
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${statement}`,
    )) as unknown as Record<string, string>[];
    log(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}`);
  });
}

/** The box's read before it found customers, projects, dispatches, purchase orders and vendors. */
async function searchBefore(ctx: RequestContext, q: string) {
  const grants = ctx.principal.permissions;
  const input = { q, limit: HITS };
  const leads = hasGrant(grants, 'crm.lead.read', 'own');
  return [
    leads ? await searchLeads(ctx, input) : [],
    leads ? await searchQuotes(ctx, input) : [],
    leads || hasGrant(grants, 'crm.account.read', 'own') ? await searchSalesOrders(ctx, input) : [],
    hasGrant(grants, 'inventory.stock.read', 'entity') ? await searchSerials(ctx, input) : [],
    hasGrant(grants, 'admin.users.write', 'all') ? await searchPeople(ctx, input) : [],
  ];
}

const SILENT: Logger = { log: () => undefined };

async function time(
  label: string,
  who: Principal,
  texts: readonly string[],
  read: (ctx: RequestContext, q: string) => Promise<unknown>,
) {
  const times: number[] = [];
  const logger: Logger = {
    log(_level, event, fields) {
      if (event === 'query.completed' && typeof fields?.durationMs === 'number') {
        times.push(fields.durationMs);
      }
    },
  };
  for (let i = 0; i < WARMUP + RUNS; i++) {
    const q = texts[i % texts.length] ?? '';
    await executeQuery(who, {}, (ctx) => read(ctx, q), { name: 'searchRecords', logger });
  }
  report(label, times);
}

/** The box's whole search under All companies, however many reads it takes. */
async function timeAcross(label: string, who: Principal, texts: readonly string[]) {
  const times: number[] = [];
  for (let i = 0; i < WARMUP + RUNS; i++) {
    const from = performance.now();
    await searchRecordsAcross(
      who,
      (scope, read) => executeQuery(who, scope, read, { name: 'searchRecords', logger: SILENT }),
      { q: texts[i % texts.length] ?? '', limit: HITS },
    );
    times.push(performance.now() - from);
  }
  report(label, times);
}

function report(label: string, times: readonly number[]) {
  const timed = times.slice(WARMUP).sort((a, b) => a - b);
  const at = (p: number) => (timed[Math.ceil(p * timed.length) - 1] ?? 0).toFixed(1);
  log(`${label.padEnd(44)} p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const team = await createTestTeam(1, 'records plan team');
  const second = await createTestTeam(2, 'records plan second team');
  const maker = await createTestPrincipal('executive');
  const executive = maker;
  const callers: Principal[] = [];
  for (let i = 0; i < 40; i++) {
    const entityId = 1 + (i % 4);
    callers.push(await createTestPrincipal('tele_caller_cc', [entityId]));
  }
  const lead = await createTestPrincipal('sales_team_lead', [1], { teamId: team });
  // Leads a team in two companies and has All companies chosen: one read per company, at once.
  const twoTeams = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: team },
      { entityId: 2, teamId: second },
    ],
  });
  const stock = await createTestPrincipal('inventory_manager', [1]);
  const engineer = await createTestPrincipal('field_engineer', [1]);
  const caller = callers[0];
  if (caller === undefined) throw new Error('no caller');
  const from = performance.now();
  await seed(
    maker.id,
    callers.map((c) => c.id),
    team,
    second,
    engineer.id,
  );
  log(`seeded in ${((performance.now() - from) / 1000).toFixed(1)} s`);
  try {
    const one = (q: string) => ({ q, limit: HITS });
    for (const [label, who] of [
      ['Executive', executive],
      ['Tele-caller', caller],
    ] as const) {
      for (const q of [
        'Kevok Kantarvi',
        'Kantarvi',
        'Gondovan',
        '7919',
        '98765',
        '098765 001',
        'Kvok Kantrvi',
        'Ra',
      ]) {
        await explain(`customers, ${label}, "${q}"`, who, (ctx) =>
          customerSearchQuery(ctx, one(q)),
        );
      }
    }
    for (const q of ['PRJ/2098-99/000100', 'RSX PRJ 2098-99 0001', 'Kevok Kantarvi', 'Kantarvi']) {
      await explain(`projects, Executive, "${q}"`, executive, (ctx) =>
        projectSearchQuery(ctx, one(q)),
      );
      await explain(`projects, Field Engineer, "${q}"`, engineer, (ctx) =>
        projectSearchQuery(ctx, one(q)),
      );
    }
    for (const q of ['5000100', 'DC/2098-99/50001', '01']) {
      await explain(`dispatches, Executive, "${q}"`, executive, (ctx) =>
        dispatchSearchQuery(ctx, one(q)),
      );
    }
    for (const q of ['PO/2098-99/000100', '01']) {
      await explain(`purchase orders, Executive, "${q}"`, executive, (ctx) =>
        purchaseOrderSearchQuery(ctx, one(q)),
      );
    }
    await explain('staff, Executive, "Ravok Tordn"', executive, (ctx) =>
      staffSearchQuery(ctx, one('Ravok Tordn')),
    );
    await explain('vendors, Executive, "Ravok Pumps"', executive, (ctx) =>
      vendorSearchQuery(ctx, one('Ravok Pumps')),
    );
    await explain('the whole statement, Executive, "Kevok Kantarvi"', executive, (ctx) =>
      recordSearchQuery(ctx, one('Kevok Kantarvi')),
    );
    const texts = ['Kevok Kantarvi', 'Velorin', 'Gondovan', '7919', 'Mivra Tordan', 'Khervanti'];
    log('');
    for (const [label, who] of [
      ['Executive', executive],
      ['Tele-caller', caller],
      ['Sales Team Lead', lead],
      ['Inventory Manager', stock],
      ['Field Engineer', engineer],
    ] as const) {
      await time(`${label}, before`, who, texts, searchBefore);
      await time(`${label}, now`, who, texts, (ctx, q) => searchRecords(ctx, one(q)));
      await time(`${label}, now, "Ra"`, who, ['Ra'], (ctx, q) => searchRecords(ctx, one(q)));
      await time(`${label}, now, first digits`, who, ['98765', '71000'], (ctx, q) =>
        searchRecords(ctx, one(q)),
      );
      await time(`${label}, now, a number`, who, ['2098-99/000100', '5000100'], (ctx, q) =>
        searchRecords(ctx, one(q)),
      );
    }
    for (const [label, search] of [
      ['', texts],
      [', "Ra"', ['Ra']],
      [', a number', ['2098-99/000100', '5000100']],
    ] as const) {
      await timeAcross(`Sales Team Lead of two companies${label}`, twoTeams, search);
      await timeAcross(`Executive, the same way${label}`, executive, search);
    }
  } finally {
    if (!KEEP) await remove(maker.id);
    await closeDb();
  }
}

await main();
