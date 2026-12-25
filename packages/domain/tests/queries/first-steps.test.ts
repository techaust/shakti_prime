import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type HomeFirstStepDto,
  type HomeFirstStepKind,
  type Principal,
  type RoleKey,
  type Segment,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testGstin,
  testPhone,
  tierId,
  makeEmptyDatabase,
} from '@shakti/db/testing';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveItem, createItem } from '../../src/commands/catalogue/items';
import { setPumpCurve } from '../../src/commands/catalogue/pump-curve';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { setCallerProfile, setPresence } from '../../src/commands/crm/caller-profiles';
import { createLead } from '../../src/commands/crm/create-lead';
import { handOverLead } from '../../src/commands/crm/hand-over-lead';
import { archiveIngestSource, setIngestSource } from '../../src/commands/crm/ingest-sources';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { checkIn } from '../../src/commands/hr/attendance';
import { createEmployee } from '../../src/commands/hr/employees';
import { requestLeave } from '../../src/commands/hr/leave';
import { setLeaveType, setShift } from '../../src/commands/hr/settings';
import { createHub } from '../../src/commands/inventory/hubs';
import { updateEntity } from '../../src/commands/org/update-entity';
import { approvePriceList, createPriceList } from '../../src/commands/pricing/price-lists';
import { setPrice } from '../../src/commands/pricing/set-price';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt } from '../../src/commands/procurement/receipts';
import { archiveVendor, createVendor } from '../../src/commands/procurement/vendors';
import { createQuote } from '../../src/commands/sales/create-quote';
import { setTarget } from '../../src/commands/sales/set-target';
import { setCompositeRule } from '../../src/commands/tax/set-composite-rule';
import { setTaxRate } from '../../src/commands/tax/set-tax-rate';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { findIngestSource } from '../../src/queries/crm/ingest-sources';
import { homeFirstSteps } from '../../src/queries/home/first-steps';
import { bankFacts } from '../../src/queries/org/bank-details';
import { companyPaperGaps } from '../../src/queries/org/paper-gaps';
import { readPriceSheet } from '../../src/queries/pricing/price-sheet';
import { previewQuote } from '../../src/queries/sales/quote-builder';
import { orderSeen, receivedSeen } from '../fixtures/seen';

// What Home calls missing against the commands it speaks for (docs/runs/phase7/fu-first-morning.md):
// before a step is taken its command is refused and the step stands; once it is taken the command
// goes through and the step is gone. On a database of its own that holds the seed alone, because
// items, hubs, vendors and GST rates belong to every company and the suites' shared database is
// never without them. The file is one story, in the order a company is set up; every rate, price
// and name in it is made up.

const E = 2;
const OTHER = 1;
const ALL = [1, 2, 3, 4];
const NOW = new Date();
const TODAY = istCalendarDate(NOW);
const cipher = envelopeCipher(localKeyProvider(randomBytes(32).toString('base64')));

const shared = { ...process.env };
let team: string;
let exec: Principal;
let gm: Principal;
let inventory: Principal;
let accounts: Principal;
let hr: Principal;
let teamLead: Principal;
let caller: Principal;
let converter: Principal;
const workers = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

async function person(
  roleKey: RoleKey,
  entityIds = [E],
  teamId?: string,
  name = `first ${roleKey}`,
) {
  const user = await createTestUser(
    entityIds.map((entityId) => ({
      entityId,
      roleKey,
      ...(teamId === undefined ? {} : { teamId }),
    })),
    { name },
  );
  return principalFor(roleKey, entityIds, {
    id: user.id,
    ...(teamId === undefined ? {} : { teamId }),
  });
}

beforeAll(async () => {
  await makeEmptyDatabase('first_steps');
  exec = await person('executive', ALL);
});

afterAll(async () => {
  await closeDb();
  Object.assign(process.env, shared);
});

const run = <T = { id: string }>(who: Principal, command: AnyCommand, input: unknown) =>
  asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox, fieldCipher: cipher }, input),
  ) as Promise<T>;

