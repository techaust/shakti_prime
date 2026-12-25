// What the quote and order scenario needs (docs/04-architecture-appendix/load-test.md §3): two
// catalogue items of the load test with a GST rate and a price on the shared Retail and Dealer
// lists, and for each converter a set of sized leads with the Retail tier and one dealer customer
// with the Dealer tier. Every write is a domain command. Every amount and rate here is a value of
// the load test, marked as such, never a client figure (PRICE-2, PRICE-4).
import type { Principal } from '../../../packages/contracts/src/index';
import {
  approvePriceList,
  assignOpportunity,
  createItem,
  createLead,
  createPriceList,
  executeCommand,
  executeQuery,
  getItem,
  istCalendarDate,
  listItems,
  listPriceLists,
  listPrices,
  listPriceTierOptions,
  readPriceSheet,
  recordSizing,
  setAccountTier,
  setPrice,
  setPumpCurve,
  setTaxRate,
} from '../../../packages/domain/src/index';
import { madeUpMobile, madeUpPerson } from '../lib/made-up';
import { actor, type LoadAuth } from './auth';
import { SEED_OPTIONS } from './options';
import { inTurns } from './people';
import type { ConverterFixture, LoadState } from './state';

/** The mark on every record of the load test a person can see. */
export const LOAD_MARK = '(load test)';
export const LOAD_CODE = 'LOAD-';

type Tier = 'retail' | 'dealer';

/**
 * The load pump's curve, a made-up one of a 5 HP submersible, and the site every sized lead has:
 * a borewell whose duty (about 56 m of head at 12,000 litres an hour) sits on that curve, so the
 * quote's pump check passes, as it does for a pump a person sizes and chooses on the screen.
 */
const PUMP_CURVE = [
  { flowLph: '3000', headM: '90' },
  { flowLph: '6000', headM: '80' },
  { flowLph: '9000', headM: '70' },
  { flowLph: '12000', headM: '60' },
  { flowLph: '15000', headM: '48' },
  { flowLph: '18000', headM: '33' },
];
const BOREWELL = {
  pumpType: 'submersible',
  drive: 'grid',
  pipeMaterial: 'hdpe',
  staticLevelM: 40,
  drawdownM: 10,
  deliveryHeightM: 2,
  pipeLengthM: 60,
  pipeInnerDiameterMm: 50,
  flowLph: 12_000,
} as const;

const ITEMS = [
  {
    key: 'pumpId',
    sku: `${LOAD_CODE}PUMP-5HP`,
    name: `Submersible pump 5 HP ${LOAD_MARK}`,
    category: 'pump',
    hsn: '84137010',
    unit: 'nos',
    specs: { hp: 5, kw: 3.7, phase: 'three', pumpType: 'submersible', outletMm: 65, maxHeadM: 90 },
    ratePct: '12.00',
    prices: { retail: '42000.00', dealer: '37500.00' },
  },
  {
    key: 'cableId',
    sku: `${LOAD_CODE}CABLE-4`,
    name: `Pump cable 4 sq mm ${LOAD_MARK}`,
    category: 'cable',
    hsn: '85444999',
    unit: 'metre',
    specs: {},
    ratePct: '18.00',
    prices: { retail: '95.00', dealer: '82.00' },
  },
] as const;

export interface FixtureDeps {
  operator: Principal;
  auth: LoadAuth;
  password: string;
  log: (line: string) => void;
}

const options = SEED_OPTIONS;

function read<T>(principal: Principal, name: string, query: Parameters<typeof executeQuery<T>>[2]) {
  return executeQuery(principal, {}, query, { name });
}

