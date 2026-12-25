import {
  AGENT_PRINCIPAL_IDS,
  CONVERTING_BOARD_LIMIT,
  newId,
  QUOTE_LEADS_SHOWN,
  type Principal,
  type QuoteDto,
  type QuoteGap,
  type Segment,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  principalFor,
  stageId,
  testPhone,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { createQuote } from '../../src/commands/sales/create-quote';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadQuoteBuilder } from '../../src/queries/sales/quote-builder';
import { listQuoteLeads } from '../../src/queries/sales/quote-leads';
import { quoteReadinessFactsOf, quoteReadinessOf } from '../../src/queries/sales/quote-readiness';
import type { QuoteReadiness } from '../../src/sales/ready-to-quote';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { asShown } from '../sales-shown';

// Which leads a quote can be made for, read under each role's policies and held against
// `sales.quote.create` itself. The leads are company 2's, with tiers, lists, items and people of
// this run's own; every price and rate is a made-up test value, and the shared tax rows are
// removed afterwards with the quotes that name them.

const E = 2;
const OTHER = 1;
const tag = testTag(8);
const NOW = new Date();
const DAY = 86_400_000;
const day = (offset: number, from = NOW) =>
  istCalendarDate(new Date(from.getTime() + offset * DAY));

const ids = {
  tier: newId(),
  list: newId(),
  pump: newId(),
  weakPump: newId(),
  cable: newId(),
};
const madeTiers: string[] = [ids.tier];
const madePumps: string[] = [];

let team: string;
let converter: Principal;
let colleague: Principal;
let teamLead: Principal;
let storeManager: Principal;
let gm: Principal;
let exec: Principal;

async function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  const pressed = await asShown(principal, {}, command, input);
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, pressed),
  ) as Promise<T>;
}

const PIPELINE: Record<Segment, number> = {
  farmer_pumps: 1,
  residential_rooftop: 2,
  commercial_epc: 3,
  dealer_wholesale: 4,
};

/** A lead at Qualified, its customer on `tier` (this run's own unless another or none is named). */
async function newLead(
  segment: Segment = 'farmer_pumps',
  over: { owner?: Principal; tier?: string | null; stage?: number; entityId?: number } = {},
): Promise<string> {
  const owner = over.owner ?? converter;
  const entityId = over.entityId ?? E;
  const { id } = await run<{ id: string }>(owner, createLead, {
    entityId,
    pipelineKey: segment,
    contact: { name: 'Readiness test customer', phone: testPhone() },
    account: { type: 'household' },
    site: {
      type: segment === 'farmer_pumps' ? 'borewell' : 'rooftop',
      village: 'Readiness village',
    },
  });
  const tier = over.tier === undefined ? ids.tier : over.tier;
  await asMigrator(async (m) => {
    await m`update opportunities set stage_id = ${stageId(PIPELINE[segment], over.stage ?? 3)}
             where id = ${id}`;
    await m`update accounts set tier_id = ${tier}
             where id = (select account_id from opportunities where id = ${id})`;
  });
  return id;
}

const PUMP_INPUTS = {
  pumpType: 'submersible',
  drive: 'solar',
  pipeMaterial: 'hdpe',
  staticLevelM: 30,
  drawdownM: 5,
  deliveryHeightM: 2,
  pipeLengthM: 50,
  pipeInnerDiameterMm: 50,
  flowLph: 18_000,
};
const sizePump = (lead: string, itemId: string | null = ids.pump, owner = converter) =>
  run<{ inBounds: boolean }>(owner, recordSizing, {
    entityId: E,
    opportunityId: lead,
    sizing: { kind: 'pump', itemId, inputs: PUMP_INPUTS },
  });
const sizeRooftop = (lead: string, roofAreaSqm = 40) =>
  run<{ inBounds: boolean }>(converter, recordSizing, {
    entityId: E,
    opportunityId: lead,
    sizing: {
      kind: 'rooftop',
      inputs: { monthlyUnitsKwh: 300, roofAreaSqm, sanctionedLoadKw: 5 },
    },
  });

/** A size written straight into the lead's history, later than any other. */
async function storeSize(
  lead: string,
  over: { engine?: string; by?: string; kind?: 'pump' | 'rooftop' } = {},
): Promise<void> {
  await asMigrator(
    (m) => m`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                  in_bounds, reasons_json, engine_version, created_by, created_at)
             values (${newId()}, ${E}, ${lead}, ${over.kind ?? 'pump'}, '{}'::jsonb, '{}'::jsonb, true,
                     '[]'::jsonb, ${over.engine ?? '2'}, ${over.by ?? converter.id},
                     now() + interval '1 minute')`,
  );
}

