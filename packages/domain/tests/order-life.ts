// The life of an order for the tests of what the goods do to its money: a hub with stock, buyers,
// orders and Tally's records, each step by the app's own command. Company 3 (Agro Solar Hub), which
// the reconciliation suites sync too. Every code carries the run's tag, since the suites never clean
// the shared tables; every name, price and sum is a synthetic test value, never a client figure.
import {
  newId,
  SYSTEM_MATRIX,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type MilestoneStep,
  type Principal,
  type TallyConnectorDto,
  type TallyVoucher,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  createTestPrincipal,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../src/audit/sink';
import type { AnyCommand } from '../src/command/define-command';
import { executeCommand } from '../src/command/execute';
import { runCommand } from '../src/command/run-command';
import {
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../src/commands/inventory/dispatch';
import { planMilestonesByHand } from '../src/commands/finance/milestones';
import { reconcileVouchers } from '../src/commands/finance/reconciliation';
import { confirmSalesOrder } from '../src/commands/sales/confirm-order';
import { mapTallyCompany, registerTallyConnector } from '../src/commands/tally/connectors';
import { ingestTallyBatch } from '../src/commands/tally/ingest';
import { istCalendarDate } from '../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../src/outbox/sink';
import { envelopeCipher, localKeyProvider } from '../src/privacy/field-cipher';
import { stockMove } from '../src/stock/move';
import { newConnectorKey } from '../src/tally/connector-key';
import { dispatchLinesOf, photo } from './stock/returns-fixture';
import { reservationFixture, type ReservationFixture } from './stock/reservation-fixture';
import { stockFixture, type StockFixture } from './stock/stock-fixture';

export const E = 3;
const VEHICLE = 'RJ14GB1234';

export interface OrderLife {
  tag: string;
  s: StockFixture;
  f: ReservationFixture;
  exec: Principal;
  gm: Principal;
  accounts: Principal;
  manager: Principal;
  lc: Principal;
  /** An item counted in pieces, with stock on the hub's shelf. */
  item: string;
  connector: TallyConnectorDto;
  company: string;
  cursorAt: number;
  alterId: number;
  eway: number;
  orders: number;
}

export interface LifeOrder {
  id: string;
  soNo: string;
}

/** The platform as the event worker acts, in the company given. */
export const workers = (entityId = E): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** The day in India `days` from today. */
export const day = (days: number): string =>
  istCalendarDate(new Date(Date.now() + days * 86_400_000));

export function press<T = Record<string, unknown>>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

export async function orderLife(): Promise<OrderLife> {
  const exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  const gm = await createTestPrincipal('general_manager', [E]);
  const accounts = await createTestPrincipal('accounts', [E]);
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302044');
  const tag = testTag(8).toUpperCase();
  const company = `Life ${tag}`;
  const key = newConnectorKey();
  const cipher = envelopeCipher(localKeyProvider(Buffer.alloc(32, 11).toString('base64')));
  const all = { entityIds: [1, 2, 3, 4] };
  const registered = await executeCommand(
    exec,
    all,
    registerTallyConnector,
    { name: `Life test ${tag}`, key: key.key },
    { fieldCipher: cipher },
  );
  const connector = await executeCommand(exec, all, mapTallyCompany, {
    connectorId: registered.id,
    tallyCompany: company,
    entityId: E,
  });
  await asPrincipal(manager, ({ tx }) =>
    stockMove(tx, [
      { reason: 'adjust_gain', entityId: E, itemId: f.panel, toBinId: s.binA, qty: '500' },
    ]),
  );
  return {
    tag,
    s,
    f,
    exec,
    gm,
    accounts,
    manager,
    lc,
    item: f.panel,
    connector,
    company,
    cursorAt: 0,
    alterId: 0,
    eway: 300_000_000_000 + Math.floor(Math.random() * 1e8),
    orders: 0,
  };
}

/** Another customer of the company, owned by the life's Lead Converter. */
export async function customer(w: OrderLife, name: string): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${id}, 'farm', ${`${name} ${w.tag}`}, ${w.lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${id}, ${E}, ${w.lc.id}, ${w.lc.id})`;
    }),
  );
  return id;
}

/** A dealer of the company with the credit terms given, owned by the life's Lead Converter. */
export async function dealer(
  w: OrderLife,
  name: string,
  terms: { limit?: string | null; days?: number | null } = {},
): Promise<string> {
  const id = newId();
  const { limit = '900000.00', days = 30 } = terms;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${id}, 'dealer', ${`${name} ${w.tag}`}, ${w.lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${id}, ${E}, ${w.lc.id}, ${w.lc.id})`;
      if (limit === null && days === null) return;
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
        values (${newId()}, ${E}, ${id}, ${limit}, ${days}, ${w.accounts.id})`;
    }),
  );
  return id;
}

/** A draft order of `qty` pieces for `total` with GST, as an accepted quote leaves one. */
export async function draft(
  w: OrderLife,
  total: string,
  qty = 2,
  accountId = w.f.account,
): Promise<LifeOrder> {
  const id = newId();
  w.orders += 1;
  const soNo = `LIFE/${w.tag}/${String(w.orders)}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [buyer] = await tx<
        { type: string }[]
      >`select type from accounts where id = ${accountId}`;
      const type = buyer?.type ?? 'farm';
      const tier = type === 'dealer' ? tierId('dealer') : w.f.tierId;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${id}, ${E}, ${soNo}, '2026-27', ${accountId}, ${type}, ${tier}, '08', 'intra',
                ${total}, 0, 0, 0, 0, 0, ${total}, ${w.lc.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                 sgst, igst, line_total)
        values (${newId()}, ${E}, ${id}, 1, ${w.item}, ${`LF-${w.tag}`}, 'order life line', 'nos', ${qty},
                0, '8541', ${w.f.taxRate}, 12.00, ${total}, 0, 0, 0, ${total})`;
    }),
  );
  return { id, soNo };
}

export const HALVES: readonly Partial<MilestoneStep>[] = [
  { key: 'advance', label: 'Advance', percent: '50.00', dueRule: 'on_confirmation' },
  { key: 'balance', label: 'Balance', percent: '50.00', dueRule: 'before_dispatch' },
];
/** All of it on credit, so many days after each invoice. */
export const onCredit = (dueDays: number): readonly Partial<MilestoneStep>[] => [
  { key: 'credit', label: 'On credit', percent: '100.00', dueRule: 'days_after_invoice', dueDays },
];

/**
 * A confirmed order with its payments planned: by Accounts under the terms the company has, or from
 * the steps given, written as the plan writes them, so no test publishes terms the others read.
 */
export async function confirmed(
  w: OrderLife,
  total: string,
  options: {
    qty?: number;
    steps?: readonly Partial<MilestoneStep>[];
    accountId?: string;
  } = {},
): Promise<LifeOrder> {
  const order = await draft(w, total, options.qty ?? 2, options.accountId);
  await press(w.lc, confirmSalesOrder, { entityId: E, orderId: order.id });
  if (options.steps === undefined) {
    await press(w.accounts, planMilestonesByHand, { entityId: E, orderId: order.id });
    return order;
  }
  const whole = Number(total);
  let left = whole;
  await asMigrator(async (m) => {
    for (const [i, step] of (options.steps ?? []).entries()) {
      const last = i === (options.steps ?? []).length - 1;
      const amount = last ? left : Math.round((whole * Number(step.percent)) / 100);
      left -= amount;
      const now = step.dueRule === 'on_confirmation' && (step.loanGate ?? 'none') === 'none';
      await m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, percent,
                amount, due_rule, due_days, loan_gate, state, due_on, created_by)
        values (${newId()}, ${E}, ${order.id}, ${i + 1}, ${step.key ?? ''}, ${step.label ?? ''},
                ${step.percent ?? null}, ${amount.toFixed(2)}, ${step.dueRule ?? ''}, ${step.dueDays ?? null},
                ${step.loanGate ?? 'none'}, ${now ? 'due' : 'pending'}, ${now ? day(0) : null},
                ${w.accounts.id})`;
    }
  });
  return order;
}

