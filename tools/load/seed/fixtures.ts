// What the quote and order scenario needs (docs/04-architecture-appendix/load-test.md §3): two
// catalogue items of the load test with a GST rate and a price on the shared Retail and Dealer
// lists, and for each converter a set of sized leads with the Retail tier and one dealer customer
// with the Dealer tier. Every write is a domain command. Every amount and rate here is a value of
// the load test, marked as such, never a client figure (PRICE-2, PRICE-4).
import type { Principal } from '@shakti/contracts';
import {
  approvePriceList,
  createItem,
  createLead,
  createPriceList,
  executeCommand,
  executeQuery,
  istCalendarDate,
  listItems,
  listPriceLists,
  listPrices,
  listPriceTierOptions,
  recordSizing,
  setAccountTier,
  setPrice,
  setTaxRate,
} from '@shakti/domain';
import { madeUpMobile, madeUpPerson } from '../lib/made-up.js';
import { actor, type LoadAuth } from './auth';
import { inTurns, LOAD_CLIENT } from './people';
import type { ConverterFixture, LoadState } from './state';

/** The mark on every record of the load test a person can see. */
export const LOAD_MARK = '(load test)';
export const LOAD_CODE = 'LOAD-';

type Tier = 'retail' | 'dealer';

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

const options = { client: LOAD_CLIENT };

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
      l.tierCode === tier && l.entityId === null && l.state === 'draft' && l.effectiveFrom === today,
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
  await executeCommand(deps.operator, {}, approvePriceList, { priceListId: draft.id }, options);
  deps.log(`made the shared ${tier} price list, live from ${today}`);
  return draft.id;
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
  for (const tier of ['retail', 'dealer'] as const) {
    const priceListId = await liveList(deps, tier, today);
    const held = await read(deps.operator, 'loadSeed.prices', (ctx) =>
      listPrices(ctx, { priceListId, limit: 200, q: LOAD_CODE }),
    );
    for (const item of ITEMS) {
      const itemId = ids[item.key] ?? '';
      if (held.items.some((p) => p.itemId === itemId && p.price === item.prices[tier])) continue;
      await executeCommand(
        deps.operator,
        {},
        setPrice,
        { priceListId, itemId, price: item.prices[tier], reason: `Load test price ${LOAD_MARK}` },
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

  await inTurns(converters, 2, async (account) => {
    const had = kept.get(account.email);
    if (had !== undefined && had.opportunityIds.length >= sizedLeads) {
      fixtures.push(had);
      return;
    }
    const session = await deps.auth.signIn(account.email, deps.password);
    const converter = actor(session, account.email);
    const scope = { entityIds: [account.entityId] };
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
      await executeCommand(
        converter,
        scope,
        recordSizing,
        {
          entityId: account.entityId,
          opportunityId: lead.opportunityId,
          sizing: {
            kind: 'pump',
            itemId: null,
            inputs: {
              pumpType: 'submersible',
              drive: 'grid_ac',
              pipeMaterial: 'hdpe',
              staticLevelM: 40,
              drawdownM: 10,
              deliveryHeightM: 2,
              pipeLengthM: 60,
              pipeInnerDiameterMm: 50,
              flowLph: 12_000,
            },
          },
        },
        options,
      );
      await executeCommand(
        deps.operator,
        scope,
        setAccountTier,
        { entityId: account.entityId, accountId: lead.accountId, tierId: tierId('retail') },
        options,
      );
      opportunityIds.push(lead.opportunityId);
    }
    let dealerAccountId = had?.dealerAccountId;
    if (dealerAccountId === undefined) {
      const n = state.volume.nextNumber++;
      const person = madeUpPerson(n);
      const dealer = await executeCommand(
        converter,
        scope,
        createLead,
        {
          entityId: account.entityId,
          pipelineKey: 'dealer_wholesale',
          contact: { name: person.name, phone: madeUpMobile(n) },
          account: { type: 'dealer', name: `${person.name} Traders ${LOAD_MARK}` },
          site: { type: 'shop', village: person.village, pin: person.pin },
          sourceCode: 'walk_in',
        },
        options,
      );
      await executeCommand(
        deps.operator,
        scope,
        setAccountTier,
        { entityId: account.entityId, accountId: dealer.accountId, tierId: tierId('dealer') },
        options,
      );
      dealerAccountId = dealer.accountId;
    }
    fixtures.push({
      email: account.email,
      entityId: account.entityId,
      opportunityIds,
      dealerAccountId,
    });
    deps.log(`${account.email}: ${String(opportunityIds.length)} sized leads and a dealer`);
  });
  state.converters = fixtures;
}