/** The live shared list of a tier, made and approved from today when there is none. */
async function liveList(deps: FixtureDeps, tier: Tier, today: string): Promise<string> {
  const lists = await read(deps.operator, 'loadSeed.priceLists', (ctx) => listPriceLists(ctx));
  const live = lists.find((l) => l.tierCode === tier && l.entityId === null && l.state === 'live');
  if (live) return live.id;
  const left = lists.find(
    (l) =>
      l.tierCode === tier &&
      l.entityId === null &&
      l.state === 'draft' &&
      l.effectiveFrom === today,
  );
  const draft =
    left ??
    (await executeCommand(
      deps.operator,
      {},
      createPriceList,
      { tierCode: tier, effectiveFrom: today },
      options,
    ));
  const sheet = await read(deps.operator, 'loadSeed.draft', (ctx) =>
    readPriceSheet(ctx, { priceListId: draft.id, limit: 1 }),
  );
  const seen = { notPriced: sheet.counts?.not_priced ?? 0, setByOthers: sheet.setByOthers ?? [] };
  await executeCommand(
    deps.operator,
    {},
    approvePriceList,
    { priceListId: draft.id, seen },
    options,
  );
  deps.log(`made the shared ${tier} price list, live from ${today}`);
  return draft.id;
}

/** What a list holds now, by item id. */
async function listedPrices(operator: Principal, priceListId: string) {
  const held = new Map<string, string | null>();
  let cursor: string | undefined;
  do {
    const page = await read(operator, 'loadSeed.prices', (ctx) =>
      listPrices(ctx, { priceListId, limit: 200, cursor }),
    );
    for (const row of page.items) held.set(row.itemId, row.price);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return held;
}

/** The load items, their GST rates and their prices on the shared Retail and Dealer lists. */
export async function prepareCatalogue(deps: FixtureDeps, state: LoadState): Promise<void> {
  const today = istCalendarDate(new Date());
  const found = await read(deps.operator, 'loadSeed.items', (ctx) =>
    listItems(ctx, { q: LOAD_CODE, includeArchived: true, limit: 200 }),
  );
  const ids: Record<string, string> = {};
  for (const item of ITEMS) {
    const existing = found.items.find((i) => i.sku === item.sku);
    if (existing !== undefined) {
      ids[item.key] = existing.id;
      continue;
    }
    const made = await executeCommand(
      deps.operator,
      {},
      createItem,
      {
        sku: item.sku,
        name: item.name,
        category: item.category,
        hsn: item.hsn,
        unit: item.unit,
        specs: item.specs,
      },
      options,
    );
    ids[item.key] = made.id;
    await executeCommand(
      deps.operator,
      {},
      setTaxRate,
      {
        itemId: made.id,
        ratePct: item.ratePct,
        effectiveFrom: today,
        sourceRef: `Load test rate ${LOAD_MARK}, not a client figure`,
      },
      options,
    );
    deps.log(`item ${item.sku} with its load test rate`);
  }
  // The pump's curve, set when it has none (a pump made by an earlier version of this seed).
  const pumpId = ids.pumpId ?? '';
  const pump = await read(deps.operator, 'loadSeed.pump', (ctx) =>
    getItem(ctx, { itemId: pumpId }),
  );
  if (pump.curve.length === 0) {
    await executeCommand(
      deps.operator,
      {},
      setPumpCurve,
      { itemId: pumpId, points: PUMP_CURVE, seen: { curve: [] } },
      options,
    );
  }
  for (const tier of ['retail', 'dealer'] as const) {
    const priceListId = await liveList(deps, tier, today);
    const held = await listedPrices(deps.operator, priceListId);
    for (const item of ITEMS) {
      const itemId = ids[item.key] ?? '';
      if (held.get(itemId) === item.prices[tier]) continue;
      await executeCommand(
        deps.operator,
        {},
        setPrice,
        {
          priceListId,
          itemId,
          price: item.prices[tier],
          reason: `Load test price ${LOAD_MARK}`,
          seen: { state: 'live', price: held.get(itemId) ?? null },
        },
        options,
      );
    }
  }
  state.items = { pumpId: ids.pumpId ?? '', cableId: ids.cableId ?? '' };
}

/**
 * Each converter's sized leads with the Retail tier, and one dealer customer with the Dealer tier,
 * made in the converter's own session (the lead is theirs, as the screens make it); the tiers are
 * set by the Executive, who holds `pricing.write`. A converter that has its fixture keeps it.
 */
export async function prepareConverters(
  deps: FixtureDeps,
  state: LoadState,
  sizedLeads: number,
): Promise<void> {
  const tiers = await read(deps.operator, 'loadSeed.tiers', (ctx) => listPriceTierOptions(ctx));
  const tierId = (code: Tier) => {
    const id = tiers.find((t) => t.code === code)?.id;
    if (id === undefined) throw new Error(`the price tier ${code} is not in use`);
    return id;
  };
  const converters = state.accounts.filter((a) => a.role === 'converter');
  const kept = new Map(state.converters.map((c) => [c.email, c]));
  const fixtures: ConverterFixture[] = [];

  const pumpId = state.items?.pumpId;
  if (pumpId === undefined) throw new Error('the load items are not made: run the catalogue first');

  await inTurns(converters, 2, async (account) => {
    const had = kept.get(account.email);
    const ready = had?.pumpId === pumpId ? had.opportunityIds : [];
    if (had !== undefined && ready.length >= sizedLeads) {
      fixtures.push(had);
      return;
    }
    const session = await deps.auth.signIn(account.email, deps.password);
    const converter = actor(session, account.email);
    const scope = { entityIds: [account.entityId] };
    // The pump chosen for the site, as the sizing screen records it; a lead sized against an
    // earlier pump is sized again.
    const size = (opportunityId: string) =>
      executeCommand(
        converter,
        scope,
        recordSizing,
        {
          entityId: account.entityId,
          opportunityId,
          sizing: { kind: 'pump', itemId: pumpId, inputs: BOREWELL },
        },
        options,
      );
    for (const opportunityId of had?.opportunityIds ?? []) {
      if (had?.pumpId !== pumpId) await size(opportunityId);
    }
    const opportunityIds = [...(had?.opportunityIds ?? [])];
    while (opportunityIds.length < sizedLeads) {
      const n = state.volume.nextNumber++;
      const person = madeUpPerson(n);
      const lead = await executeCommand(
        converter,
        scope,
        createLead,
        {
          entityId: account.entityId,
          pipelineKey: 'farmer_pumps',
          contact: { name: person.name, phone: madeUpMobile(n) },
          account: { type: 'farm' },
          site: { type: 'borewell', village: person.village, pin: person.pin },
          sourceCode: 'walk_in',
        },
        options,
      );
      await size(lead.id);
      await executeCommand(
        deps.operator,
        scope,
        setAccountTier,
        {
          entityId: account.entityId,
          accountId: lead.account.id,
          tierId: tierId('retail'),
          // A customer made just now has none.
          seen: { tierId: null },
        },
        options,
      );
      opportunityIds.push(lead.id);
    }
    let dealerAccountId = had?.dealerAccountId;
    if (dealerAccountId === undefined) {
      // A new dealer is the Executive's to make (it needs `sales.credit.write`); the lead is then
      // given to the converter, whose dealer it becomes, as a team lead hands one over.
      const n = state.volume.nextNumber++;
      const person = madeUpPerson(n);
      const dealer = await executeCommand(
        deps.operator,
        scope,
        createLead,
        {
          entityId: account.entityId,
          pipelineKey: 'dealer_wholesale',
          contact: { name: person.name, phone: madeUpMobile(n) },
          account: { type: 'dealer', name: `${person.name} Traders ${LOAD_MARK}` },
          sourceCode: 'walk_in',
        },
        options,
      );
      await executeCommand(
        deps.operator,
        scope,
        assignOpportunity,
        { entityId: account.entityId, opportunityId: dealer.id, ownerId: account.userId },
        options,
      );
      await executeCommand(
        deps.operator,
        scope,
        setAccountTier,
        {
          entityId: account.entityId,
          accountId: dealer.account.id,
          tierId: tierId('dealer'),
          seen: { tierId: null },
        },
        options,
      );
      dealerAccountId = dealer.account.id;
    }
    fixtures.push({
      email: account.email,
      entityId: account.entityId,
      pumpId,
      opportunityIds,
      dealerAccountId,
    });
    deps.log(`${account.email}: ${String(opportunityIds.length)} sized leads and a dealer`);
  });
  state.converters = fixtures;
}