/** A dispatch of the order with `qty` pieces picked, or all that is held, made ready. */
export async function ready(w: OrderLife, order: LifeOrder, qty?: number): Promise<string> {
  const made = await press<{ dispatchId: string }>(w.manager, createDispatch, {
    entityId: E,
    kind: 'delivery',
    salesOrderId: order.id,
    hubId: w.s.hub,
  });
  const { dispatchId } = made;
  for (const line of await dispatchLinesOf(dispatchId)) {
    await press(w.manager, pickDispatch, {
      entityId: E,
      dispatchId,
      lineId: line.id,
      qty: qty === undefined ? line.qty : qty.toFixed(3),
    });
  }
  await press(w.manager, readyDispatch, { entityId: E, dispatchId, vehicleNo: VEHICLE });
  return dispatchId;
}

/** A ready dispatch leaves, with an e-way bill for its vehicle. */
export async function leave(w: OrderLife, dispatchId: string): Promise<void> {
  w.eway += 1;
  await press(w.accounts, recordEwayBill, {
    entityId: E,
    dispatchId,
    ewbNo: String(w.eway),
    validFrom: new Date(Date.now() - 60_000).toISOString(),
    validUntil: new Date(Date.now() + 86_400_000).toISOString(),
    vehicleNo: VEHICLE,
    linkedRefType: 'challan',
    linkedRef: 'LF1',
  });
  await press(w.manager, departDispatch, { entityId: E, dispatchId, vehicleNo: VEHICLE });
}