/** The reason a command is refused for, and undefined for one that goes through. */
const refusedFor = (who: Principal, command: AnyCommand, input: unknown) =>
  run(who, command, input).then(
    () => undefined,
    (e: unknown) => {
      const { code, details } = e as {
        code?: string;
        details?: { reason?: string; issues?: unknown };
      };
      // An input of the test's own that is wrong says nothing of the command.
      if (code === undefined || details?.issues !== undefined) throw e;
      return details?.reason ?? code;
    },
  );

/** A person as they act in one company, as Home reads them. */
const read = (who: Principal, entityId = E) =>
  asPrincipal({ ...who, entityIds: [entityId] }, (context) => homeFirstSteps(context, NOW));
const kinds = async (who: Principal, entityId = E): Promise<HomeFirstStepKind[]> =>
  (await read(who, entityId)).steps.map((s) => s.step);
async function step<K extends HomeFirstStepKind>(
  kind: K,
  who = exec,
  entityId = E,
): Promise<Extract<HomeFirstStepDto, { step: K }> | undefined> {
  return (await read(who, entityId)).steps.find(
    (s): s is Extract<HomeFirstStepDto, { step: K }> => s.step === kind,
  );
}

const PIPELINE_NO: Record<Segment, number> = {
  farmer_pumps: 1,
  residential_rooftop: 2,
  commercial_epc: 3,
  dealer_wholesale: 4,
};
/** A lead at Qualified whose customer buys at the tier. */
async function newLead(segment: Segment, tier: 'retail' | 'dealer' = 'retail') {
  const lead = await run<{ id: string; account: { id: string } }>(exec, createLead, {
    entityId: E,
    pipelineKey: segment,
    contact: { name: 'First customer', phone: testPhone() },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'First village' },
  });
  await asMigrator(
    (m) => m`update opportunities set stage_id = ${stageId(PIPELINE_NO[segment], 3)}
              where id = ${lead.id}`,
  );
  await run(exec, setAccountTier, {
    accountId: lead.account.id,
    entityId: E,
    tierId: tierId(tier),
    seen: { tierId: null },
  });
  return lead;
}
/** Approves a draft as somebody who has just read its page does. */
async function approve(priceListId: string) {
  const sheet = await asPrincipal(exec, (c) => readPriceSheet(c, { priceListId, limit: 1 }));
  const seen = { notPriced: sheet.counts?.not_priced ?? 0, setByOthers: sheet.setByOthers ?? [] };
  await run(exec, approvePriceList, { priceListId, seen });
}
const quoteOf = (opportunityId: string, itemId: string, worksContract = false) => ({
  entityId: E,
  opportunityId,
  lines: [{ itemId, qty: '1', worksContract }],
});

/** The same for a quote sent at the total its form shows, as a person makes one. */
async function refusedAsShown(quote: ReturnType<typeof quoteOf>) {
  const { totals } = await asPrincipal({ ...exec, entityIds: [E] }, (c) => previewQuote(c, quote));
  return refusedFor(exec, createQuote, { ...quote, seen: { grandTotal: totals.grandTotal } });
}

const ids = { pump: '', panel: '', old: '', hub: '', vendor: '' };
const purchase = (over: Record<string, unknown> = {}) => ({
  entityId: E,
  vendorId: ids.vendor === '' ? newId() : ids.vendor,
  deliverToWarehouseId: ids.hub === '' ? newId() : ids.hub,
  lines: [{ itemId: ids.panel, qty: '2', rate: '100' }],
  ...over,
});

