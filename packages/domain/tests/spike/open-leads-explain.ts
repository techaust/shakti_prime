// The plans of the open-lead counts and of the readiness read
// (docs/runs/phase7/vs-shared.md, parts b and d):
// `pnpm --filter @shakti/domain exec tsx tests/spike/open-leads-explain.ts`. Fills the local
// database with 50,000 made-up leads in the four companies (customers named `EXPLL customer …`),
// a tenth of them won or lost, over the four pipelines and their stages, and over 80 people in two
// teams of ten per company; each lead has a size with one of 300 pumps, two in three a quote, and
// each customer one of four tiers with 100 price lists between them, every pump on each list. Then prints `EXPLAIN (ANALYZE, BUFFERS)` of both
// counts, and of each statement of the readiness read for 200 leads, run under the policies as an
// Executive, a General Manager, a team lead and a Lead Converter, with the middle time of 20 runs
// of each read, and the same for the leads a new quote may be for (docs/runs/phase7/vs-sales.md, R3).
// What it made is removed at the end, and at the start when an earlier run was stopped. Local database
// only (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the helpers.
import { newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../src/numbering/financial-year';
import {
  leadsByPersonQuery,
  leadsByStageQuery,
  openLeadsByPerson,
  openLeadsByStage,
} from '../../src/queries/crm/open-leads';
import { listQuoteLeads, quoteLeadsQuery } from '../../src/queries/sales/quote-leads';
import {
  liveListsQuery,
  newestSizesQuery,
  quotableLeadsQuery,
  quoteReadinessOf,
  sellablePumpsQuery,
  standingQuotesQuery,
} from '../../src/queries/sales/quote-readiness';

const LEADS = 50_000;
const COMPANIES = [1, 2, 3, 4] as const;
const TEAM_SIZE = 10;
const ASKED = 200;
const PUMPS = 300;
const RUNS = 20;
const PIPELINES = PIPELINE_SEED.map((p) => p.id);

interface Query {
  toSQL(): { sql: string; params: unknown[] };
}

/** The query with its parameters written in, so `explain` can run it as one statement. */
function inline(query: { sql: string; params: unknown[] }): string {
  let text = query.sql;
  for (let i = query.params.length; i >= 1; i -= 1) {
    const value = query.params[i - 1];
    const literal =
      typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
    text = text.replaceAll(`$${String(i)}`, literal);
  }
  return text;
}

async function explain(
  label: string,
  principal: Principal,
  build: (ctx: RequestContext) => Query,
): Promise<void> {
  const plan = await asPrincipal(principal, async (ctx) => {
    const rows = (await ctx.tx.execute(
      sql.raw(`explain (analyze, buffers, costs off) ${inline(build(ctx).toSQL())}`),
    )) as unknown as Record<string, string>[];
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  process.stdout.write(`\n=== ${label} ===\n${plan}\n`);
}

/** The middle and the longest of 20 runs of a read, without `EXPLAIN`. */
async function time(
  label: string,
  principal: Principal,
  run: (ctx: RequestContext) => Promise<string>,
): Promise<void> {
  const times: number[] = [];
  let answer = '';
  for (let n = 0; n < RUNS; n += 1) {
    times.push(
      await asPrincipal(principal, async (ctx) => {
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

const counted = (rows: readonly { leads: number }[]) =>
  `${String(rows.length)} rows, ${String(rows.reduce((total, row) => total + row.leads, 0))} leads`;

/** Takes away the rows of a run; its people and teams stay, as every suite's do. */
async function cleanUp(): Promise<void> {
  await asMigrator(async (m) => {
    await m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const customers = tx`select id from accounts where name like 'EXPLL customer %'`;
      await tx`delete from quotes where quote_no like 'EXPLL/%'`;
      await tx`delete from sizings where opportunity_id in
                 (select id from opportunities where account_id in (${customers}))`;
      await tx`delete from opportunities where account_id in (${customers})`;
      await tx`delete from account_entities where account_id in (${customers})`;
      await tx`delete from accounts where name like 'EXPLL customer %'`;
      await tx`delete from price_list_items where item_id in
                 (select id from items where name like 'EXPLL pump %')`;
      await tx`delete from tax_rates where source_ref = 'EXPLL made up'`;
      await tx`delete from items where name like 'EXPLL pump %'`;
      const tiers = tx`select id from price_tiers where name like 'EXPLL tier %'`;
      await tx`delete from price_lists where tier_id in (${tiers})`;
      await tx`delete from price_tiers where name like 'EXPLL tier %'`;
    });
    for (const table of ['accounts', 'account_entities', 'opportunities', 'sizings', 'quotes']) {
      await m`vacuum analyze ${m(table)}`;
    }
  });
}

interface Person {
  id: string;
  entityId: number;
  teamId: string;
}

async function fill(exec: Principal, people: readonly Person[]): Promise<void> {
  const tiers = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [n, tier] of tiers.entries()) {
        await tx`insert into price_tiers (id, code, name)
                 values (${tier}, ${`t_expll_${tier}`}, ${`EXPLL tier ${String(n + 1)}`})`;
        // Five lists one after the other for each company and for the group, the last in use.
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, effective_to,
                                          approved_by, approved_at)
                 select app.uuid_v7(), ${tier}, nullif(company, 0), v,
                        current_date - (6 - v) * 30, case when v < 5 then current_date - (5 - v) * 30 end,
                        ${exec.id}, now()
                   from generate_series(0, 4) company, generate_series(1, 5) v`;
      }
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json)
               select app.uuid_v7(), 'EXPLL-' || g, 'EXPLL pump ' || g, 'pump',
                      (99000000 + g % 7)::text, 'nos', false, '{}'::jsonb
                 from generate_series(1, ${PUMPS}::int) g`;
      await tx`alter table price_list_items disable trigger price_list_items_log_change`;
      await tx`insert into price_list_items (id, price_list_id, item_id, price)
               select app.uuid_v7(), l.id, i.id, 50000
                 from price_lists l, items i
                where l.tier_id = any (${tiers}::uuid[]) and i.name like 'EXPLL pump %'`;
      await tx`alter table price_list_items enable trigger price_list_items_log_change`;
      // Half the pumps have a rate of their own, the rest their HSN code's.
      await tx`insert into tax_rates (id, item_id, hsn, rate_pct, effective_from, source_ref)
               select app.uuid_v7(), id, null::text, 12, date '2026-04-01', 'EXPLL made up' from items
                where name like 'EXPLL pump %' and right(sku, 1) in ('1', '3', '5', '7', '9')
                union all
               select app.uuid_v7(), null::uuid, (99000000 + g)::text, 12, date '2026-04-01', 'EXPLL made up'
                 from generate_series(0, 6) g`;
      await tx`insert into accounts (id, type, name, tier_id, created_by)
               select app.uuid_v7(), 'farm', 'EXPLL customer ' || g, (${tiers}::uuid[])[1 + g % 4], ${exec.id}
                 from generate_series(1, ${LEADS}::int) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
               select app.uuid_v7(), a.id, p.entity_id, p.id, p.team_id, ${exec.id}
                 from (select id, row_number() over (order by id) as n from accounts
                        where name like 'EXPLL customer %') a
                 join unnest(${people.map((x) => x.id)}::uuid[], ${people.map((x) => x.entityId)}::int[],
                             ${people.map((x) => x.teamId)}::uuid[]) with ordinality
                      as p (id, entity_id, team_id, place) on p.place = 1 + a.n % ${people.length}::int`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                          team_id, state, updated_at, created_by)
               select app.uuid_v7(), a.entity_id, a.account_id, s.pipeline_id, s.id, a.owner_id, a.team_id,
                      case when a.n % 20 = 7 then 'won' when a.n % 20 = 13 then 'lost' else 'open' end,
                      now() - (a.n || ' minutes')::interval, ${exec.id}
                 from (select ae.*, row_number() over (partition by ae.owner_id order by ae.account_id) as n
                         from account_entities ae join accounts c on c.id = ae.account_id
                        where c.name like 'EXPLL customer %') a
                 join (select id, pipeline_id, row_number() over (order by pipeline_id, position) as place,
                              count(*) over () as stages
                         from pipeline_stages
                        where pipeline_id = any (${PIPELINES}::uuid[]) and archived_at is null) s
                      on s.place = 1 + a.n % s.stages`;
      await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                    in_bounds, reasons_json, engine_version, created_by, item_id)
               select app.uuid_v7(), o.entity_id, o.id, kind, '{}'::jsonb, '{}'::jsonb, true,
                      '[]'::jsonb, '2', o.owner_id,
                      case when kind = 'pump'
                           then pumps.ids[1 + abs(hashtext(o.id::text)) % ${PUMPS}::int] end
                 from (select array_agg(id) as ids from items where name like 'EXPLL pump %') pumps,
                      opportunities o join accounts a on a.id = o.account_id,
                      unnest(array['pump', 'rooftop']) kind
                where a.name like 'EXPLL customer %'`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
               select app.uuid_v7(), o.entity_id, 'EXPLL/' || lpad(o.n::text, 6, '0'), '2026-27', o.id,
                      o.account_id, o.tier_id, l.id, 'none', '08', 'intra',
                      now() + ((o.n % 30 - 15) || ' days')::interval, 'sent',
                      1000, 90, 90, 0, 180, 0, 1180, ${exec.id}
                 from (select o.*, a.tier_id, row_number() over (order by o.id) as n
                         from opportunities o join accounts a on a.id = o.account_id
                        where a.name like 'EXPLL customer %') o
                 join price_lists l on l.tier_id = o.tier_id and l.entity_id is null and l.version = 5
                where o.n % 3 > 0`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of ['accounts', 'account_entities', 'opportunities', 'sizings', 'quotes']) {
      await m`vacuum analyze ${m(table)}`;
    }
    for (const table of ['price_lists', 'price_list_items', 'items', 'tax_rates']) {
      await m`analyze ${m(table)}`;
    }
    await m`analyze principals`;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  await cleanUp();

  const exec = await createTestPrincipal('executive');
  const gm = await createTestPrincipal('general_manager', [1]);
  const people: Person[] = [];
  for (const entityId of COMPANIES) {
    for (const half of [1, 2]) {
      const teamId = await createTestTeam(entityId, `explain open leads team ${String(half)}`);
      for (let n = 0; n < TEAM_SIZE; n += 1) {
        const { id } = await createTestPrincipal('tele_caller_lc', [entityId], { teamId });
        people.push({ id, entityId, teamId });
      }
    }
  }
  const [first] = people;
  if (first === undefined) throw new Error('nobody was made');
  await fill(exec, people);

  const everyone = people.map((x) => x.id);
  const callers = [
    ['Executive, four companies', exec, everyone.slice(0, 50)],
    ['General Manager, one company', gm, everyone.slice(0, 2 * TEAM_SIZE)],
    [
      'team lead',
      await createTestPrincipal('sales_team_lead', [1], { teamId: first.teamId }),
      everyone.slice(0, TEAM_SIZE),
    ],
    [
      'Lead Converter',
      await createTestPrincipal('tele_caller_lc', [1], { id: first.id, teamId: first.teamId }),
      [first.id],
    ],
  ] as const;

  for (const [who, principal, ownerIds] of callers) {
    await explain(`by stage, ${who}`, principal, (ctx) =>
      leadsByStageQuery(ctx, PIPELINES, ctx.entityIds, ['open']),
    );
    await time(`by stage, ${who}`, principal, async (ctx) =>
      counted(await openLeadsByStage(ctx, { pipelineIds: PIPELINES })),
    );
    await explain(`by person (${String(ownerIds.length)}), ${who}`, principal, (ctx) =>
      leadsByPersonQuery(ctx, ownerIds, ctx.entityIds),
    );
    await time(`by person (${String(ownerIds.length)}), ${who}`, principal, async (ctx) =>
      counted(await openLeadsByPerson(ctx, { ownerIds })),
    );
  }
  // One pipeline, as the board asks it.
  const [farmer] = PIPELINES;
  if (farmer === undefined) throw new Error('no pipeline is seeded');
  await explain('by stage of one pipeline, Executive, four companies', exec, (ctx) =>
    leadsByStageQuery(ctx, [farmer], ctx.entityIds, ['open']),
  );
  await time('by stage of one pipeline, Executive, four companies', exec, async (ctx) =>
    counted(await openLeadsByStage(ctx, { pipelineIds: [farmer] })),
  );

  const now = new Date();
  for (const [who, principal, ownerIds] of callers) {
    const [ids, tierIds] = await asMigrator(async (m) => {
      const leads = await m<{ id: string; tier_id: string }[]>`
        select o.id, a.tier_id from opportunities o join accounts a on a.id = o.account_id
         where o.owner_id = any (${[...ownerIds]}::uuid[]) and o.state = 'open'
         order by md5(o.id::text) limit ${ASKED}`;
      return [leads.map((l) => l.id), [...new Set(leads.map((l) => l.tier_id))]] as const;
    });
    const label = (what: string) => `${what} of ${String(ids.length)} leads, ${who}`;
    await explain(label('place and tier'), principal, (ctx) => quotableLeadsQuery(ctx, ids));
    await explain(label('quotes'), principal, (ctx) => standingQuotesQuery(ctx, ids));
    await explain(label('sizes'), principal, (ctx) => newestSizesQuery(ctx, ids));
    await explain(label('lists'), principal, (ctx) =>
      liveListsQuery(ctx, tierIds, istCalendarDate(now)),
    );
    const [pumpIds, listIds] = await asMigrator(async (m) => {
      const pumps = await m<{ item_id: string }[]>`
        select distinct item_id from sizings
         where opportunity_id = any (${ids}::uuid[]) and item_id is not null`;
      const lists = await m<{ id: string }[]>`
        select id from price_lists
         where tier_id = any (${tierIds}::uuid[]) and effective_to is null
           and (entity_id is null or entity_id = any (${[...principal.entityIds]}::int[]))`;
      return [pumps.map((p) => p.item_id), lists.map((l) => l.id)] as const;
    });
    await explain(label(`pumps (${String(pumpIds.length)})`), principal, (ctx) =>
      sellablePumpsQuery(ctx, pumpIds, listIds, istCalendarDate(now)),
    );
    await time(label('readiness, all five reads'), principal, async (ctx) => {
      const states = [...(await quoteReadinessOf(ctx, { leadIds: ids }, now)).values()];
      const ready = states.filter((s) => s.state === 'ready').length;
      return `${String(states.length)} answered, ${String(ready)} ready`;
    });
  }

  // Who a new quote is for: the search takes the most customers it may.
  for (const [who, principal, ownerIds] of callers) {
    const [ownerId] = ownerIds;
    const accounts = await asMigrator(async (m) =>
      (
        await m<{ id: string }[]>`
            select account_id as id from opportunities where owner_id = any (${[...ownerIds]}::uuid[])
             order by md5(id::text) limit 200`
      ).map((a) => a.id),
    );
    await explain(`leads due a quote, ${who}`, principal, (ctx) =>
      quoteLeadsQuery(ctx, {}, null, now),
    );
    await explain(`leads due a quote, 200 customers found, ${who}`, principal, (ctx) =>
      quoteLeadsQuery(ctx, {}, accounts, now),
    );
    await explain(`leads due a quote, one person, ${who}`, principal, (ctx) =>
      quoteLeadsQuery(ctx, { ownerId }, null, now),
    );
    await time(`who a new quote is for, whole, ${who}`, principal, async (ctx) => {
      const page = await listQuoteLeads(principal, (_, read) => read(ctx), {}, now);
      return `${String(page.ready.length)} ready, ${String(page.missing.length)} missing`;
    });
  }
  await cleanUp();
}

main()
  .then(() => closeDb())
  .catch(async (error: unknown) => {
    console.error(error);
    await cleanUp().catch(() => undefined);
    await closeDb();
    process.exit(1);
  });