async function storeQuote(lead: string, state: string, validUntil: Date): Promise<void> {
  await asMigrator(
    (m) => m`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                 state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                 created_by)
             select ${newId()}, ${E}, ${`RDY/${newId()}`}, '2098-99', id, account_id, ${ids.tier}, ${ids.list},
                    'none', '08', 'intra', ${validUntil.toISOString()}, ${state}, 0, 0, 0, 0, 0, 0, 0,
                    ${converter.id}
               from opportunities where id = ${lead}`,
  );
}

interface ListOptions {
  entityId?: number | null;
  from?: string;
  to?: string | null;
  approved?: boolean;
  archived?: boolean;
}

/** A price tier of its own with these lists; answers the tier and the lists' ids in order. */
async function tierWith(
  lists: readonly ListOptions[],
  over: { active?: boolean; archived?: boolean } = {},
): Promise<{ tier: string; lists: string[] }> {
  const tier = newId();
  madeTiers.push(tier);
  const made = lists.map(() => newId());
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name, is_active, archived_at)
               values (${tier}, ${`t_ready_${tier}`}, 'Readiness test tier', ${over.active ?? true},
                       ${over.archived === true ? NOW.toISOString() : null})`;
      for (const [n, list] of lists.entries()) {
        const approved = list.approved ?? true;
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, effective_to,
                                          approved_by, approved_at, archived_at)
                 values (${made[n] ?? ''}, ${tier}, ${list.entityId === undefined ? E : list.entityId}, ${n + 1},
                         ${list.from ?? '2026-04-01'}, ${list.to ?? null},
                         ${approved ? exec.id : null}, ${approved ? NOW.toISOString() : null},
                         ${list.archived === true ? NOW.toISOString() : null})`;
      }
    }),
  );
  return { tier, lists: made };
}

const read = (who: Principal, leadIds: readonly string[], now = NOW) =>
  asPrincipal(who, (ctx) => quoteReadinessOf(ctx, { leadIds }, now));
const readOne = async (lead: string, now = NOW, who = converter) =>
  (await read(who, [lead], now)).get(lead);
const missing = (...gaps: QuoteGap[]): QuoteReadiness => ({ state: 'missing', gaps });
const READY: QuoteReadiness = { state: 'ready' };