describe('homeFirstSteps', () => {
  it('names everything on the first morning, in order, to the Executive alone', async () => {
    expect(await kinds(exec)).toEqual([
      'company_details',
      'gst_rates',
      'people',
      'items',
      'price_list',
      'hub',
      'vendor',
      'staff_list',
      'lead_sources',
    ]);
    expect(await step('people')).toMatchObject({ active: 0, invited: 0, withoutTeam: 0 });
    expect((await read(exec)).onStaffList).toBeNull();
  });

  it('is refused to an agent and over several companies at once', async () => {
    for (const who of [workers, principalFor('agent:chief', [E])]) {
      await expect(asPrincipal(who, (c) => homeFirstSteps(c, NOW))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(asPrincipal(exec, (c) => homeFirstSteps(c, NOW))).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('people: until somebody can sign in, with the team their work asks for', async () => {
    const invited = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }], {
      status: 'invited',
      name: 'First Converter',
    });
    expect(await step('people')).toMatchObject({ active: 0, invited: 1, withoutTeam: 1 });
    // Nobody of the other company was invited to it.
    expect(await step('people', exec, OTHER)).toMatchObject({ invited: 0 });
    const lead = await newLead('commercial_epc');
    const assign = { opportunityId: lead.id, entityId: E, ownerId: invited.id };
    expect(await refusedFor(exec, assignOpportunity, assign)).toBe('assignee_not_eligible');

    const target = {
      entityId: E,
      scope: 'caller',
      subjectId: invited.id,
      metric: 'calls',
      period: 'day',
      startsOn: TODAY,
      value: 10,
    };
    await asMigrator((m) => m`update users set status = 'active' where id = ${invited.id}`);
    expect(await refusedFor(exec, assignOpportunity, assign)).toBeUndefined();
    expect(await step('people')).toMatchObject({ active: 1, withoutTeam: 1 });
    expect(await refusedFor(exec, setTarget, target)).toBe('target_caller_no_team');

    team = await createTestTeam(E, 'first team');
    await run(exec, setUserRoles, {
      userId: invited.id,
      entityRoles: [{ entityId: E, roleKey: 'tele_caller_lc', teamId: team }],
    });
    expect(await refusedFor(exec, setTarget, target)).toBeUndefined();
    expect(await step('people')).toBeUndefined();
    converter = principalFor('tele_caller_lc', [E], { id: invited.id, teamId: team });

    gm = await person('general_manager');
    inventory = await person('inventory_manager', ALL);
    accounts = await person('accounts', ALL);
    hr = await person('hr_admin', ALL);
    teamLead = await person('sales_team_lead', [E], team, 'First Team Lead');
    caller = await person('tele_caller_cc', [E], team);
    // A Store Manager may do without a team, and is not counted.
    await person('store_manager');
    expect(await step('people')).toBeUndefined();
  });

  it('tells each role what its work waits for, and nobody what is not theirs', async () => {
    expect(await kinds(gm)).toEqual(['gst_rates', 'items', 'price_list', 'converter']);
    expect(await kinds(teamLead)).toEqual(['gst_rates', 'items', 'price_list', 'converter']);
    expect(await kinds(converter)).toEqual(['gst_rates', 'items', 'price_list']);
    expect(await kinds(inventory)).toEqual(['gst_rates', 'items', 'hub', 'vendor']);
    expect(await kinds(accounts)).toEqual(['company_details', 'gst_rates']);
    expect(await kinds(hr)).toEqual(['staff_list']);
    expect(await kinds(caller)).toEqual([]);
    for (const role of ['field_engineer', 'project_manager'] as const) {
      expect(await kinds(principalFor(role, [E]))).toEqual([]);
    }
  });

  it('company details: what a quote of the company would be printed without', async () => {
    const gaps = async () => (await asPrincipal(exec, (c) => companyPaperGaps(c, E))).missing;
    expect(await step('company_details')).toMatchObject({ missing: ['address', 'gstin', 'bank'] });
    expect(await gaps()).toEqual(['address', 'gstin', 'bank']);
    await run(exec, updateEntity, {
      entityId: E,
      addressLine1: '1 Station Road',
      city: 'Jaipur',
      pin: '302001',
      gstin: testGstin('08').gstin,
    });
    expect(await step('company_details')).toMatchObject({ missing: ['bank'] });
    await run(exec, updateEntity, {
      entityId: E,
      bankDetails: {
        bankName: 'First Bank',
        accountNumber: '100200300',
        ifsc: 'ABCD0123456',
        branch: 'Main Road',
      },
      seen: bankFacts(null),
    });
    expect(await gaps()).toEqual([]);
    expect(await step('company_details')).toBeUndefined();
    expect(await step('company_details', exec, OTHER)).toBeDefined();
  });

  it('items: until one is on sale', async () => {
    const old = await run(exec, createItem, {
      sku: 'OLD-1',
      name: 'An item no longer sold',
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: {},
    });
    expect(await step('items')).toBeUndefined();
    await run(exec, archiveItem, { itemId: old.id });
    ids.old = old.id;
    expect(await step('items')).toBeDefined();

    ids.panel = (
      await run(exec, createItem, {
        sku: 'PANEL-1',
        name: 'First panel',
        category: 'solar_module',
        hsn: '85414300',
        unit: 'nos',
        specs: { wp: 550 },
      })
    ).id;
    expect(await step('items')).toBeUndefined();
    expect(await step('pump_curve')).toBeUndefined();
    expect(await step('gst_rates')).toMatchObject({ items: 1, withoutRate: 1, anyRate: false });
  });

  it('price list: until one prices something today, and for every tier given to a customer', async () => {
    const lead = await newLead('commercial_epc');
    const quote = quoteOf(lead.id, ids.panel);
    expect(await step('price_list')).toMatchObject({
      inUse: false,
      drafts: 0,
      tiersWithout: ['Retail price'],
    });
    expect(await refusedFor(exec, createQuote, quote)).toBe('quote_price_list_missing');

    const list = await run(exec, createPriceList, { tierCode: 'retail', effectiveFrom: TODAY });
    expect(await step('price_list')).toMatchObject({ inUse: false, drafts: 1 });
    expect(await refusedFor(exec, createQuote, quote)).toBe('quote_price_list_missing');
    await approve(list.id);
    // A list in use that prices nothing sells nothing.
    expect(await step('price_list')).toMatchObject({ inUse: false, tiersWithout: [] });
    expect(await refusedFor(exec, createQuote, quote)).toBe('quote_price_missing');
    await run(exec, setPrice, {
      priceListId: list.id,
      itemId: ids.panel,
      price: '9000.00',
      reason: 'First price',
      seen: { state: 'live', price: null },
    });
    expect(await step('price_list')).toBeUndefined();
    // The list is the group's, so it is in use in every company.
    expect(await step('price_list', exec, OTHER)).toBeUndefined();

    const dealer = await newLead('dealer_wholesale', 'dealer');
    expect(await step('price_list')).toMatchObject({
      inUse: true,
      tiersWithout: ['Dealer price'],
    });
    expect(await step('price_list', exec, OTHER)).toBeUndefined();
    expect(await refusedFor(exec, createQuote, quoteOf(dealer.id, ids.panel))).toBe(
      'quote_price_list_missing',
    );
    const dealers = await run(exec, createPriceList, {
      tierCode: 'dealer',
      entityId: E,
      effectiveFrom: TODAY,
    });
    await run(exec, setPrice, {
      priceListId: dealers.id,
      itemId: ids.panel,
      price: '8000.00',
      reason: 'First price',
      seen: { state: 'draft', price: null },
    });
    await approve(dealers.id);
    expect(await step('price_list')).toBeUndefined();
  });

  it('GST rates: until every item on sale has one, and works contracts their split', async () => {
    const lead = await newLead('commercial_epc');
    const quote = quoteOf(lead.id, ids.panel);
    expect(await refusedFor(exec, createQuote, quote)).toBe('tax_rate_missing');
    const rate = { ratePct: '12.00', effectiveFrom: TODAY };
    await run(exec, setTaxRate, { ...rate, hsn: '85414300' });
    expect(await step('gst_rates')).toMatchObject({
      withoutRate: 0,
      anyRate: true,
      noSplit: ['commercial_epc', 'residential_rooftop'],
    });
    expect(await refusedFor(exec, createQuote, quoteOf(lead.id, ids.old))).toBe(
      'quote_item_missing',
    );
    expect(await refusedAsShown(quote)).toBeUndefined();
    // No purchase waits for a split, so whoever buys is told of none.
    expect(await step('gst_rates', inventory)).toBeUndefined();
    expect(await step('gst_rates', accounts)).toBeDefined();

    const works = quoteOf((await newLead('commercial_epc')).id, ids.panel, true);
    expect(await refusedFor(exec, createQuote, works)).toBe('composite_rule_missing');
    const split = {
      goodsSharePct: '60.00',
      servicesSharePct: '40.00',
      goodsRatePct: '12.00',
      servicesRatePct: '18.00',
      effectiveFrom: TODAY,
    };
    await run(exec, setCompositeRule, { ...split, segment: 'commercial_epc' });
    expect(await refusedAsShown(works)).toBeUndefined();
    expect(await step('gst_rates')).toMatchObject({ noSplit: ['residential_rooftop'] });
    await run(exec, setCompositeRule, { ...split, segment: 'residential_rooftop' });
    expect(await step('gst_rates')).toBeUndefined();

    ids.pump = (
      await run(exec, createItem, {
        sku: 'PUMP-1',
        name: 'First pump',
        category: 'pump',
        hsn: '84137010',
        unit: 'nos',
        specs: {
          hp: 7.5,
          kw: 5.5,
          phase: 'three',
          pumpType: 'submersible',
          outletMm: 50,
          maxHeadM: 50,
        },
      })
    ).id;
    expect(await step('gst_rates')).toMatchObject({ items: 2, withoutRate: 1, noSplit: [] });
    // A rate that begins tomorrow is none today.
    const tomorrow = istCalendarDate(new Date(NOW.getTime() + 86_400_000));
    await run(exec, setTaxRate, { ratePct: '18.00', effectiveFrom: tomorrow, itemId: ids.pump });
    expect(await step('gst_rates')).toMatchObject({ withoutRate: 1 });
    await run(exec, setTaxRate, { ...rate, itemId: ids.pump, lastDay: TODAY });
    expect(await step('gst_rates')).toBeUndefined();
  });

  it('a pump’s curve: until one pump on sale has one', async () => {
    const [list] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from price_lists where tier_id = ${tierId('retail')}`,
    );
    await run(exec, setPrice, {
      priceListId: list?.id,
      itemId: ids.pump,
      price: '42000.00',
      reason: 'First price',
      seen: { state: 'live', price: null },
    });
    expect(await step('pump_curve')).toEqual({ step: 'pump_curve', pumps: 1, itemId: ids.pump });
    expect(await step('pump_curve', converter)).toBeDefined();
    const lead = await newLead('farmer_pumps');
    const size = {
      entityId: E,
      opportunityId: lead.id,
      sizing: {
        kind: 'pump',
        itemId: ids.pump,
        inputs: {
          pumpType: 'submersible',
          drive: 'solar',
          pipeMaterial: 'hdpe',
          staticLevelM: 30,
          drawdownM: 5,
          deliveryHeightM: 2,
          pipeLengthM: 50,
          pipeInnerDiameterMm: 50,
          flowLph: 18_000,
        },
      },
    };
    const quote = quoteOf(lead.id, ids.pump);
    await run(exec, recordSizing, size);
    expect(await refusedFor(exec, createQuote, quote)).toBe('sizing_incomplete');
    await run(exec, setPumpCurve, {
      itemId: ids.pump,
      points: [
        { flowLph: '16000', headM: '50' },
        { flowLph: '20000', headM: '30' },
      ],
      seen: { curve: [] },
    });
    expect(await step('pump_curve')).toBeUndefined();
    await run(exec, recordSizing, size);
    expect(await refusedAsShown(quote)).toBeUndefined();
  });

  it('a hub and a vendor: until a purchase order can be made and its goods received', async () => {
    expect(await step('hub', inventory)).toBeDefined();
    expect(await step('vendor', inventory)).toBeDefined();
    expect(await refusedFor(inventory, createPurchaseOrder, purchase())).toBe('vendor_missing');
    const vendor = { name: 'First Vendor', stateCode: '08' };
    const gone = await run(inventory, createVendor, vendor);
    await run(inventory, archiveVendor, { vendorId: gone.id });
    expect(await step('vendor')).toBeDefined();
    expect(await refusedFor(inventory, createPurchaseOrder, purchase({ vendorId: gone.id }))).toBe(
      'purchase_order_vendor_inactive',
    );
    ids.vendor = (await run(inventory, createVendor, vendor)).id;
    expect(await step('vendor')).toBeUndefined();

    expect(await refusedFor(inventory, createPurchaseOrder, purchase())).toBe(
      'purchase_order_hub_unusable',
    );
    const road = await run(exec, createHub, { code: 'ROAD', name: 'On the road', kind: 'transit' });
    expect(await step('hub')).toBeDefined();
    expect(
      await refusedFor(inventory, createPurchaseOrder, purchase({ deliverToWarehouseId: road.id })),
    ).toBe('purchase_order_hub_unusable');
    const hub = await run<{ id: string; bins: { id: string; kind: string }[] }>(exec, createHub, {
      code: 'HUB1',
      name: 'First hub',
      kind: 'godown',
      address: '1 Godown Road',
      stateCode: '08',
      pinCode: '302001',
    });
    ids.hub = hub.id;
    expect(await step('hub')).toBeUndefined();
    expect(
      await refusedFor(
        inventory,
        createPurchaseOrder,
        purchase({ lines: [{ itemId: ids.old, qty: '2' }] }),
      ),
    ).toBe('purchase_order_item_unusable');
    const order = await run(inventory, createPurchaseOrder, purchase());
    await run(exec, approvePurchaseOrder, await orderSeen(exec, order.id));
    await run(inventory, sendPurchaseOrder, { purchaseOrderId: order.id, via: 'by_hand' });
    const [line] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from po_lines where po_id = ${order.id}`,
    );
    expect(
      await refusedFor(inventory, postGoodsReceipt, {
        purchaseOrderId: order.id,
        seen: await receivedSeen(order.id),
        lines: [{ poLineId: line?.id, qty: '2' }],
      }),
    ).toBeUndefined();
  });

  it('the staff list: a shift, a kind of leave and a person', async () => {
    expect(await step('staff_list')).toMatchObject({ missing: ['shift', 'leave_type', 'person'] });
    expect((await read(converter)).onStaffList).toBe(false);
    const selfie = newId();
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'test', ${`first/${selfie}`}, 'photo.jpg',
                       'image/jpeg', 1, ${'b'.repeat(64)}, 'ready', ${converter.id})`,
    );
    const comingIn = {
      id: newId(),
      entityId: E,
      type: 'office_in',
      at: new Date().toISOString(),
      geo: { lat: 26.5, lng: 75.5, accuracyM: 12 },
      selfieFileId: selfie,
    };
    expect(await refusedFor(converter, checkIn, comingIn)).toBe('own_employee_missing');

    const shift = {
      entityId: E,
      name: 'First shift',
      startTime: '09:30',
      endTime: '18:30',
      lunchMinutes: 30,
      graceMinutes: 10,
      weeklyOffDays: [7],
    };
    const employee = {
      entityId: E,
      userId: converter.id,
      name: 'First Person',
      joinedOn: TODAY,
    };
    expect(await refusedFor(hr, createEmployee, { ...employee, shiftId: newId() })).toBe(
      'employee_shift_missing',
    );
    const { id: shiftId } = await run(hr, setShift, shift);
    expect(await step('staff_list', hr)).toMatchObject({ missing: ['leave_type', 'person'] });
    // A shift of one company alone is none in another.
    expect(await step('staff_list', hr, OTHER)).toMatchObject({
      missing: ['shift', 'leave_type', 'person'],
    });
    const { id: employeeId } = await run(hr, createEmployee, { ...employee, shiftId });
    expect(await step('staff_list')).toMatchObject({ missing: ['leave_type'] });
    expect((await read(converter)).onStaffList).toBe(true);
    expect((await read(caller)).onStaffList).toBe(false);
    expect(await refusedFor(converter, checkIn, comingIn)).toBeUndefined();

    const day = istCalendarDate(new Date(NOW.getTime() + 86_400_000));
    const later = istCalendarDate(new Date(NOW.getTime() + 3 * 86_400_000));
    const asking = { employeeId, fromDate: day, toDate: later };
    expect(await refusedFor(converter, requestLeave, { ...asking, leaveTypeId: newId() })).toBe(
      'leave_type_missing',
    );
    const kind = await run(hr, setLeaveType, {
      entityId: null,
      name: 'First leave',
      daysPerYear: 6,
      carriesForward: false,
      paid: true,
    });
    expect(await step('staff_list')).toBeUndefined();
    expect(
      await refusedFor(converter, requestLeave, { ...asking, leaveTypeId: kind.id }),
    ).toBeUndefined();
  });

  it('who takes qualified leads: both switches, and whom a lead then reaches', async () => {
    const handOver = async () => {
      const lead = await run(caller, createLead, {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'First handover', phone: testPhone() },
        account: { type: 'farm' },
        site: { type: 'borewell', village: 'First village' },
      });
      const [at] = await asMigrator(
        (m) => m<{ stage: string; now: Date }[]>`
          select stage_id as stage, clock_timestamp() as now from opportunities where id = ${lead.id}`,
      );
      return (
        await run<{ ownerId: string | null }>(workers, handOverLead, {
          entityId: E,
          opportunityId: lead.id,
          eventId: newId(),
          stageId: at?.stage,
          eventAt: at?.now.toISOString(),
          cursor: null,
        })
      ).ownerId;
    };
    const present = (who: Principal, presence: 'present' | 'away') =>
      run(who, setPresence, { entityId: E, presence });
    const settle = (isConverter: boolean) =>
      run(teamLead, setCallerProfile, {
        entityId: E,
        userId: converter.id,
        isConverter,
        maxOpen: null,
        languages: [],
        segments: [],
      });

    expect(await step('converter')).toEqual({ step: 'converter', off: [] });
    expect((await read(converter)).ownLeads).toEqual({ off: true, notSet: true });
    expect(await handOver()).toBe(teamLead.id);

    await present(converter, 'present');
    expect((await read(converter)).ownLeads).toEqual({ off: false, notSet: true });
    expect(await step('converter')).toBeDefined();
    expect(await handOver()).toBe(teamLead.id);

    await settle(true);
    expect((await read(converter)).ownLeads).toBeNull();
    for (const who of [exec, gm, teamLead]) expect(await step('converter', who)).toBeUndefined();
    expect(await handOver()).toBe(converter.id);

    // Set but away: the team lead, whom the leads then go to, reads whose switch is off.
    await present(converter, 'away');
    expect((await read(converter)).ownLeads).toEqual({ off: true, notSet: false });
    expect(await step('converter', teamLead)).toEqual({
      step: 'converter',
      off: ['First Converter'],
    });
    expect(await step('converter')).toBeUndefined();
    expect(await handOver()).toBe(teamLead.id);

    // A caller has the one switch.
    expect((await read(caller)).ownLeads).toEqual({ off: true, notSet: false });
    await present(caller, 'present');
    expect((await read(caller)).ownLeads).toBeNull();
    expect((await read(gm)).ownLeads).toBeNull();
  });

  it('where leads come from: a form or a number of the company’s own', async () => {
    const found = () =>
      asPrincipal({ ...workers, entityIds: [] }, (c) =>
        findIngestSource(c, 'google_leadform', '4401'),
      );
    expect(await step('lead_sources')).toBeDefined();
    expect(await found()).toBeUndefined();
    const source = await run(exec, setIngestSource, {
      entityId: E,
      provider: 'google_leadform',
      externalId: '4401',
      name: 'First form',
      pipelineId: PIPELINE_SEED[0]?.id,
      fieldMap: {},
      consent: null,
    });
    expect(await step('lead_sources')).toBeUndefined();
    expect(await step('lead_sources', exec, OTHER)).toBeDefined();
    expect(await found()).toMatchObject({ entityId: E });
    await run(exec, archiveIngestSource, { entityId: E, sourceId: source.id });
    expect(await step('lead_sources')).toBeDefined();
    expect(await found()).toBeUndefined();
  });
});