export async function arrive(w: OrderLife, dispatchId: string): Promise<void> {
  await press(w.manager, deliverDispatch, {
    entityId: E,
    dispatchId,
    arrivalPhotoFileId: await photo(w.manager, E),
  });
}

export interface TallyRecord {
  id: string;
  guid: string;
  state: string;
}

/** Records of Tally's through the connector, in one batch, not yet matched. */
export async function fromTally(
  w: OrderLife,
  records: readonly {
    type: TallyVoucher['type'];
    amount: string;
    buyerOrderNo: string | null;
    date?: string;
    guid?: string;
    partyGstin?: string;
  }[],
): Promise<string[]> {
  const vouchers = records.map((r): TallyVoucher => {
    w.alterId += 1;
    return {
      guid: r.guid ?? `${newId()}-1`,
      alterId: w.alterId,
      type: r.type,
      typeName: r.type,
      voucherNo: `LF/${w.tag}/${String(w.alterId)}`,
      date: r.date ?? day(0),
      partyName: 'Order life party',
      partyGstin: r.partyGstin ?? null,
      buyerOrderNo: r.buyerOrderNo,
      amount: r.amount,
      isCancelled: false,
      isOptional: false,
      ledgerEntries: [{ ledgerName: 'Order life party', amount: r.amount }],
      inventoryEntries: [],
    };
  });
  const connector: Principal = {
    id: w.connector.id,
    kind: 'system',
    roleKey: 'system:tally_connector',
    entityIds: [E],
    permissions: [...SYSTEM_MATRIX['system:tally_connector']],
  };
  const out = await executeCommand(connector, { entityIds: [E] }, ingestTallyBatch, {
    entityId: E,
    batch: {
      company: w.company,
      entityCode: 'ASH',
      fromAlterId: w.cursorAt,
      maxAlterId: w.alterId,
      vouchers,
      ledgers: [],
    },
  });
  w.cursorAt = out.lastAlterId;
  return vouchers.map((v) => v.guid);
}

/** The platform matches what waits in the company, as its worker does. */
export async function match(): Promise<void> {
  for (let round = 0; round < 20; round += 1) {
    const out = await executeCommand(workers(), { entityIds: [E] }, reconcileVouchers, {
      entityId: E,
    });
    if (!out.more) return;
  }
}

/** One record of Tally's naming the order, matched or kept by the platform. */
export async function tally(
  w: OrderLife,
  type: 'sales' | 'receipt' | 'credit_note',
  amount: string,
  order: Pick<LifeOrder, 'soNo'>,
  date = day(0),
): Promise<TallyRecord> {
  const [guid = ''] = await fromTally(w, [{ type, amount, buyerOrderNo: order.soNo, date }]);
  await match();
  return record(guid);
}

export async function record(guid: string): Promise<TallyRecord> {
  const [row] = await asMigrator(
    (m) => m<{ id: string; state: string }[]>`
      select id, state from tally_vouchers where guid = ${guid}`,
  );
  if (row === undefined) throw new Error('no such record of Tally');
  return { ...row, guid };
}

export async function stateOf(order: LifeOrder): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from sales_orders where id = ${order.id}`,
  );
  return row?.state;
}

/** The order's payments as its plan stands: what each is for, its state, paid of its sum, its day. */
export async function planOf(order: LifeOrder): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ label: string; state: string; paid: string; amount: string; due: string | null }[]>`
      select label, state, paid_amount::text as paid, amount::text as amount, due_on::text as due
        from payment_milestones where sales_order_id = ${order.id} and amount > 0
       order by seq`,
  );
  return rows.map((r) => `${r.label}: ${r.state} ${r.paid}/${r.amount} ${r.due ?? '-'}`);
}

/** A day goes by for an invoice: the record of Tally's is a day older. */
export async function aDayPasses(voucherId: string): Promise<void> {
  await asMigrator(
    (m) => m`update tally_vouchers set voucher_date = voucher_date - 1 where id = ${voucherId}`,
  );
}