beforeAll(async () => {
  team = await createTestTeam(E, 'readiness team');
  const otherTeam = await createTestTeam(E, 'readiness other team');
  converter = await createTestPrincipal('tele_caller_lc', [E], { teamId: team });
  colleague = await createTestPrincipal('tele_caller_lc', [E], { teamId: otherTeam });
  teamLead = await createTestPrincipal('sales_team_lead', [E], { teamId: team });
  storeManager = await createTestPrincipal('store_manager', [E], { teamId: team });
  gm = await createTestPrincipal('general_manager', [E]);
  exec = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name)
               values (${ids.tier}, ${`t_ready_${tag}`}, 'Readiness test tier')`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json) values
        (${ids.pump}, ${`RDY-PUMP-${tag}`}, 'readiness test pump', 'pump', '8413', 'nos', false,
         ${tx.json({ hp: 7.5, kw: 5.5, phase: 'three', pumpType: 'submersible', outletMm: 50, maxHeadM: 50 })}),
        (${ids.weakPump}, ${`RDY-WEAK-${tag}`}, 'readiness test small pump', 'pump', '8413', 'nos', false,
         ${tx.json({ hp: 1, kw: 0.75, phase: 'three', pumpType: 'submersible', outletMm: 50, maxHeadM: 50 })}),
        (${ids.cable}, ${`RDY-CABLE-${tag}`}, 'readiness test cable', 'cable', '8544', 'metre', false, '{}'::jsonb)`;
      await tx`insert into pump_curves (id, item_id, head_m, flow_lph) values
        (${newId()}, ${ids.pump}, 30.00, 20000.00), (${newId()}, ${ids.pump}, 50.00, 16000.00),
        (${newId()}, ${ids.weakPump}, 30.00, 300.00), (${newId()}, ${ids.weakPump}, 50.00, 100.00)`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${ids.list}, ${ids.tier}, ${E}, 1, '2026-04-01', ${exec.id}, now())`;
      await tx`alter table price_list_items disable trigger price_list_items_log_change`;
      await tx`insert into price_list_items (id, price_list_id, item_id, price) values
        (${newId()}, ${ids.list}, ${ids.pump}, 50000.00), (${newId()}, ${ids.list}, ${ids.cable}, 85.50)`;
      await tx`alter table price_list_items enable trigger price_list_items_log_change`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
        (${newId()}, ${ids.pump}, 12.00, '2026-04-01', 'readiness test'),
        (${newId()}, ${ids.cable}, 18.00, '2026-04-01', 'readiness test')`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table quote_lines disable trigger quote_lines_append_only`;
      await tx`alter table quote_versions disable trigger quote_versions_append_only`;
      const quotes = tx`select id from quotes where price_list_id = ${ids.list}`;
      await tx`delete from quote_versions where quote_id in (${quotes})`;
      await tx`delete from quote_lines where quote_id in (${quotes})`;
      await tx`delete from quotes where price_list_id = ${ids.list}`;
      await tx`alter table quote_lines enable trigger quote_lines_append_only`;
      await tx`alter table quote_versions enable trigger quote_versions_append_only`;
      await tx`delete from tax_rates where source_ref = 'readiness test'`;
      await tx`update price_lists set archived_at = coalesce(archived_at, now()) where tier_id in ${tx(madeTiers)}`;
      await tx`update price_tiers set is_active = false, archived_at = coalesce(archived_at, now())
                where id in ${tx(madeTiers)}`;
      await tx`update items set is_active = false where id in ${tx([ids.pump, ids.weakPump, ids.cable, ...madePumps])}`;
    }),
  );
  await closeDb();
});

describe('who may ask which leads are ready to quote', () => {
  const refused = (who: Principal, leadIds: readonly string[] = [newId()]) =>
    expect(read(who, leadIds)).rejects.toMatchObject({ code: 'forbidden' });

  it('nobody without the right to see leads, make quotes and see price lists', async () => {
    for (const role of ['tele_caller_cc', 'accounts', 'project_manager', 'hr_admin'] as const) {
      await refused(await createTestPrincipal(role, [E]));
    }
    // One of the three taken away from a person who holds them all.
    for (const key of ['crm.lead.read', 'sales.quote.create', 'pricing.read'] as const) {
      await refused({
        ...converter,
        permissions: converter.permissions.filter((grant) => grant.key !== key),
      });
    }
    // Refused before the leads are looked at, also when none is named.
    await refused(await createTestPrincipal('accounts', [E]), []);
  });

  it('no assistant, whatever it holds', async () => {
    await refused(principalFor('agent:copilot', [E], { permissions: exec.permissions }));
  });

  it('not more leads at once than the converters’ board shows', async () => {
    const many = Array.from({ length: CONVERTING_BOARD_LIMIT + 1 }, () => newId());
    await expect(read(converter, many)).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(read(converter, many.slice(1))).resolves.toEqual(new Map());
    await expect(read(converter, ['not an id'])).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await expect(read(converter, [])).resolves.toEqual(new Map());
  });

  it('each person gets the leads they may quote, and never hears of another', async () => {
    const mine = await newLead();
    const theirs = await newLead('farmer_pumps', { owner: colleague });
    const store = await newLead('farmer_pumps', { owner: storeManager });
    const abroad = await newLead('farmer_pumps', {
      owner: await createTestPrincipal('tele_caller_lc', [OTHER]),
      entityId: OTHER,
    });
    const all = [mine, theirs, store, abroad, newId()];
    const expected: readonly [string, Principal, readonly string[]][] = [
      ['a converter', converter, [mine]],
      ['a colleague of another team', colleague, [theirs]],
      ['a store manager', storeManager, [store]],
      ['a team lead', teamLead, [mine, store]],
      ['a General Manager', gm, [mine, theirs, store]],
      ['an Executive', exec, [mine, theirs, store, abroad]],
      [
        'the other company’s General Manager',
        await createTestPrincipal('general_manager', [OTHER]),
        [abroad],
      ],
    ];
    for (const [who, person, seen] of expected) {
      const answer = await read(person, all);
      expect([...answer.keys()].sort(), who).toEqual([...seen].sort());
      // Absent, never "missing". Every lead here lacks its size, and the other company its list.
      for (const [lead, readiness] of answer) {
        const gaps: QuoteGap[] =
          lead === abroad ? ['size_missing', 'price_list_missing'] : ['size_missing'];
        expect(readiness, who).toEqual(missing(...gaps));
      }
    }
  });

  it('a lead the person sees but may not quote is absent', async () => {
    // Sees the whole company's leads, quotes their own alone.
    const wide: Principal = {
      ...converter,
      permissions: [
        ...converter.permissions.filter((grant) => grant.key !== 'crm.lead.read'),
        { key: 'crm.lead.read', scope: 'entity' },
      ],
    };
    const mine = await newLead();
    const theirs = await newLead('farmer_pumps', { owner: colleague });
    expect([...(await read(wide, [mine, theirs])).keys()]).toEqual([mine]);
  });
});

describe('the lead’s place and its quotes', () => {
  it('answers closed, quoted and too early before it asks for a size or a price', async () => {
    const state = async (over: { state?: string; archived?: boolean }) => {
      const lead = await newLead();
      await asMigrator(
        (m) => m`update opportunities set state = ${over.state ?? 'open'},
                        archived_at = ${over.archived === true ? NOW.toISOString() : null}
                  where id = ${lead}`,
      );
      return readOne(lead);
    };
    for (const closed of ['won', 'lost']) {
      expect(await state({ state: closed }), closed).toEqual({ state: 'closed' });
    }
    expect(await state({ state: 'nurture' })).toEqual({ state: 'later' });
    expect(await state({ state: 'nurture', archived: true })).toEqual({ state: 'closed' });
    expect(await state({ archived: true })).toEqual({ state: 'closed' });
    expect(await readOne(await newLead('farmer_pumps', { stage: 2 }))).toEqual({
      state: 'too_early',
    });
  });

  it('asks each pipeline for its own live Qualified stage', async () => {
    const pipeline = newId();
    const [early, qualified] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into pipelines (id, key, segment, name)
                 values (${pipeline}, ${`ready_${tag}`}, 'dealer_wholesale', 'Readiness pipeline')`;
        await tx`insert into pipeline_stages (id, pipeline_id, key, name, position, kind) values
                 (${early}, ${pipeline}, 'new', 'New', 1, 'open'),
                 (${qualified}, ${pipeline}, 'qualified', 'Qualified', 2, 'open')`;
      }),
    );
    const lead = await newLead('dealer_wholesale');
    const place = (stage: string) =>
      asMigrator(
        (m) =>
          m`update opportunities set pipeline_id = ${pipeline}, stage_id = ${stage} where id = ${lead}`,
      );
    await place(early);
    expect(await readOne(lead)).toEqual({ state: 'too_early' });
    await place(qualified);
    expect(await readOne(lead)).toEqual(READY);
    await place(early);
    await asMigrator(
      (m) => m`update pipeline_stages set archived_at = now() where id = ${qualified}`,
    );
    expect(await readOne(lead)).toEqual({ state: 'too_early' });
    // The lead goes back to its own pipeline, so this one can be taken away again.
    await asMigrator(async (m) => {
      await m`update opportunities set pipeline_id = (select id from pipelines where key = 'dealer_wholesale' and entity_id is null),
                                       stage_id = ${stageId(4, 1)} where id = ${lead}`;
      await m`delete from pipeline_stages where pipeline_id = ${pipeline}`;
      await m`delete from pipelines where id = ${pipeline}`;
    });
  });

  it('counts a quote that stands, and none that was replaced or ran out', async () => {
    const lead = await newLead('commercial_epc');
    expect(await readOne(lead)).toEqual(READY);
    await storeQuote(lead, 'superseded', new Date(NOW.getTime() + DAY));
    await storeQuote(lead, 'sent', new Date(NOW.getTime() - 1));
    expect(await readOne(lead)).toEqual(READY);
    await storeQuote(lead, 'draft', NOW);
    expect(await readOne(lead)).toEqual({ state: 'quoted' });
    expect(await readOne(lead, new Date(NOW.getTime() + 1))).toEqual(READY);
  });
});

