import {
  INVENTORY_HOME_FIGURES,
  newId,
  PLATFORM_ONLY_PERMISSIONS,
  PURCHASE_ORDER_REPORT_VIEWS,
  PURCHASE_WORK_VIEWS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  AGENT_MATRIX,
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestUser,
  forbiddenFields,
  isPersonOwn,
  principalFor,
  RESTRICTED_FIELD_KEYS,
  sweepPrincipals,
  type SweepPrincipal,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import {
  recordStockCount,
  startStockCount,
  submitStockCount,
} from '../../src/commands/inventory/counts';
import { postStockCount } from '../../src/commands/inventory/counts-post';
import {
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import {
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
} from '../../src/commands/inventory/returns';
import { adjustStock, transferStock } from '../../src/commands/inventory/stock';
import { logSurplus } from '../../src/commands/inventory/surplus';
import {
  raiseWarrantyClaim,
  raiseWarrantyRma,
  replaceWarranty,
  settleWarrantyClaim,
} from '../../src/commands/inventory/warranty';
import { recordStockValuation } from '../../src/commands/finance/stock-valuation';
import { readMonthStockValue } from '../../src/queries/finance/stock-valuation';
import { notifyEvent } from '../../src/commands/notifications/notify';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
} from '../../src/commands/procurement/orders';
import { recordVendorQuote } from '../../src/commands/procurement/quotes';
import { setReorderRule } from '../../src/commands/procurement/reorder';
import * as financeValuation from '../../src/queries/finance/stock-valuation';
import * as availability from '../../src/queries/inventory/availability';
import * as claimWork from '../../src/queries/inventory/claim-work';
import * as countWork from '../../src/queries/inventory/count-work';
import * as counts from '../../src/queries/inventory/counts';
import * as dispatchGates from '../../src/queries/inventory/dispatch-gates';
import * as dispatchHolds from '../../src/queries/inventory/dispatch-holds';
import * as dispatchPrint from '../../src/queries/inventory/dispatch-print';
import * as dispatch from '../../src/queries/inventory/dispatch';
import * as dispatchWork from '../../src/queries/inventory/dispatch-work';
import * as home from '../../src/queries/inventory/home';
import * as itemOrders from '../../src/queries/inventory/item-orders';
import * as hubs from '../../src/queries/inventory/hubs';
import * as jobDispatches from '../../src/queries/inventory/job-dispatches';
import * as labels from '../../src/queries/inventory/labels';
import * as leftovers from '../../src/queries/inventory/leftovers';
import * as reports from '../../src/queries/inventory/reports';
import * as reservations from '../../src/queries/inventory/reservations';
import * as returnWork from '../../src/queries/inventory/return-work';
import * as returns from '../../src/queries/inventory/returns';
import * as serialSearch from '../../src/queries/inventory/serial-search';
import * as stock from '../../src/queries/inventory/stock';
import * as stockLists from '../../src/queries/inventory/stock-lists';
import * as warranty from '../../src/queries/inventory/warranty';
import * as orders from '../../src/queries/procurement/order-queries';
// vs-buying: the lists of work, an order's worth and arrivals, and vendors with what is open.
import * as purchaseArrivals from '../../src/queries/procurement/purchase-arrivals';
import * as purchaseWork from '../../src/queries/procurement/purchase-work';
import * as purchaseWorth from '../../src/queries/procurement/purchase-worth';
import * as vendorWork from '../../src/queries/procurement/vendor-work';
import * as vendorQueries from '../../src/queries/procurement/vendor-queries';
import * as vendorRead from '../../src/queries/procurement/vendor-read';
import { readArrivalRecord } from '../../src/queries/projects/field-records';
import { readStockValuationReport } from '../../src/queries/reports/stock-valuation';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import { countSeen, orderSeen, returnSeen } from '../fixtures/seen';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  confirmedOrder,
  dispatchLinesOf,
  draftDispatch,
  completeDispatch,
  freshItem,
  gain,
  photo,
  receivedOrder,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

/** The closed month this file checks the stock value of, far before any other file's. */
const CHECKED_MONTH = '1994-03';
const removeCheck = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from stock_valuation_checks where entity_id = ${E} and month_end = '1994-03-31'`;
    }),
  );

afterAll(async () => {
  await removeCheck();
  await closeDb();
});

/**
 * G3's Phase 3 isolation sweep, by sentinel (docs/runs/phase3/g3-phase3-exit.md point 1): figures
 * no other fixture uses (a supplier quote's rate, a receipt rate, a moving average, a replacement's
 * cost, a supplier's credit and a transfer's value) go through each Phase 3 flow once; then no
 * answer of a Phase 3 query or command reaches a caller without the grant with any of them, and
 * no event, audit value or notice the flows wrote holds one. The rows, columns, views and definers
 * are swept on Postgres in packages/db/tests/security/phase3-isolation.test.ts; the routes and
 * exports in apps/web/tests/phase3-isolation.test.ts. Last, every Phase 3 command is closed to
 * every agent.
 */

const E = 2;
let w: ReturnsWorld;
let store: Principal;
let started: string;

// The figures, in rupees, chosen so that no other fixture writes them. Each is test data.
const QUOTE_RATE = '3907.53';
const RECEIPT_RATE = '4817.29';
const GAIN_COST = '6203.11';
const REPLACEMENT_COST = '7314.67';
const CREDIT = '5129.83';

/** The run's own records, for the queries' inputs and the scans. */
const ids = {
  pump: '',
  tracked: '',
  quote: '',
  po: '',
  receipt: '',
  order: '',
  delivery: '',
  transfer: '',
  customerReturn: '',
  supplierReturn: '',
  openReturn: '',
  count: '',
  openCount: '',
  claim: '',
  failedSerial: '',
  replacementSerial: '',
  replacementNo: '',
  challan: '',
  vendorContact: '',
  project: '',
  scanDispatch: '',
  scanLine: '',
  scanSerialNo: '',
  heldOrder: '',
  mailedPo: '',
  lapsing: '',
  held: '',
};

/** The answers of the flows' commands, by the person who ran each. */
const answers: { by: Principal; command: string; answer: unknown }[] = [];

async function act<T = Record<string, unknown>>(
  by: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  const answer = await run<T>(by, command, input);
  answers.push({ by, command: command.name, answer });
  return answer;
}

/** The written forms a figure may take in an answer: as stored, to the paisa, and grouped. */
function textsOf(value: string): string[] {
  const n = Number(value);
  // Whole and small numbers are too common to stand for one figure.
  if (!Number.isFinite(n) || Math.abs(n) < 100 || Number.isInteger(n)) return [];
  const stored = value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  const grouped = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
  return [...new Set([stored, n.toFixed(2), (Math.trunc(n * 100) / 100).toFixed(2), grouped])];
}

/** The sentinel texts: supplier rates, and costs that are not also a rate. */
let rateTexts: string[] = [];
let costTexts: string[] = [];

/**
 * The sweep's principals, each voice session as `voiceSessionPrincipal` builds it for its person
 * (without either cost permission, SECURITY §3.4), where `sweepPrincipals` keeps the person's grants.
 */
let sweep: SweepPrincipal[] | undefined;
function sessions(): SweepPrincipal[] {
  // Built once, so a record made for one of them (the project's owner) is theirs in every test.
  sweep ??= sweepPrincipals(E).map(({ label, principal }) => {
    if (principal.kind !== 'voice_session') return { label, principal };
    const session = voiceSessionPrincipal(
      { ...principal, kind: 'user' },
      principal.voiceSessionId ?? newId(),
      [E],
    );
    if (session === undefined) throw new Error(`no voice session for ${label}`);
    return { label, principal: session };
  });
  return sweep;
}

/** Whether the principal holds the grant: an agent or the workers principal never reads by it. */
const holds = (principal: Principal, key: PermissionKey): boolean =>
  (isPersonOwn(principal) || principal.kind === 'voice_session') &&
  principal.permissions.some((g) => g.key === key);

/** The texts a principal may not read: the rates without the rate grant, the costs without the cost one. */
function forbiddenFor(principal: Principal): string[] {
  return [
    ...(holds(principal, 'procurement.rate.read') ? [] : rateTexts),
    ...(holds(principal, 'finance.cost.read') ? [] : costTexts),
  ];
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const checker = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302044');
  const quarantine = newId();
  const surplus = newId();
  const vendor = newId();
  const otherReceiving = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
        (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id}),
        (${otherReceiving}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id})`;
      await tx`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`Sweep vendor ${f.tag}`}, '08', ${exec.id})`;
    }),
  );
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker, vendor };
  const [clock] = await asMigrator((m) => m<{ t: string }[]>`select now()::text as t`);
  started = clock?.t ?? '';

  ids.pump = await freshItem(w);
  ids.tracked = await freshItem(w, true);
  await asMigrator(
    (m) => m`insert into item_vendors (id, item_id, vendor_id, is_preferred, created_by)
      values (${newId()}, ${ids.pump}, ${vendor}, true, ${exec.id})`,
  );

  // A supplier's quote, a receipt at its rate, and stock gained at a cost of its own.
  // Valid from today in India for a week: a quote valid for the UTC day alone has already ended
  // once India's day has turned (after 18:30 UTC).
  const today = todayIst();
  const weekOn = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  ids.quote = (
    await act<{ id: string }>(manager, recordVendorQuote, {
      vendorId: vendor,
      itemId: ids.pump,
      entityId: E,
      rate: QUOTE_RATE,
      validFrom: today,
      validUntil: weekOn,
    })
  ).id;
  const received = await receivedOrder(w, [{ itemId: ids.pump, qty: '3', rate: RECEIPT_RATE }]);
  ids.po = received.poId;
  ids.receipt = received.receiptId;
  await gain(w, s.binA, ids.pump, '1', GAIN_COST);

  // An adjustment and a transfer between bins.
  await act(manager, adjustStock, {
    entityId: E,
    itemId: ids.pump,
    binId: s.binA,
    adjustment: 'gain',
    qty: '1',
    note: 'Found in the yard',
  });
  await act(manager, transferStock, {
    entityId: E,
    itemId: ids.pump,
    fromBinId: s.binA,
    toBinId: s.binB,
    qty: '1',
  });

  // An order reserved, picked and delivered; part of it back from the customer.
  const order = await confirmedOrder(w, [{ itemId: ids.pump, qty: '1', total: '1000.00' }]);
  ids.order = order.orderId;
  ids.delivery = await draftDispatch(w, order.orderId);
  await completeDispatch(w, ids.delivery);
  const [deliveryLine] = await dispatchLinesOf(ids.delivery);
  ids.customerReturn = (
    await act<{ returnId: string }>(manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId: ids.delivery,
      reason: 'Customer sent back the extra',
      lines: [{ sourceLineId: deliveryLine?.id, qty: '1' }],
    })
  ).returnId;
  await act(manager, receiveReturn, await returnSeen(manager, E, ids.customerReturn));
  const [returnLine] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from stock_return_lines where return_id = ${ids.customerReturn}`,
  );
  await act(manager, disposeReturn, {
    entityId: E,
    returnId: ids.customerReturn,
    lineId: returnLine?.id,
    decision: 'storage',
    qty: '1',
    binId: s.binB,
  });

  // A unit back to the supplier.
  ids.supplierReturn = (
    await act<{ returnId: string }>(manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: ids.receipt,
      reason: 'Wrong rating supplied',
      lines: [{ sourceLineId: received.receiptLines[ids.pump], qty: '1' }],
    })
  ).returnId;
  await act(manager, sendReturn, await returnSeen(manager, E, ids.supplierReturn));

  // A return still to receive, of an item another order waits for.
  const waited = await freshItem(w);
  await gain(w, s.binA, waited, '1', GAIN_COST);
  const sold = await confirmedOrder(w, [{ itemId: waited, qty: '1', total: '1000.00' }]);
  const soldDispatch = await draftDispatch(w, sold.orderId);
  await completeDispatch(w, soldDispatch);
  await confirmedOrder(w, [{ itemId: waited, qty: '1', total: '1000.00' }]);
  const [soldLine] = await dispatchLinesOf(soldDispatch);
  ids.openReturn = (
    await act<{ returnId: string }>(manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId: soldDispatch,
      reason: 'The customer has one already',
      lines: [{ sourceLineId: soldLine?.id, qty: '1' }],
    })
  ).returnId;

  // A transfer to the other hub, valued at the moving average.
  ids.transfer = (
    await act<{ dispatchId: string }>(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: ids.pump, qty: '1.000' }],
    })
  ).dispatchId;
  const [transferLine] = await dispatchLinesOf(ids.transfer);
  await act(manager, pickDispatch, {
    entityId: E,
    dispatchId: ids.transfer,
    lineId: transferLine?.id,
    qty: '1.000',
  });
  await act(manager, readyDispatch, { entityId: E, dispatchId: ids.transfer });
  const [challan] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from delivery_challans where dispatch_id = ${ids.transfer}`,
  );
  ids.challan = challan?.id ?? newId();
  await act(manager, departDispatch, { entityId: E, dispatchId: ids.transfer });
  await act(manager, deliverDispatch, {
    entityId: E,
    dispatchId: ids.transfer,
    arrivalPhotoFileId: await photo(manager, E),
  });

  // A count of the pump at the hub, one more found in the first bin, posted.
  ids.count = (
    await act<{ id: string }>(manager, startStockCount, {
      entityId: E,
      hubId: s.hub,
      scope: 'items',
      itemIds: [ids.pump],
    })
  ).id;
  const lines = await asMigrator(
    (m) => m<{ binId: string; expected: string }[]>`
      select bin_id as "binId", expected_qty::text as expected from stock_count_lines
       where count_id = ${ids.count} order by bin_id`,
  );
  for (const line of lines) {
    const counted = Number(line.expected) + (line.binId === s.binA ? 1 : 0);
    await act(store, recordStockCount, {
      countId: ids.count,
      binId: line.binId,
      itemId: ids.pump,
      qty: counted.toFixed(3),
    });
  }
  await act(store, submitStockCount, { countId: ids.count });
  await act(manager, postStockCount, {
    ...(await countSeen(manager, ids.count)),
    note: 'Month-end count',
  });

  // A warranty claim: a replacement from stock at its own cost, the failed pump to its supplier,
  // and the supplier's credit.
  ids.replacementNo = `GS-${f.tag}-R`;
  await gain(w, s.binA, ids.tracked, '1', REPLACEMENT_COST, [ids.replacementNo]);
  ids.failedSerial = newId();
  await asMigrator(
    (m) => m`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                                  warranty_until, created_by)
      values (${ids.failedSerial}, ${E}, ${ids.tracked}, ${`GS-${f.tag}-F`}, 'with_customer',
              ${f.account}, ${f.site}, '2099-03-31', ${exec.id})`,
  );
  ids.claim = (
    await act<{ id: string }>(manager, raiseWarrantyClaim, {
      entityId: E,
      serialId: ids.failedSerial,
      reportedFault: 'The pump trips at start',
    })
  ).id;
  await act(manager, replaceWarranty, {
    entityId: E,
    claimId: ids.claim,
    fromBinId: s.binA,
    replacementSerialNo: ids.replacementNo,
  });
  await act(manager, raiseWarrantyRma, {
    entityId: E,
    claimId: ids.claim,
    vendorId: vendor,
    supplierRmaRef: 'RMA-G3',
    faultyBinId: quarantine,
  });
  await act(manager, settleWarrantyClaim, {
    entityId: E,
    claimId: ids.claim,
    settlement: 'credit',
    creditAmount: CREDIT,
  });
  const [replacement] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select replacement_serial_id as id from warranty_claims where id = ${ids.claim}`,
  );
  ids.replacementSerial = replacement?.id ?? newId();

  // Records of their own for the reads that take one: a contact of the vendor for the order's
  // mail, a tracked unit on a draft transfer for the scan, and a project of the order owned by the
  // sweep's Field Engineer for the job's deliveries.
  const engineer = sessions().find((x) => x.label === 'field_engineer')?.principal;
  if (engineer === undefined) throw new Error('no Field Engineer in the sweep');
  ids.vendorContact = newId();
  ids.project = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into vendor_contacts (id, vendor_id, name, email, position, created_by, updated_by)
        values (${ids.vendorContact}, ${vendor}, 'Sweep contact', 'orders@example.invalid', 1,
                ${exec.id}, ${exec.id})`;
      // Each role's person has their row, so the definers that answer people alone answer them.
      for (const { label, principal } of sessions()) {
        if (!isPersonOwn(principal)) continue;
        await tx`insert into principals (id, kind, display_name)
          values (${principal.id}, 'user', ${`G3 sweep ${label}`}) on conflict (id) do nothing`;
      }
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                     scheme, flow, state, owner_id, created_by, updated_by)
        values (${ids.project}, ${E}, ${`G3/${f.tag}`}, '2098-99', ${ids.order}, ${f.account},
                'farmer_pumps', 'none', 'standard', 'active', ${engineer.id}, ${exec.id}, ${exec.id})`;
    }),
  );
  ids.scanSerialNo = `GS-${f.tag}-S`;
  await gain(w, s.binA, ids.tracked, '1', REPLACEMENT_COST, [ids.scanSerialNo]);
  ids.scanDispatch = (
    await act<{ dispatchId: string }>(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: ids.tracked, qty: '1.000' }],
    })
  ).dispatchId;
  const [scanLine] = await dispatchLinesOf(ids.scanDispatch);
  ids.scanLine = scanLine?.id ?? '';

  // The rest of what each read lists: leftover stock back from a second delivery, a reorder rule, an
  // order still holding its unit, a transfer on the road with its e-way bill lapsing, a closed
  // month's stock check, and an order mailed to the vendor's contact.
  const leftover = await confirmedOrder(w, [{ itemId: ids.pump, qty: '1', total: '1000.00' }]);
  const leftoverDispatch = await draftDispatch(w, leftover.orderId);
  await completeDispatch(w, leftoverDispatch);
  await act(manager, logSurplus, {
    entityId: E,
    source: 'dispatch',
    dispatchId: leftoverDispatch,
    lines: [{ itemId: ids.pump, qty: '1' }],
  });
  await act(exec, setReorderRule, {
    entityId: E,
    itemId: ids.pump,
    warehouseId: s.hub,
    reorderLevel: '1',
    reorderQty: '2',
  });
  ids.heldOrder = (
    await confirmedOrder(w, [{ itemId: ids.pump, qty: '1', total: '1000.00' }])
  ).orderId;
  ids.lapsing = (
    await act<{ dispatchId: string }>(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: ids.pump, qty: '1.000' }],
    })
  ).dispatchId;
  const [lapsingLine] = await dispatchLinesOf(ids.lapsing);
  await act(manager, pickDispatch, {
    entityId: E,
    dispatchId: ids.lapsing,
    lineId: lapsingLine?.id,
    qty: '1.000',
  });
  await act(manager, readyDispatch, { entityId: E, dispatchId: ids.lapsing });
  const hour = 3_600_000;
  await act(manager, recordEwayBill, {
    entityId: E,
    dispatchId: ids.lapsing,
    ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
    validFrom: new Date(Date.now() - hour).toISOString(),
    validUntil: new Date(Date.now() + 2 * hour).toISOString(),
    vehicleNo: 'RJ14AB1234',
    linkedRefType: 'challan',
    linkedRef: 'DC-G3/0001',
  });
  await act(manager, departDispatch, { entityId: E, dispatchId: ids.lapsing });
  // A transfer ready to leave with no value recorded, so its gate waits for an e-way bill.
  ids.held = newId();
  await asMigrator(
    (m) => m`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id,
                                     to_warehouse_id, state, created_by)
      values (${ids.held}, ${E}, ${800_000_000 + Math.floor(Math.random() * 99_999_999)},
              'transfer', ${s.hub}, ${s.otherHub}, 'ready', ${manager.id})`,
  );
  await removeCheck();
  const accounts = await createTestPrincipal('accounts', [E]);
  const { bosValue } = await asPrincipal(accounts, (ctx) =>
    readMonthStockValue(ctx, { entityId: E, month: CHECKED_MONTH }),
  );
  await act(accounts, recordStockValuation, {
    entityId: E,
    month: CHECKED_MONTH,
    shownValue: bosValue,
    tallyValue: '1000.00',
  });
  ids.mailedPo = (
    await act<{ id: string }>(manager, createPurchaseOrder, {
      entityId: E,
      vendorId: vendor,
      deliverToWarehouseId: s.hub,
      lines: [{ itemId: ids.pump, qty: '1', rate: RECEIPT_RATE }],
    })
  ).id;
  await act(checker, approvePurchaseOrder, await orderSeen(checker, ids.mailedPo));
  await act(manager, sendPurchaseOrder, {
    purchaseOrderId: ids.mailedPo,
    via: 'email',
    vendorContactId: ids.vendorContact,
  });

  // A count of the other hub, sent for review with one unit more than the ledger holds.
  ids.openCount = (
    await act<{ id: string }>(manager, startStockCount, {
      entityId: E,
      hubId: s.otherHub,
      scope: 'items',
      itemIds: [ids.pump],
    })
  ).id;
  await act(store, recordStockCount, {
    countId: ids.openCount,
    binId: otherReceiving,
    itemId: ids.pump,
    qty: '2.000',
  });
  await act(store, submitStockCount, { countId: ids.openCount });

  // The notices the flows' events stand for, as the notify worker writes them (its scan and the
  // mailer's, reorder's and dispatch's events), to real people of the company.
  const owner = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }]);
  const keeper = await createTestUser([{ entityId: E, roleKey: 'inventory_manager' }]);
  const workers: Principal = {
    ...principalFor('system:workers', [E]),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
  };
  // As the daily scan leaves a hold it reminds of. The purchase order's goods came long ago, so its
  // mailer's event tells nobody any more: a purchase order just sent stands in for that moment.
  const mailed = newId();
  await asMigrator(async (m) => {
    await m`update reservations set reminded_at = now()
             where sales_order_id = ${ids.heldOrder} and state = 'active'`;
    await m`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
               place_of_supply_state_code, drafted_by, approved_by, approved_at, sent_at, sent_via, created_by)
             select ${mailed}, entity_id, ${`G3-${mailed.slice(-12)}`}, vendor_id, deliver_to_warehouse_id, 'sent',
                    place_of_supply_state_code, drafted_by, approved_by, approved_at, sent_at, sent_via, created_by
               from purchase_orders where id = ${ids.po}`;
  });
  for (const input of [
    { event: 'procurement.po.sent', purchaseOrderId: mailed, sentBy: keeper.id },
    { event: 'inventory.reservation.expiring', orderId: ids.heldOrder, ownerId: owner.id },
    { event: 'inventory.dispatch.departed', dispatchId: ids.delivery },
  ]) {
    await run(workers, notifyEvent, { ...input, entityId: E, eventId: newId() });
  }

  // Every restricted figure the flows wrote, read back from the restricted tables.
  const items = `{${[ids.pump, ids.tracked].join(',')}}`;
  const rates = await asMigrator(
    (m) => m<{ v: string }[]>`
      select rate::text as v from vendor_quotes where id = ${ids.quote}
      union all
      select r.unit_rate::text from po_line_rates r join po_lines l on l.id = r.po_line_id
       where l.po_id = ${ids.po}
      union all
      select r.amount::text from po_line_rates r join po_lines l on l.id = r.po_line_id
       where l.po_id = ${ids.po}
      union all
      select r.unit_rate::text from goods_receipt_line_rates r
        join goods_receipt_lines l on l.id = r.receipt_line_id
       where l.receipt_id = ${ids.receipt}
      union all
      select last_purchase_rate::text from item_costs
       where entity_id = ${E} and item_id = any(${items}::uuid[]) and last_purchase_rate is not null`,
  );
  const costs = await asMigrator(
    (m) => m<{ v: string }[]>`
      select moving_avg_cost::text as v from item_costs
       where entity_id = ${E} and item_id = any(${items}::uuid[])
      union all
      select last_positive_avg_cost::text from item_costs
       where entity_id = ${E} and item_id = any(${items}::uuid[])
         and last_positive_avg_cost is not null
      union all
      select c.unit_cost::text from stock_movement_costs c
        join stock_movements m on m.id = c.movement_id
       where m.entity_id = ${E} and m.item_id = any(${items}::uuid[])
      union all
      select replacement_cost::text from warranty_claim_costs
       where claim_id = ${ids.claim} and replacement_cost is not null
      union all
      select supplier_credit_amount::text from warranty_claim_costs
       where claim_id = ${ids.claim} and supplier_credit_amount is not null
      union all
      select consignment_value::text from dispatch_costs
       where dispatch_id in (${ids.delivery}, ${ids.transfer})`,
  );
  rateTexts = [...new Set(rates.flatMap((r) => textsOf(r.v)))];
  const rateSet = new Set(rateTexts);
  costTexts = [...new Set(costs.flatMap((r) => textsOf(r.v)))].filter((t) => !rateSet.has(t));
}, 240_000);

describe('the sentinels (G3)', () => {
  it('hold every figure seeded, each as a rate or a cost', () => {
    for (const rate of [QUOTE_RATE, RECEIPT_RATE]) expect(rateTexts).toContain(rate);
    // The receipt's line amount: 3 × the receipt rate.
    expect(rateTexts).toContain('14451.87');
    // The moving average: (3 × 4,817.29 + 6,203.11) / 4, and the transfer's value of one unit at it.
    for (const cost of [GAIN_COST, REPLACEMENT_COST, CREDIT, '5163.745', '5163.75']) {
      expect(costTexts, cost).toContain(cost);
    }
  });
});

/** The date in India, some days from today. */
const dayIst = (days: number) =>
  new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
const todayIst = () => dayIst(0);

/**
 * Every Phase 3 query a caller can reach, with the run's own records. A function a Phase 3 query
 * module exports under a read's name (`READ_NAME`) that is neither here nor in `NOT_CALLED` fails
 * the guard below; the modules' other exports are checks and pieces of SQL their queries use.
 */
const QUERIES: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
  // H1
  listHubs: (ctx) => hubs.listHubs(ctx, { includeArchived: true }),
  listStockBalances: (ctx) =>
    stock.listStockBalances(ctx, { entityId: E, hubId: w.s.hub, limit: 100 }),
  getStockCard: (ctx) => stock.getStockCard(ctx, { entityId: E, itemId: ids.pump }),
  getSerial: (ctx) => stock.getSerial(ctx, { entityId: E, serialId: ids.replacementSerial }),
  readStockValuation: (ctx) => stock.readStockValuation(ctx, { entityId: E, asOf: todayIst() }),
  // The stock, dispatch and count screens' reads (vs-stock).
  listHubNames: (ctx) => hubs.listHubNames(ctx),
  getHub: (ctx) => hubs.getHub(ctx, { hubId: w.s.hub }),
  readItemValue: (ctx) => stock.readItemValue(ctx, { entityId: E, itemId: ids.pump }),
  listStockItems: (ctx) => stockLists.listStockItems(ctx, { limit: 100 }),
  listRunningLow: (ctx) => stockLists.listRunningLow(ctx, { limit: 100 }),
  readStockTabs: (ctx) => stockLists.readStockTabs(ctx, { tabs: ['running_low', 'items'] }),
  readItemOrders: (ctx) => itemOrders.readItemOrders(ctx, { entityId: E, itemId: ids.pump }),
  listDispatchWork: async (ctx) =>
    Promise.all(
      (['to_do', 'on_the_road', 'delivered'] as const).map((view) =>
        dispatchWork.listDispatchWork(ctx, { view, limit: 100 }),
      ),
    ),
  readDispatchTabs: (ctx) => dispatchWork.readDispatchTabs(ctx, {}),
  findDispatches: (ctx) => dispatchWork.findDispatches(ctx, { q: w.f.tag }),
  readPickBins: (ctx) =>
    dispatchWork.readPickBins(ctx, { entityId: E, dispatchId: ids.scanDispatch }),
  listCountWork: async (ctx) =>
    Promise.all(
      (['open', 'finished'] as const).map((view) =>
        countWork.listCountWork(ctx, { view, limit: 100 }),
      ),
    ),
  readCountTabs: (ctx) => countWork.readCountTabs(ctx, {}),
  readCountDifferences: (ctx) =>
    countWork.readCountDifferences(ctx, { countIds: [ids.openCount, ids.count] }),
  // H2
  readLineAvailability: (ctx) =>
    availability.readLineAvailability(ctx, { entityId: E, kind: 'order', id: ids.order }),
  previewLineAvailability: (ctx) =>
    availability.previewLineAvailability(ctx, {
      entityId: E,
      lines: [{ position: 1, itemId: ids.pump, qty: '1' }],
    }),
  listReservations: (ctx) => reservations.listReservations(ctx, { entityId: E, itemId: ids.pump }),
  listItemBackorders: (ctx) =>
    reservations.listItemBackorders(ctx, { entityId: E, itemId: ids.pump }),
  // H3
  listStockCounts: (ctx) => counts.listStockCounts(ctx, { entityId: E, limit: 100 }),
  getStockCountSheet: (ctx) => counts.getStockCountSheet(ctx, { countId: ids.count }),
  getStockCountReview: (ctx) => counts.getStockCountReview(ctx, { countId: ids.count }),
  // H4
  readInventoryHome: (ctx) =>
    home.readInventoryHome(ctx, { entityId: E, figures: [...INVENTORY_HOME_FIGURES] }),
  readStockOnHand: (ctx) => reports.readStockOnHand(ctx, { entityId: E, hubId: w.s.hub }),
  readMovements: (ctx) =>
    // From the day before: the run's stock may have moved on the other side of a midnight.
    reports.readMovements(ctx, { entityId: E, from: dayIst(-1), to: dayIst(0) }, new Date()),
  readStockAgeing: (ctx) => reports.readStockAgeing(ctx, { entityId: E }, new Date()),
  readBackorders: (ctx) => reports.readBackorders(ctx, { entityId: E }),
  readPurchaseOrderReport: async (ctx) =>
    Promise.all(
      PURCHASE_ORDER_REPORT_VIEWS.map((view) =>
        reports.readPurchaseOrderReport(ctx, { entityId: E, view }, new Date()),
      ),
    ),
  readInventoryReportWhole: (ctx) =>
    reports.readInventoryReportWhole(
      ctx,
      { report: 'stock_on_hand', entityId: E, filters: { belowReorder: false, hubId: w.s.hub } },
      new Date(),
    ),
  searchSerials: (ctx) => serialSearch.searchSerials(ctx, { q: ids.replacementNo.slice(-6) }),
  resolveScannedCode: (ctx) => labels.resolveScannedCode(ctx, { code: ids.replacementNo }),
  loadLabelsForPrint: (ctx) => labels.loadLabelsForPrint(ctx, 'serial', [ids.replacementSerial]),
  // D2
  listDispatches: async (ctx) =>
    Promise.all(
      (['to_pick', 'ready', 'in_transit', 'delivered_today'] as const).map((view) =>
        dispatch.listDispatches(ctx, { entityId: E, view, limit: 100 }),
      ),
    ),
  listLapsingDispatches: (ctx) => dispatch.listLapsingDispatches(ctx, { entityId: E }),
  readDispatchSheet: async (ctx) =>
    Promise.all(
      [ids.delivery, ids.transfer].map((dispatchId) =>
        dispatch.readDispatchSheet(ctx, { entityId: E, dispatchId }),
      ),
    ),
  listOrderDispatches: (ctx) =>
    dispatch.listOrderDispatches(ctx, { entityId: E, salesOrderId: ids.order }),
  resolveDispatchScan: (ctx) =>
    dispatch.resolveDispatchScan(ctx, {
      entityId: E,
      dispatchId: ids.scanDispatch,
      lineId: ids.scanLine,
      code: ids.scanSerialNo,
    }),
  readDispatchGates: (ctx) =>
    dispatchGates.readDispatchGates(ctx, { entityId: E, dispatchId: ids.transfer }),
  readDispatchHolds: (ctx) =>
    dispatchHolds.readDispatchHolds(ctx, { entityId: E, dispatchId: ids.held }),
  readOrderDispatchGates: (ctx) =>
    dispatchGates.readOrderDispatchGates(ctx, { entityId: E, orderId: ids.order }),
  loadChallanForPrint: (ctx) => dispatchPrint.loadChallanForPrint(ctx, ids.challan),
  readJobDispatches: (ctx) => jobDispatches.readJobDispatches(ctx.tx, [ids.project]),
  readArrivalRecord: (ctx) => readArrivalRecord(ctx, { entityId: E, dispatchId: ids.transfer }),
  // R2
  readReturnSheet: async (ctx) =>
    Promise.all(
      [ids.customerReturn, ids.supplierReturn].map((returnId) =>
        returns.readReturnSheet(ctx, { entityId: E, returnId }),
      ),
    ),
  readReturnSource: async (ctx) =>
    Promise.all([
      returns.readReturnSource(ctx, { entityId: E, kind: 'customer', dispatchId: ids.delivery }),
      returns.readReturnSource(ctx, {
        entityId: E,
        kind: 'supplier',
        goodsReceiptId: ids.receipt,
      }),
    ]),
  listSurplusSuggestions: (ctx) =>
    returns.listSurplusSuggestions(ctx, { entityId: E, itemIds: [ids.pump] }),
  // R3
  getWarrantyClaim: (ctx) => warranty.getWarrantyClaim(ctx, { entityId: E, claimId: ids.claim }),
  readWarrantyClaimCosts: (ctx) =>
    warranty.readWarrantyClaimCosts(ctx, { entityId: E, claimId: ids.claim }),
  // The returns, leftovers and warranty claims screens' reads (vs-returns).
  listReturnWork: async (ctx) =>
    Promise.all(
      (['to_do', 'finished'] as const).map((view) =>
        returnWork.listReturnWork(ctx, { view, limit: 100 }),
      ),
    ),
  readReturnTabs: (ctx) => returnWork.readReturnTabs(ctx, {}),
  listReturnSources: async (ctx) =>
    Promise.all(
      [{}, { q: w.f.tag }].map((words) =>
        returnWork.listReturnSources(ctx, { kind: 'customer', ...words }),
      ),
    ),
  'listReturnSources, receipts': async (ctx) =>
    Promise.all(
      [{}, { q: w.f.tag }].map((words) =>
        returnWork.listReturnSources(ctx, { kind: 'supplier', ...words }),
      ),
    ),
  readReturnWaiters: (ctx) =>
    returnWork.readReturnWaiters(ctx, { entityId: E, returnId: ids.openReturn }),
  listLeftovers: (ctx) => leftovers.listLeftovers(ctx, { limit: 100 }),
  listClaimWork: async (ctx) =>
    Promise.all(
      (['with_us', 'with_vendor', 'finished'] as const).map((view) =>
        claimWork.listClaimWork(ctx, { view, limit: 100 }),
      ),
    ),
  readClaimTabs: (ctx) => claimWork.readClaimTabs(ctx, {}),
  listCustomerProducts: (ctx) => claimWork.listCustomerProducts(ctx, { accountId: w.f.account }),
  readClaimLog: (ctx) => claimWork.readClaimLog(ctx, { entityId: E, claimId: ids.claim }),
  // U1
  listVendors: (ctx) => vendorQueries.listVendors(ctx, { limit: 100, includeArchived: true }),
  findVendorsNamed: (ctx) =>
    vendorQueries.findVendorsNamed(ctx, { name: `Sweep vendor ${w.f.tag}` }),
  getVendor: (ctx) => vendorQueries.getVendor(ctx, { vendorId: w.vendor }),
  readQuoteComparison: (ctx) => vendorQueries.readQuoteComparison(ctx, { entityId: E }),
  listItemVendors: (ctx) => vendorQueries.listItemVendors(ctx, { itemId: ids.pump }),
  listItemVendorRates: (ctx) =>
    vendorQueries.listItemVendorRates(ctx, { entityId: E, itemId: ids.pump }),
  // U2
  listPurchaseOrders: async (ctx) =>
    Promise.all(
      (['approved', 'sent', 'partially_received', 'received'] as const).map((state) =>
        orders.listPurchaseOrders(ctx, { entityId: E, state, limit: 100 }),
      ),
    ),
  getPurchaseOrder: (ctx) => orders.getPurchaseOrder(ctx, { purchaseOrderId: ids.po }),
  getReceiveGoods: (ctx) => orders.getReceiveGoods(ctx, { purchaseOrderId: ids.po }),
  listGoodsReceipts: (ctx) => orders.listGoodsReceipts(ctx, { entityId: E, limit: 100 }),
  listReorderRules: (ctx) => orders.listReorderRules(ctx, { entityId: E, itemId: ids.pump }),
  getPurchaseOrderPdf: (ctx) => orders.getPurchaseOrderPdf(ctx, { purchaseOrderId: ids.po }),
  purchaseOrderForPrint: (ctx) =>
    orders.purchaseOrderForPrint(ctx, { purchaseOrderId: ids.po, version: 1 }),
  purchaseOrderMailTo: (ctx) =>
    orders.purchaseOrderMailTo(ctx, {
      purchaseOrderId: ids.mailedPo,
      vendorContactId: ids.vendorContact,
      sentBy: ctx.principal.id,
    }),
  // vs-buying
  listPurchaseWork: async (ctx) =>
    Promise.all(
      PURCHASE_WORK_VIEWS.map((view) =>
        purchaseWork.listPurchaseWork(ctx, { entityId: E, view, limit: 100 }),
      ),
    ),
  readPurchaseTabs: (ctx) => purchaseWork.readPurchaseTabs(ctx, { entityId: E }),
  readPurchaseOrderWorth: (ctx) =>
    purchaseWorth.readPurchaseOrderWorth(ctx, { purchaseOrderIds: [ids.po, ids.mailedPo] }),
  readPurchaseArrivals: (ctx) =>
    purchaseArrivals.readPurchaseArrivals(ctx, { purchaseOrderId: ids.po }),
  listVendorWork: (ctx) => vendorWork.listVendorWork(ctx, { search: w.f.tag }),
  readVendorTabs: (ctx) => vendorWork.readVendorTabs(ctx),
  // FN4 and RP1a: the valuation checks and the valuation report.
  listStockValuationChecks: (ctx) =>
    financeValuation.listStockValuationChecks(ctx, { entityId: E }),
  readStockValuationHistory: (ctx) =>
    financeValuation.readStockValuationHistory(ctx, {
      entityId: E,
      month: CHECKED_MONTH,
    }),
  readStockValuationReport: (ctx) =>
    readStockValuationReport(ctx, { entityId: E, asOf: todayIst() }),
};

/** Exports of the Phase 3 query modules not called on their own, each with why. */
const NOT_CALLED: Readonly<Record<string, string>> = {
  readHub: 'the hub sheet’s read inside listHubs and the hub commands, on their transaction',
  readReviewLines: 'the review’s lines inside getStockCountReview',
  dispatchGateFacts: 'the gate’s facts inside readDispatchGates and readyDispatch',
  projectDcrProblems: 'a pure check of the facts readDispatchGates reads',
  readVendor: 'getVendor’s read, on its transaction',
  readContacts: 'getVendor’s read, on its transaction',
  readItemLinks: 'getVendor’s read, on its transaction',
  readVendorSheet: 'getVendor’s read, on its transaction',
  readQuotes: 'getVendor’s read of the quotes, after its rate check',
};

const READ_NAME = /^(read|list|get|load|search|resolve|find|preview)[A-Z]/;

const QUERY_MODULES: Record<string, Record<string, unknown>> = {
  availability,
  claimWork,
  counts,
  countWork,
  dispatchGates,
  dispatchHolds,
  dispatchPrint,
  dispatch,
  dispatchWork,
  home,
  hubs,
  itemOrders,
  jobDispatches,
  labels,
  leftovers,
  reports,
  reservations,
  returns,
  returnWork,
  serialSearch,
  stock,
  stockLists,
  warranty,
  orders,
  // vs-buying
  purchaseArrivals,
  purchaseWork,
  purchaseWorth,
  vendorWork,
  vendorQueries,
  vendorRead,
};

/** Who may read the supplier rates in an answer: the rate's holders, and the workers' PDF. */
const readsRatesBy = (name: string, principal: Principal): boolean =>
  name === 'purchaseOrderForPrint' && principal.roleKey === 'system:workers';

/**
 * Whether an answer holds no record: nothing, a list of empty answers, or a page whose lists are
 * all empty. A row (with an id), an object without a list, or any single value is a record.
 */
function isEmptyAnswer(answer: unknown): boolean {
  if (answer === null || answer === undefined) return true;
  if (Array.isArray(answer)) return answer.every(isEmptyAnswer);
  if (typeof answer !== 'object' || 'id' in answer) return false;
  const lists = Object.values(answer).filter(Array.isArray);
  return lists.length > 0 && lists.every(isEmptyAnswer);
}

describe('Phase 3 answers carry no cost or rate to a caller without the grant (G3)', () => {
  it('calls every read a Phase 3 query module exports, or says why not', () => {
    const exported = Object.values(QUERY_MODULES).flatMap((module) =>
      Object.entries(module)
        .filter(([name, value]) => typeof value === 'function' && READ_NAME.test(name))
        .map(([name]) => name),
    );
    const missing = exported.filter((name) => !(name in QUERIES) && !(name in NOT_CALLED));
    expect(missing).toEqual([]);
  });

  it('as every role, agent, voice session and the workers principal, acting in the company', async () => {
    const leaks: string[] = [];
    // Per read, how many principals it answered and how many of those answers held a record, so a
    // read that answers no one, or only empty, fails here instead of passing the scan unread.
    const answered = new Map<string, { answers: number; held: number }>(
      Object.keys(QUERIES).map((name) => [name, { answers: 0, held: 0 }]),
    );
    for (const { label, principal } of sessions()) {
      for (const [name, query] of Object.entries(QUERIES)) {
        let answer: unknown;
        try {
          answer = await asPrincipalOn(principal, 'app_user', query);
        } catch {
          continue;
        }
        const count = answered.get(name);
        if (count !== undefined) {
          count.answers += 1;
          if (!isEmptyAnswer(answer)) count.held += 1;
        }
        const texts = forbiddenFor(principal).filter(
          (t) => !(readsRatesBy(name, principal) && rateTexts.includes(t)),
        );
        for (const path of forbiddenFields(answer, { texts })) {
          leaks.push(`${label} ${name} ${path}`);
        }
      }
    }
    const unanswered = [...answered].filter(([, c]) => c.answers === 0).map(([name]) => name);
    const onlyEmpty = [...answered]
      .filter(([, c]) => c.answers > 0 && c.held === 0)
      .map(([name]) => name);
    expect(unanswered).toEqual([]);
    expect(onlyEmpty).toEqual([]);
    expect(leaks).toEqual([]);
  }, 300_000);

  it('the figures do reach their holders, so the sweep can see them', async () => {
    const exec = principalFor('executive', [E]);
    const seen = async (principal: Principal, name: string, texts: string[]) =>
      forbiddenFields(await asPrincipal(principal, QUERIES[name] ?? (() => Promise.resolve())), {
        texts,
      }).length;
    expect(await seen(exec, 'readWarrantyClaimCosts', textsOf(CREDIT))).toBeGreaterThan(0);
    expect(await seen(exec, 'readStockValuation', textsOf('5163.745'))).toBeGreaterThan(0);
    expect(await seen(w.manager, 'getPurchaseOrder', textsOf(RECEIPT_RATE))).toBeGreaterThan(0);
    expect(await seen(exec, 'readItemValue', textsOf('5163.745'))).toBeGreaterThan(0);
    expect(await seen(w.manager, 'listItemVendorRates', textsOf(QUOTE_RATE))).toBeGreaterThan(0);
    expect(await seen(w.manager, 'getVendor', textsOf(QUOTE_RATE))).toBeGreaterThan(0);
    // vs-buying: the totals of a page of orders, as the sheet's own figures.
    const worth = (await asPrincipal(
      w.manager,
      QUERIES.readPurchaseOrderWorth ?? (() => Promise.resolve()),
    )) as { items: { totals: { grandTotal: string } | null }[] };
    expect(worth.items.some((o) => o.totals !== null)).toBe(true);
  });

  it('the flows’ commands answered their callers no figure beyond their grants', () => {
    expect(answers.length).toBeGreaterThan(10);
    const leaks = answers.flatMap(({ by, command, answer }) =>
      forbiddenFields(answer, { texts: forbiddenFor(by) }).map(
        (path) => `${by.roleKey} ${command} ${path}`,
      ),
    );
    expect(leaks).toEqual([]);
  });
});

/** The notices Phase 3's events raise. */
const PHASE3_NOTICES = new Set([
  'po_mail_not_sent',
  'reservation_expiring',
  'eway_bill_lapsing',
  'eway_bill_lapsed',
  'material_dispatched',
]);

describe('Phase 3 events, audit values and notices carry no cost or rate (G3)', () => {
  const every = () => [...rateTexts, ...costTexts];

  it('no outbox event the flows wrote', async () => {
    const rows = await asMigrator(
      (m) => m<{ type: string; aggregateId: string; payload: unknown }[]>`
        select type, aggregate_id::text as "aggregateId", payload_json as payload
          from outbox_events where entity_id = ${E} and created_at >= ${started}::timestamptz`,
    );
    const mine = new Set(Object.values(ids));
    expect(rows.filter((r) => mine.has(r.aggregateId)).length).toBeGreaterThan(5);
    const leaks = rows.flatMap((r) =>
      forbiddenFields(r.payload, {
        texts: every(),
        ...(mine.has(r.aggregateId) ? { keys: RESTRICTED_FIELD_KEYS } : {}),
      }).map((path) => `${r.type} ${path}`),
    );
    expect(leaks).toEqual([]);
  });

  it('no audit row’s input, before or after', async () => {
    const rows = await asMigrator(
      (m) => m<{ command: string; input: unknown; before: unknown; after: unknown }[]>`
        select command, input_json as input, before_json as before, after_json as after
          from audit_logs where entity_id = ${E} and created_at >= ${started}::timestamptz`,
    );
    expect(rows.length).toBeGreaterThan(10);
    const leaks = rows.flatMap((r) =>
      forbiddenFields({ input: r.input, before: r.before, after: r.after }, { texts: every() }).map(
        (path) => `${r.command} ${path}`,
      ),
    );
    expect(leaks).toEqual([]);
  });

  it('no notice', async () => {
    const rows = await asMigrator(
      (m) => m<{ type: string; payload: unknown }[]>`
        select type, payload_json as payload
          from notifications where entity_id = ${E} and created_at >= ${started}::timestamptz`,
    );
    // The notify step ran for the flows' events, so the scan reads Phase 3 notices, not none.
    const phase3 = rows.filter((r) => PHASE3_NOTICES.has(r.type)).map((r) => r.type);
    expect(phase3).toEqual(expect.arrayContaining(['po_mail_not_sent', 'reservation_expiring']));
    const leaks = rows.flatMap((r) =>
      forbiddenFields(r.payload, { texts: every() }).map((path) => `${r.type} ${path}`),
    );
    expect(leaks).toEqual([]);
  });
});

describe('every Phase 3 command is closed to every agent (G3)', () => {
  const PHASE3 = /^(inventory|procurement|catalogue)\./;
  // `agent-refusals.test.ts`'s restricted permissions, as they touch Phase 3.
  const RESTRICTED: readonly PermissionKey[] = [
    'catalogue.write',
    'pricing.write',
    'procurement.rate.read',
    'finance.cost.read',
  ];
  const needs = (command: AnyCommand): PermissionKey[] => [
    ...(typeof command.permission === 'string' ? [command.permission] : command.permission.keys),
    ...(command.alsoRequires ?? []).map((a) => a.permission),
    ...(command.alsoRequiresByInput?.keys ?? []),
  ];
  const phase3 = Object.values(commands as Record<string, AnyCommand>).filter((c) =>
    PHASE3.test(c.name),
  );

  it('each is for people only, needs a restricted grant, or is the platform’s own work', () => {
    expect(phase3.length).toBeGreaterThan(50);
    const open = phase3
      .filter(
        (c) =>
          c.peopleOnly !== true &&
          !needs(c).some((k) => RESTRICTED.includes(k)) &&
          !needs(c).every((k) => PLATFORM_ONLY_PERMISSIONS.includes(k)),
      )
      .map((c) => c.name);
    expect(open).toEqual([]);
  });

  it('no agent holds a Phase 3 grant beyond reading stock', () => {
    const held = Object.entries(AGENT_MATRIX).flatMap(([role, grants]) =>
      grants
        .filter((g) => PHASE3.test(g.key) && g.key !== 'inventory.stock.read')
        .map((g) => `${role} ${g.key}`),
    );
    expect(held).toEqual([]);
  });
});
