// What the finance spikes share (`finance-explain.ts`, `job-costs-explain.ts`): a company's orders
// at volume, and a read's times over many runs. Not run by itself; not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { withRequestContext } from '@shakti/db';
import type { asMigrator } from '@shakti/db/testing';
import { createTestPrincipal, createTestTeam, tierId } from '@shakti/db/testing';

type Tx = Parameters<Parameters<Parameters<typeof asMigrator>[0]>[0]['begin']>[1] extends (
  tx: infer T,
) => unknown
  ? T
  : never;

/** Runs of a timed read; the first statement plans printed before it are its warm-up. */
export const RUNS = 100;

/** Lead Converters of a company, five a team, whom the made-up leads and dealers belong to. */
export async function seedOwners(entityId: number, teams: number): Promise<Principal[]> {
  const owners: Principal[] = [];
  for (let t = 0; t < teams; t += 1) {
    const teamId = await createTestTeam(entityId, 'explain finance team');
    for (let i = 0; i < 5; i += 1) {
      owners.push(await createTestPrincipal('tele_caller_lc', [entityId], { teamId }));
    }
  }
  return owners;
}

/**
 * `orders` confirmed orders of a company, one each `everyMinutes` back from `beforeDays` ago, on
 * the accounts named `accounts%` in turn: a dealer's order has no lead, and every other one comes
 * from a lead of its own and the lead's accepted quote, as real orders do. Leads and relationships
 * are spread over `owners`. Runs with the triggers off (`session_replication_role`), so the quotes
 * name no price list.
 */
export async function seedOrders(
  tx: Tx,
  o: {
    entityId: number;
    accounts: string;
    prefix: string;
    orders: number;
    beforeDays: number;
    everyMinutes: number;
    owners: readonly Principal[];
    by: string;
  },
): Promise<void> {
  const ids = o.owners.map((p) => p.id);
  const teams = o.owners.map((p) => p.teamId ?? null);
  await tx`drop table if exists volume_orders`;
  await tx`
    create temporary table volume_orders on commit drop as
    with a as (
      select id, type, row_number() over (order by id) as n, count(*) over () as total
        from accounts where name like ${`${o.accounts}%`}
    )
    select g, a.id as account_id, a.type as account_type, a.type = 'dealer' as direct,
           app.uuid_v7() as order_id, app.uuid_v7() as quote_id, app.uuid_v7() as lead_id,
           (${ids}::uuid[])[1 + g % ${ids.length}::int] as owner_id,
           (${teams}::uuid[])[1 + g % ${ids.length}::int] as team_id,
           now() - make_interval(days => ${o.beforeDays}::int,
                                 mins => g * ${o.everyMinutes}::int) as at
      from generate_series(1, ${o.orders}::int) g
      join a on a.n = 1 + (g % a.total)`;
  await tx`
    insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
    select distinct on (v.account_id) app.uuid_v7(), v.account_id, ${o.entityId}, v.owner_id,
           v.team_id, ${o.by}
      from volume_orders v
     order by v.account_id, v.g
    on conflict (account_id, entity_id) do nothing`;
  await tx`
    insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                               state, created_by)
    select v.lead_id, ${o.entityId}, v.account_id, s.pipeline_id, s.id, v.owner_id, v.team_id,
           'won', ${o.by}
      from volume_orders v,
           (select s.id, s.pipeline_id from pipeline_stages s join pipelines p on p.id = s.pipeline_id
             where p.key = 'farmer_pumps' and p.entity_id is null and s.kind = 'won' limit 1) s
     where not v.direct`;
  await tx`
    insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                        price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                        state, accepted_via, subtotal, cgst, sgst, igst, tax_total, round_off,
                        grand_total, created_by)
    select v.quote_id, ${o.entityId}, ${`${o.prefix}Q/`} || v.g, '2026-27', v.lead_id, v.account_id,
           ${tierId('retail')}, app.uuid_v7(), 'none', '08', 'intra', now(), 'accepted',
           'whatsapp_reply', 10000, 0, 0, 0, 0, 0, 10000, ${o.by}
      from volume_orders v where not v.direct`;
  await tx`
    insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                              account_type, tier_id, place_of_supply_state, supply_kind, state,
                              subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                              confirmed_at, confirmed_by, created_by, created_at)
    select v.order_id, ${o.entityId}, ${o.prefix} || v.g, '2026-27',
           case when not v.direct then v.quote_id end, case when not v.direct then v.lead_id end,
           v.account_id, v.account_type,
           case when v.direct then ${tierId('dealer')}::uuid else ${tierId('retail')}::uuid end,
           '08', 'intra', 'confirmed', 10000, 0, 0, 0, 0, 0, 10000, v.at, ${o.by}, ${o.by}, v.at
      from volume_orders v`;
}

/** Removes the leads and quotes of the orders whose prefixes start `mark`; the caller removes the orders. */
export async function removeLeads(tx: Tx, mark: string): Promise<void> {
  await tx`delete from opportunities where id in (
             select opportunity_id from quotes where quote_no like ${`${mark}%`})`;
  await tx`delete from quotes where quote_no like ${`${mark}%`}`;
}

/** Each read's times over `RUNS` runs, in milliseconds: p50, p95 and the longest. */
export async function timed(
  label: string,
  who: Principal,
  reader: boolean,
  query: (ctx: RequestContext) => Promise<unknown>,
): Promise<void> {
  const times: number[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const started = performance.now();
    await withRequestContext(who, {}, (ctx) => query(ctx), { reader });
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const at = (p: number) => times[Math.min(times.length - 1, Math.ceil(p * times.length) - 1)] ?? 0;
  process.stdout.write(
    `\n=== ${label} (${reader ? 'app_reader' : 'app_user'}): ${String(RUNS)} runs, ` +
      `p50 ${at(0.5).toFixed(1)} ms, p95 ${at(0.95).toFixed(1)} ms, ` +
      `longest ${(times.at(-1) ?? 0).toFixed(1)} ms ===\n`,
  );
}