describe('the size', () => {
  it('is the newest of today’s engine of the kind the work needs', async () => {
    const lead = await newLead();
    expect(await readOne(lead)).toEqual(missing('size_missing'));
    // A rooftop size answers nothing about a pump.
    await sizeRooftop(lead);
    expect(await readOne(lead)).toEqual(missing('size_missing'));
    expect((await sizePump(lead)).inBounds).toBe(true);
    expect(await readOne(lead)).toEqual(READY);
    await sizeRooftop(lead);
    expect(await readOne(lead)).toEqual(READY);
    // The newest counts, whatever came before it.
    await sizePump(lead, null);
    expect(await readOne(lead)).toEqual(missing('pump_not_chosen'));
    expect((await sizePump(lead, ids.weakPump)).inBounds).toBe(false);
    expect(await readOne(lead)).toEqual(missing('size_out_of_bounds'));
    await sizePump(lead);
    expect(await readOne(lead)).toEqual(READY);
    await storeSize(lead, { engine: '1' });
    expect(await readOne(lead)).toEqual(missing('size_old'));
  });

  it('is never one an assistant proposed', async () => {
    const lead = await newLead();
    await storeSize(lead, { by: AGENT_PRINCIPAL_IDS['agent:sizing'] });
    expect(await readOne(lead)).toEqual(missing('size_missing'));
    // Nor does it stand before the person's own.
    await sizePump(lead);
    expect(await readOne(lead)).toEqual(READY);
  });
});

