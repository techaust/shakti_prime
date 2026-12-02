// The Sizing & Quote agent's reads (AG1, docs/03-roadmap-appendix/phase6.md §5):
// `pnpm --filter @shakti/domain exec tsx tests/spike/sizing-explain.ts`. Fills the local database
// with a made-up price list of company 3 holding 3,000 made-up items (SKUs under `SZX-`) and 30,000
// made-up quotes over 10,000 leads of the company (numbers under `SZX/`), 3 to a lead, written with
// the triggers off; then prints `EXPLAIN (ANALYZE, BUFFERS)`, as the agent and under its policies,
// of the candidates the quote builder lists from the price list (`loadQuoteBuilder`'s item read)
// and of the gate's check for a quote that still stands (`readSizingGate`). Removes what it made at
// the end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import { asMigrator, asPrincipal, closeDb, prepareDatabase, tierId } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { agentPrincipal } from '../../src/ai/runtime';

const E = 3;
const PREFIX = 'SZX';
const ITEMS = 3_000;
const LEADS = 10_000;
const LIST = '01990000-0000-7000-8000-000000a9ff01';

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from quotes where quote_no like ${`${PREFIX}/%`}`;
      await tx`delete from opportunities where id in (
                 select o.id from opportunities o
                  where o.campaign_json ->> 'spike' = ${PREFIX})`;
      await tx`delete from price_list_items where price_list_id = ${LIST}`;
      await tx`delete from price_lists where id = ${LIST}`;
      await tx`delete from items where sku like ${`${PREFIX}-%`}`;
    }),
  );
}

async function seed(): Promise<{ lead: string; account: string }> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [lead] = await tx<
        {
          id: string;
          account_id: string;
          pipeline_id: string;
          stage_id: string;
          created_by: string;
        }[]
      >`
        select id, account_id, pipeline_id, stage_id, created_by from opportunities
         where entity_id = ${E} and archived_at is null order by created_at desc limit 1`;
      if (lead === undefined) throw new Error('no lead of company 3 to copy; run the suites first');
      await tx`
        insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json)
        select app.uuid_v7(), ${PREFIX} || '-' || g, 'made-up item ' || g,
               (array['cable', 'pipe', 'structure', 'other'])[1 + g % 4], '8544',
               case when g % 4 in (0, 1) then 'metre' else 'nos' end, false,
               case when g % 4 = 1 then '{"nominalSizeMm": 50, "material": "HDPE"}'::jsonb else '{}'::jsonb end
          from generate_series(1, ${ITEMS}::int) g`;
      await tx`
        insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${LIST}, ${tierId('retail')}, ${E}, 99, '2098-04-01', ${lead.created_by}, now())`;
      await tx`
        insert into price_list_items (id, price_list_id, item_id, kit_id, price)
        select app.uuid_v7(), ${LIST}, i.id, null, 100.00 from items i where i.sku like ${`${PREFIX}-%`}`;
      await tx`
        insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, state, campaign_json, created_by)
        select app.uuid_v7(), ${E}, ${lead.account_id}, ${lead.pipeline_id}, ${lead.stage_id}, 'open',
               ${tx.json({ spike: PREFIX })}, ${lead.created_by}
          from generate_series(1, ${LEADS}::int) g`;
      await tx`
        insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                            price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                            state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                            created_by)
        select app.uuid_v7(), ${E}, ${`${PREFIX}/`} || o.id || '/' || k, '2098-99', o.id, o.account_id,
               ${tierId('retail')}, ${LIST}, 'none', '08', 'intra', now() + interval '15 days',
               (array['expired', 'withdrawn', 'superseded'])[k], 0, 0, 0, 0, 0, 0, 0, ${lead.created_by}
          from opportunities o, generate_series(1, 3) k
         where o.campaign_json ->> 'spike' = ${PREFIX}`;
      await tx`analyze items`;
      await tx`analyze price_list_items`;
      await tx`analyze quotes`;
      await tx`analyze opportunities`;
      const [sample] = await tx<{ id: string; account_id: string }[]>`
        select id, account_id from opportunities where campaign_json ->> 'spike' = ${PREFIX} limit 1`;
      return { lead: sample?.id ?? '', account: sample?.account_id ?? '' };
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const { lead } = await seed();
  try {
    const agent = agentPrincipal('agent:sizing', E);
    await asPrincipal(agent, async ({ tx }) => {
      const items = (await tx.execute(sql`
        explain (analyze, buffers)
        select i.id, i.sku, i.name, i.unit, pli.price
          from price_list_items pli
          join items i on i.id = pli.item_id
         where pli.price_list_id = ${LIST} and i.is_active = true and i.archived_at is null
         order by i.name asc, i.id asc
         limit 500`)) as unknown as Record<string, string>[];
      print('the candidates: the price list items the builder lists, as the agent', items);
      const live = (await tx.execute(sql`
        explain (analyze, buffers)
        select q.id from quotes q
         where q.opportunity_id = ${lead} and q.entity_id = ${E}
           and q.state in ('draft', 'sent', 'accepted')
         limit 1`)) as unknown as Record<string, string>[];
      print('the gate: a quote of the lead that still stands, as the agent', live);
    });
  } finally {
    await remove();
    await closeDb();
  }
}

await main();
