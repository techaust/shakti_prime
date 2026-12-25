// The plan and the time of what comes first on Home (docs/runs/phase7/fu-first-morning.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/first-steps-explain.ts`. On a database of its
// own, made anew, with everything a grown group has, so that every fact is looked for to its end:
// 5,000 items on sale of 400 HSN codes with their rates, a tenth of them pumps, three price lists in
// use with every item on each, 60,000 customers whose tiers all have a list but one, and 400 people
// on the staff lists. Prints `EXPLAIN (ANALYZE, BUFFERS)` of the one statement as an Executive and
// as a Lead Converter, and the middle and the longest of 30 runs of the whole read. Local database
// only; not part of CI.
import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, tierId, makeEmptyDatabase } from '@shakti/db/testing';
import { createTestTeam, createTestUser, principalFor } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { firstStepFacts, homeFirstSteps } from '../../src/queries/home/first-steps';

const RUNS = 30;
const E = 2;

async function fill(owner: string, team: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`insert into items (id, sku, name, category, hsn, unit, specs_json)
      select app.new_uuid7(), 'VOL-' || n, 'Volume item ' || n,
             case when n % 10 = 0 then 'pump' else 'cable' end, (840000 + n % 400)::text, 'nos',
             '{}'::jsonb
        from generate_series(1, 5000) n`;
    await m`insert into tax_rates (id, hsn, rate_pct, effective_from)
      select app.new_uuid7(), (840000 + n)::text, 10, '2020-01-01' from generate_series(0, 399) n`;
    await m`insert into pump_curves (id, item_id, head_m, flow_lph)
      select app.new_uuid7(), i.id, h, 20000 - h * 100 from items i, generate_series(10, 40, 10) h
       where i.category = 'pump'`;
    for (const tier of ['retail', 'dealer'] as const) {
      const list = newId();
      await m`insert into price_lists (id, tier_id, version, effective_from, approved_by, approved_at)
              values (${list}, ${tierId(tier)}, 1, '2020-01-01', ${owner}, now())`;
      await m`alter table price_list_items disable trigger price_list_items_log_change`;
      await m`insert into price_list_items (id, price_list_id, item_id, price)
              select app.new_uuid7(), ${list}, id, 100 from items`;
      await m`alter table price_list_items enable trigger price_list_items_log_change`;
    }
    // Company 3 alone sells at the tier with no list, so company 2 looks through all of them.
    await m`insert into accounts (id, type, name, tier_id, created_by)
      select app.new_uuid7(), 'farm', 'Volume customer ' || n,
             case when n % 4 = 2 then ${tierId('commercial')}::uuid else ${tierId('retail')}::uuid end,
             ${owner}
        from generate_series(1, 60000) n`;
    await m`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
      select app.new_uuid7(), id, case when tier_id = ${tierId('commercial')} then 3 else 2 end,
             ${owner}, case when tier_id = ${tierId('commercial')} then null else ${team}::uuid end,
             ${owner}
        from accounts`;
    await m`insert into employees (id, entity_id, name, joined_on, created_by)
      select app.new_uuid7(), 1 + n % 4, 'Volume person ' || n, '2020-01-01', ${owner}
        from generate_series(1, 400) n`;
    await m`vacuum analyze`;
  });
}

async function plan(label: string, principal: Principal): Promise<void> {
  const text = await asPrincipal(principal, async (ctx) => {
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${firstStepFacts(ctx, E, new Date())}`,
    )) as unknown as Record<string, string>[];
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  process.stdout.write(`\n=== ${label} ===\n${text}\n`);
}

async function time(label: string, principal: Principal): Promise<void> {
  const took: number[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = performance.now();
    await asPrincipal(principal, (ctx) => homeFirstSteps(ctx));
    took.push(performance.now() - start);
  }
  took.sort((a, b) => a - b);
  process.stdout.write(
    `${label}: middle ${(took[RUNS / 2] ?? 0).toFixed(1)} ms, longest ${(took.at(-1) ?? 0).toFixed(1)} ms\n`,
  );
}

async function main(): Promise<void> {
  await makeEmptyDatabase('first_steps_volume');
  const team = await createTestTeam(E, 'volume team');
  const exec = await createTestUser([{ entityId: E, roleKey: 'executive' }]);
  const lc = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc', teamId: team }]);
  await fill(lc.id, team);
  const people: [string, Principal][] = [
    ['Executive', principalFor('executive', [E], { id: exec.id })],
    ['Lead Converter', principalFor('tele_caller_lc', [E], { id: lc.id, teamId: team })],
  ];
  for (const [label, who] of people) await plan(label, who);
  for (const [label, who] of people) await time(label, who);
  await closeDb();
}

await main();
process.exit(0);