describe('the pump that was sized', () => {
  interface Sold {
    active?: boolean;
    archived?: boolean;
    priced?: 'here' | 'elsewhere' | 'both';
    /** The tax rows it may use: its own or its HSN code's, each from and to a day. */
    tax?: { hsn?: boolean; from?: string; to?: string | null }[];
  }

  /** A pump of its own that carries the flow, sold as `over` says; answers its id. */
  async function pumpSold(over: Sold = {}): Promise<string> {
    const pump = newId();
    // Eight digits of its own, so no other row of the shared tax table taxes it.
    const hsn = `9${testPhone().slice(-7)}`;
    const elsewhere = await tierWith([{}]);
    const priced = over.priced ?? 'here';
    const lists = [
      ...(priced === 'elsewhere' ? [] : [ids.list]),
      ...(priced === 'here' ? [] : elsewhere.lists),
    ];
    madePumps.push(pump);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json)
                 values (${pump}, ${`RDY-${pump}`}, 'readiness test pump', 'pump', ${hsn}, 'nos', false,
                         ${tx.json({ hp: 7.5, kw: 5.5, phase: 'three', pumpType: 'submersible', outletMm: 50, maxHeadM: 50 })})`;
        await tx`insert into pump_curves (id, item_id, head_m, flow_lph) values
                 (${newId()}, ${pump}, 30.00, 20000.00), (${newId()}, ${pump}, 50.00, 16000.00)`;
        await tx`alter table price_list_items disable trigger price_list_items_log_change`;
        for (const list of lists) {
          await tx`insert into price_list_items (id, price_list_id, item_id, price)
                   values (${newId()}, ${list}, ${pump}, 50000.00)`;
        }
        await tx`alter table price_list_items enable trigger price_list_items_log_change`;
        for (const row of over.tax ?? [{}]) {
          await tx`insert into tax_rates (id, item_id, hsn, rate_pct, effective_from, effective_to, source_ref)
                   values (${newId()}, ${row.hsn === true ? null : pump}, ${row.hsn === true ? hsn : null},
                           12.00, ${row.from ?? '2026-04-01'}, ${row.to ?? null}, 'readiness test')`;
        }
      }),
    );
    return pump;
  }

  /** A lead sized with the pump while it was on sale; then the pump is put as `over` says. */
  async function sizedWith(over: Sold, tier?: string): Promise<{ lead: string; pump: string }> {
    const pump = await pumpSold(over);
    const lead = await newLead('farmer_pumps', tier === undefined ? {} : { tier });
    expect((await sizePump(lead, pump)).inBounds).toBe(true);
    await asMigrator(
      (m) => m`update items set is_active = ${over.active ?? true},
                                archived_at = ${over.archived === true ? NOW.toISOString() : null}
                where id = ${pump}`,
    );
    return { lead, pump };
  }
  const quoted = (lead: string, itemId: string) =>
    run<QuoteDto>(converter, createQuote, {
      entityId: E,
      opportunityId: lead,
      lines: [{ itemId, qty: '1' }],
    });

  it('must be on sale, priced on the customer’s list and taxed today, as a quote asks', async () => {
    const cases: readonly [string, Sold, string][] = [
      ['off sale', { active: false }, 'quote_item_missing'],
      ['archived', { archived: true }, 'quote_item_missing'],
      ['priced on another list alone', { priced: 'elsewhere' }, 'quote_price_missing'],
      ['with no tax rate', { tax: [] }, 'tax_rate_missing'],
      ['taxed until yesterday', { tax: [{ to: day(0) }] }, 'tax_rate_missing'],
      ['taxed from tomorrow', { tax: [{ from: day(1) }] }, 'tax_rate_missing'],
    ];
    for (const [what, over, reason] of cases) {
      const { lead, pump } = await sizedWith(over);
      expect(await readOne(lead), what).toEqual(missing('pump_unavailable'));
      await expect(quoted(lead, pump), what).rejects.toMatchObject({ details: { reason } });
    }
  });

  it('is ready with a rate of its own or its HSN code’s, and with a price on more lists', async () => {
    const cases: readonly [string, Sold][] = [
      ['its own', {}],
      ['its HSN code’s', { tax: [{ hsn: true }] }],
      ['its own lapsed, its HSN code’s in force', { tax: [{ to: day(0) }, { hsn: true }] }],
      ['until tomorrow', { tax: [{ to: day(1) }] }],
      ['on two lists', { priced: 'both' }],
    ];
    for (const [what, over] of cases) {
      const { lead, pump } = await sizedWith(over);
      expect(await readOne(lead), what).toEqual(READY);
      expect((await quoted(lead, pump)).state, what).toBe('draft');
    }
  });

  it('is asked for beside a missing list, and never of other work', async () => {
    const bare = await tierWith([]);
    const { lead: unlisted } = await sizedWith({}, bare.tier);
    expect(await readOne(unlisted)).toEqual(missing('price_list_missing'));
    const { lead: gone } = await sizedWith({ active: false }, bare.tier);
    expect(await readOne(gone)).toEqual(missing('pump_unavailable', 'price_list_missing'));
    const epc = await newLead('commercial_epc');
    expect(await readOne(epc)).toEqual(READY);
  });

  it('is each lead’s own when many are asked for at once', async () => {
    const sold = await sizedWith({});
    const off = await sizedWith({ active: false });
    const dear = await sizedWith({ priced: 'elsewhere' });
    expect(await read(converter, [dear.lead, off.lead, sold.lead])).toEqual(
      new Map<string, QuoteReadiness>([
        [sold.lead, READY],
        [off.lead, missing('pump_unavailable')],
        [dear.lead, missing('pump_unavailable')],
      ]),
    );
  });
});

describe('the tier and the list', () => {
  /** The gap, held against what the quote builder finds for the same lead at the same moment. */
  async function priced(tier: string | null, now = NOW) {
    const lead = await newLead('commercial_epc', { tier });
    const { readiness, facts, builder } = await asPrincipal(converter, async (ctx) => ({
      readiness: (await quoteReadinessOf(ctx, { leadIds: [lead] }, now)).get(lead),
      facts: (await quoteReadinessFactsOf(ctx, { leadIds: [lead] }, now)).get(lead),
      builder: await loadQuoteBuilder(ctx, { entityId: E, opportunityId: lead }, now),
    }));
    expect(facts?.priceListId).toBe(builder.priceListId);
    expect(facts?.tierId === null).toBe(builder.tierName === null);
    return { readiness, listId: facts?.priceListId ?? null };
  }

  it('are missing for a customer with no tier, and one whose tier is no longer in use', async () => {
    expect((await priced(null)).readiness).toEqual(missing('price_tier_missing'));
    for (const over of [{ active: false }, { archived: true }]) {
      const { tier } = await tierWith([{}], over);
      expect((await priced(tier)).readiness).toEqual(missing('price_tier_missing'));
    }
  });

  it('take the company’s own list over the group’s, and the group’s where it has none', async () => {
    const both = await tierWith([{ entityId: null }, { entityId: E }]);
    expect(await priced(both.tier)).toEqual({ readiness: READY, listId: both.lists[1] });
    const group = await tierWith([{ entityId: null }]);
    expect(await priced(group.tier)).toEqual({ readiness: READY, listId: group.lists[0] });
    const lapsed = await tierWith([{ entityId: null }, { entityId: E, to: day(0) }]);
    expect(await priced(lapsed.tier)).toEqual({ readiness: READY, listId: lapsed.lists[0] });
  });

  it('take no list of another company, ended, not begun, not approved or archived', async () => {
    const cases: readonly [string, ListOptions[]][] = [
      ['none', []],
      ['another company’s', [{ entityId: OTHER }]],
      ['ended today', [{ to: day(0) }]],
      ['begins tomorrow', [{ from: day(1) }]],
      ['not approved', [{ approved: false }]],
      ['archived', [{ archived: true }]],
    ];
    for (const [what, lists] of cases) {
      const { tier } = await tierWith(lists);
      expect((await priced(tier)).readiness, what).toEqual(missing('price_list_missing'));
    }
    const lastDay = await tierWith([{ to: day(1) }]);
    expect((await priced(lastDay.tier)).readiness).toEqual(READY);
  });

  it('begin at midnight in India, not in London', async () => {
    const first = day(3);
    const { tier } = await tierWith([{ from: first }]);
    const midnight = new Date(`${first}T00:00:00+05:30`);
    expect((await priced(tier, new Date(midnight.getTime() - 1))).readiness).toEqual(
      missing('price_list_missing'),
    );
    expect((await priced(tier, midnight)).readiness).toEqual(READY);
  });

  it('follow the customer’s kind where a tier is set for it, as a quote does', async () => {
    const pricing = WORKSHOP_DEFAULTS.pricing as { tierByAccountType: Record<string, string> };
    const before = pricing.tierByAccountType;
    // A customer's own tier stands before the kind's; the kind is the made-up customers' own.
    pricing.tierByAccountType = { household: 'retail' };
    try {
      const lead = await newLead('commercial_epc', { tier: null });
      const own = await newLead('commercial_epc');
      const { facts, builder } = await asPrincipal(converter, async (ctx) => ({
        facts: await quoteReadinessFactsOf(ctx, { leadIds: [lead, own] }, NOW),
        builder: await loadQuoteBuilder(ctx, { entityId: E, opportunityId: lead }, NOW),
      }));
      expect(builder.tierName).not.toBeNull();
      expect(facts.get(lead)?.tierId).toBe(tierId('retail'));
      expect(facts.get(own)?.tierId).toBe(ids.tier);
    } finally {
      pricing.tierByAccountType = before;
    }
  });

  it('are each lead’s own when many are asked for at once', async () => {
    const group = await tierWith([{ entityId: null }]);
    const bare = await tierWith([]);
    const [a, b, c, d] = [
      await newLead('commercial_epc'),
      await newLead('commercial_epc', { tier: group.tier }),
      await newLead('commercial_epc', { tier: bare.tier }),
      await newLead('commercial_epc', { tier: null }),
    ];
    expect(await read(converter, [d, c, b, a, a])).toEqual(
      new Map<string, QuoteReadiness>([
        [a, READY],
        [b, READY],
        [c, missing('price_list_missing')],
        [d, missing('price_tier_missing')],
      ]),
    );
  });
});

describe('ready, held against sales.quote.create', () => {
  const quote = (lead: string, itemId: string) =>
    run<QuoteDto>(converter, createQuote, {
      entityId: E,
      opportunityId: lead,
      lines: [{ itemId, qty: '1' }],
    });

  it('a lead of each kind of work it calls ready is quoted, and then is quoted', async () => {
    const leads: readonly [Segment, string][] = [
      ['farmer_pumps', ids.pump],
      ['residential_rooftop', ids.cable],
      ['commercial_epc', ids.cable],
      ['dealer_wholesale', ids.cable],
    ];
    for (const [segment, itemId] of leads) {
      const lead = await newLead(segment);
      if (segment === 'farmer_pumps') await sizePump(lead);
      if (segment === 'residential_rooftop') await sizeRooftop(lead);
      expect(await readOne(lead), segment).toEqual(READY);
      expect((await quote(lead, itemId)).state, segment).toBe('draft');
      expect(await readOne(lead), segment).toEqual({ state: 'quoted' });
    }
  });

  it('a lead with each gap is refused for that reason', async () => {
    const bare = await tierWith([]);
    const cases: readonly [QuoteGap, string, () => Promise<string>][] = [
      ['size_missing', 'sizing_incomplete', () => newLead()],
      [
        'size_old',
        'sizing_incomplete',
        async () => {
          const lead = await newLead();
          await storeSize(lead, { engine: '1' });
          return lead;
        },
      ],
      [
        'size_out_of_bounds',
        'sizing_incomplete',
        async () => {
          const lead = await newLead();
          await sizePump(lead, ids.weakPump);
          return lead;
        },
      ],
      [
        'pump_not_chosen',
        'pump_not_chosen',
        async () => {
          const lead = await newLead();
          await sizePump(lead, null);
          return lead;
        },
      ],
      ['price_tier_missing', 'quote_tier_missing', () => newLead('commercial_epc', { tier: null })],
      [
        'price_list_missing',
        'quote_price_list_missing',
        () => newLead('commercial_epc', { tier: bare.tier }),
      ],
    ];
    for (const [gap, reason, make] of cases) {
      const lead = await make();
      expect(await readOne(lead), gap).toEqual(missing(gap));
      await expect(quote(lead, ids.pump), gap).rejects.toMatchObject({ details: { reason } });
    }
  });

  it('tells no price, phone number or customer’s name, and of the list its name alone', async () => {
    const lead = await newLead('commercial_epc');
    const facts = await asPrincipal(converter, (ctx) =>
      quoteReadinessFactsOf(ctx, { leadIds: [lead] }, NOW),
    );
    expect(Object.keys(facts.get(lead) ?? {}).sort()).toEqual([
      'archivedAt',
      'priceListId',
      'pumpAvailable',
      'qualifiedPosition',
      'quotes',
      'segment',
      'size',
      'sized',
      'stagePosition',
      'state',
      'tierId',
      'tierName',
    ]);
  });
});

describe('who a new quote is for (listQuoteLeads)', () => {
  const list = (who: Principal, input: object = {}, now = NOW) =>
    listQuoteLeads(who, (scope, fn) => withRequestContext(who, scope, fn), input, now);
  const seller = (teamId = team) => createTestPrincipal('tele_caller_lc', [E], { teamId });
  const idsOf = (rows: readonly { opportunityId: string }[]) => rows.map((r) => r.opportunityId);

  it('lists what can be quoted and what lacks something, with each gap, changed last first', async () => {
    const owner = await seller();
    const bare = await tierWith([]);
    const epc = await newLead('commercial_epc', { owner });
    const pump = await newLead('farmer_pumps', { owner });
    await sizePump(pump, ids.pump, owner);
    const unsized = await newLead('farmer_pumps', { owner });
    const stale = await newLead('farmer_pumps', { owner });
    await storeSize(stale, { engine: '1', by: owner.id });
    const unlisted = await newLead('commercial_epc', { owner, tier: bare.tier });
    const untiered = await newLead('commercial_epc', { owner, tier: null });
    const lapsed = await newLead('commercial_epc', { owner });
    await storeQuote(lapsed, 'sent', new Date(NOW.getTime() - 1));
    // None of these is due a quote: quoted, accepted, too early, won, kept for later, archived.
    const quoted = await newLead('commercial_epc', { owner });
    await storeQuote(quoted, 'draft', NOW);
    const sold = await newLead('commercial_epc', { owner });
    await storeQuote(sold, 'draft', new Date(0));
    await asMigrator(
      (m) => m`update quotes set state = 'accepted', accepted_via = 'whatsapp_reply'
                where opportunity_id = ${sold}`,
    );
    await newLead('commercial_epc', { owner, stage: 2 });
    for (const state of ['won', 'nurture']) {
      const lead = await newLead('commercial_epc', { owner });
      await asMigrator((m) => m`update opportunities set state = ${state} where id = ${lead}`);
    }
    const archived = await newLead('commercial_epc', { owner });
    await asMigrator((m) => m`update opportunities set archived_at = now() where id = ${archived}`);
    const order = [unsized, epc, untiered, lapsed, stale, pump, unlisted];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const [n, id] of order.entries()) {
          await tx`update opportunities set updated_at = ${new Date(NOW.getTime() - n * 1000)} where id = ${id}`;
        }
      }),
    );

    const page = await list(owner);
    expect(idsOf(page.ready)).toEqual([epc, lapsed, pump]);
    expect(page.missing.map((r) => [r.opportunityId, r.gaps])).toEqual([
      [unsized, ['size_missing']],
      [untiered, ['price_tier_missing']],
      [stale, ['size_old']],
      [unlisted, ['price_list_missing']],
    ]);
    expect(page.more).toBe(false);
    expect(page.ready[0]).toMatchObject({
      customerName: 'Readiness test customer',
      village: 'Readiness village',
      segment: 'commercial_epc',
      gaps: [],
      size: null,
    });
    expect(page.ready[0]?.tierName).not.toBeNull();
    // What it is sized as, the day of that size, and no list where none is chosen.
    const sized = page.ready.find((r) => r.opportunityId === pump)?.size;
    expect(sized?.hp).toBeGreaterThan(0);
    expect(Math.abs(Date.parse(sized?.at ?? '') - NOW.getTime())).toBeLessThan(DAY);
    expect(page.missing.find((r) => r.opportunityId === untiered)?.tierName).toBeNull();
    // A draft of today stands to its last moment, and then the lead is due a quote again.
    expect(idsOf((await list(owner, {}, new Date(NOW.getTime() + 1))).ready)).toContain(quoted);
  });

  it('answers each person over the leads they may quote, by person and by company', async () => {
    const owner = await seller();
    const lead = await newLead('commercial_epc', { owner });
    const abroadOwner = await createTestPrincipal('tele_caller_lc', [OTHER], {
      teamId: await createTestTeam(OTHER, 'readiness abroad'),
    });
    const abroad = await newLead('commercial_epc', { owner: abroadOwner, entityId: OTHER });
    const both = await createTestPrincipal('sales_team_lead', [OTHER, E], {
      entityTeams: [
        { entityId: OTHER, teamId: abroadOwner.teamId ?? '' },
        { entityId: E, teamId: team },
      ],
    });
    const all = async (who: Principal, input: object) => {
      const page = await list(who, input);
      return [...idsOf(page.ready), ...idsOf(page.missing)];
    };
    expect(await all(owner, {})).toEqual([lead]);
    expect(await all(colleague, { ownerId: owner.id })).toEqual([]);
    for (const who of [teamLead, gm, exec, both]) {
      expect(await all(who, { ownerId: owner.id })).toEqual([lead]);
    }
    expect(await all(both, { ownerId: abroadOwner.id })).toEqual([abroad]);
    expect(await all(both, { ownerId: abroadOwner.id, entityId: E })).toEqual([]);
    await expect(list(owner, { entityId: OTHER })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('finds a customer by name or village among all the leads', async () => {
    const owner = await seller();
    await newLead('commercial_epc', { owner });
    const wanted = await newLead('commercial_epc', { owner });
    await asMigrator(async (m) => {
      await m`update accounts set name = 'Ramdhan Ready' where id =
                (select account_id from opportunities where id = ${wanted})`;
      await m`update customer_sites set village = 'Kheenvsar' where id =
                (select site_id from opportunities where id = ${wanted})`;
    });
    expect(idsOf((await list(owner, { q: 'ramdhan' })).ready)).toEqual([wanted]);
    expect(idsOf((await list(owner, { q: 'kheenvsar' })).ready)).toEqual([wanted]);
    expect(await list(owner, { q: 'nobody of this name' })).toEqual({
      ready: [],
      missing: [],
      more: false,
    });
    expect(idsOf((await list(colleague, { q: 'ramdhan' })).ready)).toEqual([]);
  });

  it('shows 25 of a group and says when there are more', async () => {
    const owner = await seller();
    for (let n = 0; n < QUOTE_LEADS_SHOWN + 1; n += 1) await newLead('commercial_epc', { owner });
    const page = await list(owner);
    expect(page.ready).toHaveLength(QUOTE_LEADS_SHOWN);
    expect(page.missing).toEqual([]);
    expect(page.more).toBe(true);
  });

  it('refuses whoever may not make a quote, and anyone who is no person', async () => {
    for (const role of ['tele_caller_cc', 'accounts', 'inventory_manager', 'hr_admin'] as const) {
      const who = await createTestPrincipal(role, [E]);
      await expect(list(who), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    const voice = await createTestVoicePrincipal('executive', [E]);
    await expect(list(voice)).rejects.toMatchObject({ details: { reason: 'people_only' } });
  });
});
