// The Chief of Staff's plans (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 13):
// `pnpm --filter @shakti/domain exec tsx tests/spike/chief-explain.ts`. Fills the local database
// with made-up rows in company 2 at the `spike:lists` volume (50,000 leads over the last year, one
// in ten nobody owns; 15,000 quotes, a third sent and lapsing over the next two days; 5,000 orders,
// one in fifty held for credit; 300 dispatches on the road, each with an e-way bill lapsing over
// the next day; a receipt for every confirmed order over the year and 1,000 Tally entries waiting
// to be matched) and prints `EXPLAIN (ANALYZE, BUFFERS)` for every statement of the six checks as
// the Chief, the Executive and the General Manager run them, of the Chief's facts and of the
// card's read, under the policies. Everything it made is removed at the end. Local database only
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
import { runChiefChecks } from '../../src/ai/chief/checks';
import { readChiefFacts } from '../../src/ai/chief/facts';
import { agentPrincipal } from '../../src/ai/runtime';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { readBriefingCard } from '../../src/queries/agents/briefing-card';

const E = 2;
const NOW = new Date();
const MARK = 'EXPLC';
const LEADS = 50_000;
const HUB = `${MARK}-HUB`;

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Runs a read as `principal`, printing the plan of every statement it sends through `execute`. */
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
      name: `Spike Caller ${String.fromCharCode(65 + i)}`,
    });
    callers.push(await createTestPrincipal('tele_caller_cc', [E], { id: u.id, teamId: team }));
  }
  const gm = await createTestPrincipal('general_manager', [E]);
  const exec = await createTestPrincipal('executive', [E]);
  const chief = agentPrincipal('agent:chief', E);
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('no pipeline');
  const ids = callers.map((c) => c.id);
  const fy = '2097-98';

  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        select gen_random_uuid(), 'farm', ${`${MARK} account `} || g, ${exec.id}
          from generate_series(1, ${LEADS}) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        select gen_random_uuid(), a.id, ${E}, ${ids[0] ?? ''}, ${team}, ${exec.id}
          from accounts a where a.name like ${`${MARK} %`}`;
      // One lead in ten nobody owns.
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                                          source_id, state, created_by, created_at)
        select gen_random_uuid(), ${E}, a.id, ${pipeline.id}, ${stageId(1, 1)},
               case when r % 10 = 0 then null else (${ids}::uuid[])[1 + r % 25] end,
               case when r % 10 = 0 then null else ${team}::uuid end,
               (select id from lead_sources order by code offset (r % 5) limit 1),
               case when r % 7 = 0 then 'lost' else 'open' end,
               ${exec.id}, now() - (r % 365) * interval '1 day'
          from (select a.id, row_number() over () as r from accounts a where a.name like ${`${MARK} %`}) a`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id, scheme,
                  place_of_supply_state, supply_kind, valid_until, state, accepted_via, subtotal, cgst, sgst, igst, tax_total,
                  round_off, grand_total, created_by, created_at)
        select gen_random_uuid(), ${E}, ${`${MARK}/`} || r, ${fy}, o.id, o.account_id, gen_random_uuid(), gen_random_uuid(),
               'none', '08', 'intra', now() + (r % 48) * interval '1 hour',
               case when r % 3 = 0 then 'accepted' when r % 3 = 1 then 'sent' else 'draft' end,
               case when r % 3 = 0 then 'whatsapp_reply' else null end,
               0, 0, 0, 0, 0, 0, 0, ${exec.id}, o.created_at + interval '1 day'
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
               1000, 0, 0, 0, 0, 0, 1000, (${ids}::uuid[])[1 + r % 25], q.created_at + interval '2 days'
          from (select q.*, row_number() over () as r from quotes q
                 where q.quote_no like ${`${MARK}/%`} and q.state = 'accepted') q`;
      const hub = (
        await tx<
          { id: string }[]
        >`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
          values (gen_random_uuid(), ${HUB}, ${`${MARK} hub`}, 'godown', '08', '302001', ${exec.id}) returning id`
      )[0]?.id;
      if (hub === undefined) throw new Error('no hub');
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                                       consignment_value, departed_at, created_by, updated_by, created_at)
        select gen_random_uuid(), ${E}, (select coalesce(max(d.dispatch_no), 0) from dispatches d where d.entity_id = ${E}) + r,
               'delivery', so.id, ${hub}, 'in_transit', 60000, now() - interval '1 day',
               (${ids}::uuid[])[1 + r % 25], ${exec.id}, now() - interval '1 day'
          from (select so.*, row_number() over () as r from sales_orders so
                 where so.so_no like ${`${MARK}/%`} and so.state = 'confirmed' limit 300) so`;
      await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                                       linked_ref_type, linked_ref, recorded_by)
        select gen_random_uuid(), ${E}, d.id, lpad((200000000000 + r)::text, 12, '0'), now() - interval '1 day',
               now() + (r % 24) * interval '1 hour', 'RJ14AB1234', 'challan', ${MARK}, ${exec.id}
          from (select d.id, row_number() over (order by d.id) as r from dispatches d
                 where d.from_warehouse_id = ${hub}) d`;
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
    }),
  );
  await asMigrator((m) => m`analyze`);

  for (const [who, name] of [
    [chief, 'Chief of Staff'],
    [exec, 'Executive'],
    [gm, 'General Manager'],
  ] as const) {
    await explained(`the six checks, the ${name}`, who, (c) => runChiefChecks(c, NOW));
  }
  await explained('the facts, the Chief of Staff', chief, (c) =>
    readChiefFacts(c, { entityId: E, now: NOW }),
  );
  await explained('the card, the Executive', exec, (c) => readBriefingCard(c, NOW));
  // The card's briefing read, which goes through the query builder rather than `execute`.
  await explained('the card’s briefing, the Executive', exec, ({ tx }) =>
    tx.execute(sql`select entity_id, narrative, created_at from chief_briefings
                    where entity_id = any(${`{${String(E)}}`}::int[])
                      and briefing_date = ${istCalendarDate(NOW)}`),
  );

  await clean();
  await closeDb();
}

main().catch(async (e: unknown) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  await clean().catch(() => undefined);
  await closeDb();
  process.exitCode = 1;
});
