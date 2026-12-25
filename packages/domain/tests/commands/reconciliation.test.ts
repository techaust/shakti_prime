import {
  type DomainError,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type ReconcileVouchersOutcome,
  type TallyConnectorDto,
  type DealerCreditPageDto,
  type LinkedVoucherPageDto,
  type ReconCandidateDto,
  type ReconQueuePageDto,
  type TallyLedger,
  type TallyVoucher,
  type VoucherLinkDto,
  SYSTEM_MATRIX,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testGstin,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import {
  linkVoucher,
  reconcileVouchers,
  unlinkVoucher,
} from '../../src/commands/finance/reconciliation';
import { recordDealerOutstanding } from '../../src/commands/sales/dealer-credit';
import { mapTallyCompany, registerTallyConnector } from '../../src/commands/tally/connectors';
import {
  searchReconOrders,
  searchReconTargets,
  listLinkedVouchers,
  listReconQueue,
  readReconVoucher,
} from '../../src/queries/finance/reconciliation';
import { readTallyLastRead, readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import { listDealerCredit } from '../../src/queries/sales/dealer-credit';
import {
  confirmTallySnapshot,
  ingestTallyBatch,
  recordTallySnapshot,
} from '../../src/commands/tally/ingest';
import { listHeldTallySnapshots, listHeldTallyVouchers } from '../../src/queries/tally/connector';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { newConnectorKey } from '../../src/tally/connector-key';
import { heldCommand, meets } from '../held-command';
import { shownMatch } from '../shown-match';

// TC3 reconciliation on real Postgres (docs/03-roadmap-appendix/phase5.md §7.1, §13): vouchers
// arrive through TC2's own batch and snapshot commands, and the platform reconciles them as
// `system:workers`. Every match path and the queue; receipts across milestones; credit notes;
// a voucher sent twice applied once; a tombstone and an alteration undone in full; Accounts'
// link and unlink; the review queue; dealer outstanding from Tally. Orders are written straight into
// company 3 (Agro Solar Hub), which TC2's suites sync too, so company 4, whose dealer outstanding
// the order suites enter by hand, never syncs here; they are confirmed dealer orders, and
// every amount, number and GSTIN is a synthetic test value, never a client figure.

const E = 3;
const RUN = testTag(8);
const COMPANY = `TC3 ${RUN} Agro Solar Hub`;
const cipher = envelopeCipher(localKeyProvider(Buffer.alloc(32, 11).toString('base64')));
const guidBase = newId();
const guid = (n: number): string => `${guidBase}-${n.toString(16)}`;
/**
 * The synthetic GSTIN numbered `n` in this file (state 08, from `testGstin()`), the same for each
 * call with `n`, so no other file's or earlier run's customer shares it.
 */
const gstins = new Map<number, string>();
const gstin = (n: number): string => {
  const known = gstins.get(n);
  if (known) return known;
  const { gstin: made } = testGstin('08');
  gstins.set(n, made);
  return made;
};

let exec: Principal;
let accounts: Principal;
let accountsOther: Principal;
let salesLead: Principal;
let connector: TallyConnectorDto;
let cursorAt = 0;
let alterId = 0;
const made: { orders: string[]; accounts: string[] } = { orders: [], accounts: [] };

const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function connectorPrincipal(): Principal {
  return {
    id: connector.id,
    kind: 'system',
    roleKey: 'system:tally_connector',
    entityIds: [E],
    permissions: [...SYSTEM_MATRIX['system:tally_connector']],
  };
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  entityIds: number[] = [E],
): Promise<{ code: string | undefined; reason: unknown }> {
  try {
    await executeCommand(principal, { entityIds }, command, input);
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: unknown } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected the call to fail');
}

/** A person as the others read them. */
async function nameOf({ id }: Principal): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ name: string }[]>`select display_name as name from principals where id = ${id}`,
  );
  return row?.name;
}

/** The same, with what the refusal says changed. */
async function refusal(principal: Principal, command: AnyCommand, input: unknown) {
  try {
    await executeCommand(principal, { entityIds: [E] }, command, input);
  } catch (e) {
    const { code, details } = e as DomainError;
    return { code, reason: details?.reason, changed: details?.changed };
  }
  throw new Error('expected the call to fail');
}

interface OrderMade {
  id: string;
  soNo: string;
  accountId: string;
  advance: string;
  balance: string;
}

/**
 * A dealer's order of company 3 for ₹10,000 with two milestones: an advance of ₹6,000 due since
 * 1 November and a balance of ₹4,000 waiting for the dispatch. The dealer's GSTIN when given;
 * other amounts for the two when given, the order's total their sum.
 */
async function order(
  options: {
    state?: string;
    gstin?: string | null;
    accountId?: string;
    name?: string;
    /** The balance's due rule: before dispatch, or a number of days after the invoice. */
    balanceAfterInvoiceDays?: number;
    amounts?: { advance: string; balance: string };
  } = {},
): Promise<OrderMade> {
  const id = newId();
  const amounts = options.amounts ?? { advance: '6000.00', balance: '4000.00' };
  const total = (Number(amounts.advance) + Number(amounts.balance)).toFixed(2);
  const accountId = options.accountId ?? newId();
  // Numbers are capitals, as every series writes them; a Buyer Order No. is read in capitals.
  const soNo = `TC3/SO/${RUN}/${inLetters(id.slice(-6))}`.toUpperCase();
  const advance = newId();
  const balance = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (options.accountId === undefined) {
        await tx`insert into accounts (id, type, name, gstin, created_by)
          values (${accountId}, 'dealer', ${options.name ?? 'Reconciliation test dealer'},
                  ${options.gstin ?? null}, ${accounts.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${accountId}, ${E}, ${accounts.id}, ${accounts.id})`;
        made.accounts.push(accountId);
      }
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, place_of_supply_state,
                 supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                 confirmed_at, confirmed_by, created_by)
        values (${id}, ${E}, ${soNo}, '2026-27', ${accountId}, ${tierId('dealer')}, '08', 'intra',
                ${options.state ?? 'confirmed'}, ${total}, 0, 0, 0, 0, 0, ${total}, now(), ${accounts.id},
                ${accounts.id})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, due_rule,
                 due_days, state, due_on, created_by) values
        (${advance}, ${E}, ${id}, 1, 'advance', 'Advance', ${amounts.advance}, 'on_confirmation', null, 'due', '2026-11-01', ${accounts.id}),
        (${balance}, ${E}, ${id}, 2, 'balance', 'Balance', ${amounts.balance},
         ${options.balanceAfterInvoiceDays === undefined ? 'before_dispatch' : 'days_after_invoice'},
         ${options.balanceAfterInvoiceDays ?? null}, 'pending', null, ${accounts.id})`;
    }),
  );
  made.orders.push(id);
  return { id, soNo, accountId, advance, balance };
}

function voucher(
  n: number,
  type: TallyVoucher['type'],
  amount: string,
  match: {
    buyerOrderNo?: string | null;
    partyGstin?: string | null;
    voucherNo?: string;
    partyName?: string;
  } = {},
): TallyVoucher {
  alterId += 1;
  return {
    guid: guid(n),
    alterId,
    type,
    typeName: type,
    voucherNo: match.voucherNo ?? `TC3/${n.toString()}`,
    date: '2026-11-20',
    partyName: match.partyName ?? 'Reconciliation test dealer',
    partyGstin: match.partyGstin ?? null,
    buyerOrderNo: match.buyerOrderNo ?? null,
    amount,
    isCancelled: false,
    isOptional: false,
    ledgerEntries: [{ ledgerName: 'Reconciliation test dealer', amount }],
    inventoryEntries: [],
  };
}

/** The connector sends a batch from where the cursor stands (TC2's own command). */
async function send(...vouchers: TallyVoucher[]) {
  return sendWith(vouchers, []);
}

async function sendWith(vouchers: TallyVoucher[], ledgers: TallyLedger[]) {
  const maxAlterId = Math.max(
    cursorAt + 1,
    ...vouchers.map((v) => v.alterId),
    ...ledgers.map((l) => l.alterId),
  );
  const input = {
    entityId: E,
    batch: {
      company: COMPANY,
      entityCode: 'ASH',
      fromAlterId: cursorAt,
      maxAlterId,
      vouchers,
      ledgers,
    },
  };
  const out = await executeCommand(
    connectorPrincipal(),
    { entityIds: [E] },
    ingestTallyBatch,
    input,
  );
  cursorAt = out.lastAlterId;
  return input;
}

/** The platform reconciles the company until nothing waits, as the event worker does. */
async function reconcile(): Promise<Omit<ReconcileVouchersOutcome, 'more'>> {
  const total = { linked: 0, queued: 0, undone: 0, reversed: 0 };
  for (let round = 0; round < 20; round += 1) {
    const out = await executeCommand(workers(), { entityIds: [E] }, reconcileVouchers, {
      entityId: E,
    });
    total.linked += out.linked;
    total.queued += out.queued;
    total.undone += out.undone;
    total.reversed += out.reversed;
    if (!out.more) break;
  }
  return total;
}

/** Tally's daily list holds every voucher sent but these: they become tombstones. */
async function snapshotWithout(...gone: number[]): Promise<void> {
  const sent = await asMigrator(
    (m) => m<{ guid: string }[]>`
      select guid from tally_vouchers where tally_company = ${COMPANY}
      union all select guid from tally_purchase_vouchers where tally_company = ${COMPANY}`,
  );
  const missing = new Set(gone.map(guid));
  await executeCommand(connectorPrincipal(), { entityIds: [E] }, recordTallySnapshot, {
    entityId: E,
    snapshot: {
      company: COMPANY,
      entityCode: 'ASH',
      asOf: new Date(Date.now() + 60_000).toISOString(),
      fromDate: '2026-04-01',
      voucherGuids: sent.map((r) => r.guid).filter((g) => !missing.has(g)),
    },
  });
}

async function voucherState(n: number): Promise<{ id: string; state: string } | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ id: string; state: string }[]>`
      select id, state from tally_vouchers where guid = ${guid(n)}
      union all select id, state from tally_purchase_vouchers where guid = ${guid(n)}`,
  );
  return row;
}

async function milestones(o: OrderMade): Promise<{ advance: string; balance: string }> {
  const rows = await asMigrator(
    (m) => m<{ id: string; state: string; paid: string }[]>`
      select id, state, paid_amount::text as paid from payment_milestones
       where sales_order_id = ${o.id}`,
  );
  const show = (id: string) => {
    const r = rows.find((x) => x.id === id);
    return r === undefined ? 'missing' : `${r.state} ${r.paid}`;
  };
  return { advance: show(o.advance), balance: show(o.balance) };
}

async function orderState(o: OrderMade): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from sales_orders where id = ${o.id}`,
  );
  return row?.state;
}

async function linkOf(
  n: number,
): Promise<{ method: string | null; ref_type: string; sales_order_id: string }[]> {
  return asMigrator(
    (m) => m<{ method: string | null; ref_type: string; sales_order_id: string }[]>`
      select l.method, l.ref_type, l.sales_order_id from reconciliation_links l
        join tally_vouchers v on v.id = l.tally_voucher_id
       where v.guid = ${guid(n)} and l.reverses_id is null
         and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id)`,
  );
}

/** Accounts unlink a voucher from the order it is linked to now. */
async function unlinkNow(voucherId: string): Promise<void> {
  const [live] = await asMigrator(
    (m) => m<{ id: string }[]>`select app.recon_live_link(${voucherId}::uuid) as id`,
  );
  await executeCommand(accounts, { entityIds: [E] }, unlinkVoucher, {
    entityId: E,
    voucherId,
    linkId: live?.id ?? '',
  });
}

/**
 * A referral partner's commission accrued on the order (written straight, as S2 does); `n` keeps
 * each test's partner code apart. Answers the accrual's id.
 */
async function accrueCommission(o: OrderMade, n: number): Promise<string> {
  const partner = newId();
  const opportunity = newId();
  const rule = newId();
  const commission = newId();
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${partner}, 'referral_partner', 'Reconciliation test partner', ${accounts.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${partner}, ${E}, ${accounts.id}, ${accounts.id})`;
      await tx`insert into referral_partners (account_id, code, created_by)
        values (${partner}, ${`TC3${n}${RUN.slice(-6)}`}, ${accounts.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        values (${opportunity}, ${E}, ${o.accountId}, ${pipeline.id}, ${stageId(1, 1)}, ${accounts.id}, ${accounts.id})`;
      await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by)
        values (${rule}, ${partner}, 'fixed', 1.00, '2098-04-01', ${accounts.id})`;
      await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
                 commission_rule_id, basis, rate, measure, amount, created_by)
        values (${commission}, ${E}, ${partner}, ${opportunity}, ${o.id}, ${rule}, 'fixed', 1.00, 1, 1.00,
                ${accounts.id})`;
    }),
  );
  return commission;
}

async function commissionReleased(commission: string): Promise<boolean> {
  const [row] = await asMigrator(
    (m) => m<{ released: boolean }[]>`
      select released_at is not null as released from commission_accruals where id = ${commission}`,
  );
  return row?.released ?? false;
}

/** How many `finance.order.paid` events the order has emitted. */
async function paidEvents(o: OrderMade): Promise<number> {
  const events = await asOutboxPublisher(
    (p) => p<{ type: string }[]>`
      select type from outbox_events where aggregate_id = ${o.id} and type = 'finance.order.paid'`,
  );
  return events.length;
}

async function paymentsOf(n: number): Promise<{ count: number; sum: string | null }> {
  const [row] = await asMigrator(
    (m) => m<{ count: number; sum: string | null }[]>`
      select count(*)::int as count, sum(p.amount)::text as sum from payments p
        join tally_vouchers v on v.id = p.tally_voucher_id where v.guid = ${guid(n)}`,
  );
  return row ?? { count: 0, sum: null };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  accounts = await createTestPrincipal('accounts', [E]);
  accountsOther = await createTestPrincipal('accounts', [1]);
  salesLead = await createTestPrincipal('sales_team_lead', [E]);
  const key = newConnectorKey();
  connector = await executeCommand(
    exec,
    { entityIds: [1, 2, 3, 4] },
    registerTallyConnector,
    { name: `TC3 test ${RUN}`, key: key.key },
    { fieldCipher: cipher },
  );
  connector = await executeCommand(exec, { entityIds: [1, 2, 3, 4] }, mapTallyCompany, {
    connectorId: connector.id,
    tallyCompany: COMPANY,
    entityId: E,
  });
  // Whatever an earlier run of a suite left waiting in the company is reconciled first.
  await reconcile();
});

afterAll(closeDb);

describe('finance.recon.match: the platform links only a unique match (question 5 (a))', () => {
  it('links a receipt by Buyer Order No. and pays the milestones in order', async () => {
    const o = await order();
    await send(voucher(1, 'receipt', '7000.00', { buyerOrderNo: o.soNo.toLowerCase() }));
    expect(await reconcile()).toMatchObject({ linked: 1, queued: 0 });
    expect(await voucherState(1)).toMatchObject({ state: 'linked' });
    expect(await linkOf(1)).toEqual([
      { method: 'buyer_order_no', ref_type: 'sales_order', sales_order_id: o.id },
    ]);
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'part_paid 1000.00' });
    expect(await paymentsOf(1)).toEqual({ count: 2, sum: '7000.00' });
  });

  it("links by a proforma's number to the proforma", async () => {
    const o = await order();
    const proforma = newId();
    const proformaNo = `TC3/PI/${RUN}/${inLetters(proforma.slice(-6))}`.toUpperCase();
    await asMigrator(
      (
        m,
      ) => m`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
                 supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${proforma}, ${E}, ${proformaNo}, '2026-27', ${o.id}, '08', 'intra', 10000.00, 0, 0, 0, 0, 0,
                10000.00, ${accounts.id})`,
    );
    await send(voucher(2, 'receipt', '6000.00', { buyerOrderNo: ` ${proformaNo} ` }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await linkOf(2)).toEqual([
      { method: 'buyer_order_no', ref_type: 'proforma', sales_order_id: o.id },
    ]);
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'pending 0.00' });
  });

  it("links by the party's GSTIN only to the customer's one open order", async () => {
    const one = await order({ gstin: gstin(1) });
    await send(voucher(3, 'receipt', '500.00', { partyGstin: gstin(1) }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await linkOf(3)).toEqual([
      { method: 'gstin', ref_type: 'sales_order', sales_order_id: one.id },
    ]);
    // A second open order of that customer: the GSTIN no longer names one.
    await order({ accountId: one.accountId });
    await send(voucher(4, 'receipt', '500.00', { partyGstin: gstin(1) }));
    expect(await reconcile()).toMatchObject({ linked: 0, queued: 1 });
    expect(await voucherState(4)).toMatchObject({ state: 'unlinked' });
  });

  it("finds a merged customer's order by its own GSTIN, and no order of the customer kept", async () => {
    const merged = await order({ gstin: gstin(21), name: `Merged dealer ${RUN}` });
    const kept = await order({ gstin: gstin(22), name: `Kept dealer ${RUN}` });
    const merge = await executeCommand(exec, { entityIds: [E] }, mergeCustomers, {
      entityId: E,
      keptAccountId: kept.accountId,
      mergedAccountId: merged.accountId,
    });
    await send(voucher(210, 'receipt', '500.00', { partyGstin: gstin(21) }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await linkOf(210)).toEqual([
      { method: 'gstin', ref_type: 'sales_order', sales_order_id: merged.id },
    ]);
    // The GSTIN of the customer kept names its own order and the one it was given: a person says.
    await send(voucher(211, 'receipt', '500.00', { partyGstin: gstin(22) }));
    expect(await reconcile()).toMatchObject({ linked: 0, queued: 1 });
    // A later order of the customer kept is not the merged one's.
    await order({ accountId: kept.accountId });
    await send(voucher(212, 'receipt', '500.00', { partyGstin: gstin(21) }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await linkOf(212)).toMatchObject([{ sales_order_id: merged.id }]);
    // Undone, each GSTIN is its own customer's again.
    await executeCommand(exec, { entityIds: [E] }, unmergeCustomers, {
      entityId: E,
      mergeId: merge.id,
    });
    await send(voucher(213, 'receipt', '500.00', { partyGstin: gstin(21) }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await linkOf(213)).toMatchObject([{ sales_order_id: merged.id }]);
  });

  // A receipt that names its order and is more pays what is owed (give-back.test.ts).
  it('queues a credit note above what the order still owes, and a receipt that names nothing', async () => {
    const o = await order();
    await send(
      voucher(5, 'credit_note', '10000.01', { buyerOrderNo: o.soNo }),
      voucher(6, 'receipt', '100.00', { buyerOrderNo: 'NOT AN ORDER' }),
    );
    expect(await reconcile()).toMatchObject({ linked: 0, queued: 2 });
    expect(await milestones(o)).toEqual({ advance: 'due 0.00', balance: 'pending 0.00' });
    expect(await paymentsOf(5)).toEqual({ count: 0, sum: null });
  });

  it('applies a voucher sent twice once (FIN-02)', async () => {
    const o = await order();
    const sent = await send(voucher(7, 'receipt', '1000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    // The batch again (the connector lost the answer): TC2 refuses it, the cursor having moved.
    expect(await failure(connectorPrincipal(), ingestTallyBatch, sent)).toEqual({
      code: 'conflict',
      reason: 'cursor_mismatch',
    });
    // The event delivered again: nothing waits, so nothing is applied twice.
    expect(await reconcile()).toEqual({ linked: 0, queued: 0, undone: 0, reversed: 0 });
    expect(await paymentsOf(7)).toEqual({ count: 1, sum: '1000.00' });
    expect(await milestones(o)).toEqual({ advance: 'part_paid 1000.00', balance: 'pending 0.00' });
  });

  it('a credit note reduces what is owed from the last milestone', async () => {
    const o = await order();
    await send(voucher(8, 'credit_note', '1500.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await milestones(o)).toEqual({ advance: 'due 0.00', balance: 'part_paid 1500.00' });
    const [row] = await asMigrator(
      (m) => m<{ source: string }[]>`
        select p.source from payments p join tally_vouchers v on v.id = p.tally_voucher_id
         where v.guid = ${guid(8)}`,
    );
    expect(row?.source).toBe('tally_credit_note');
  });
});

describe('a dispatched order invoiced, closed and its commission released; all undone by a tombstone', () => {
  let o: OrderMade;
  let commission: string;

  beforeAll(async () => {
    o = await order({ state: 'dispatched' });
    commission = await accrueCommission(o, 1);
  });

  const released = (): Promise<boolean> => commissionReleased(commission);

  it('a sale invoices it; the receipts that pay it in full close it and release the commission', async () => {
    await send(voucher(20, 'sales', '10000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await orderState(o)).toBe('invoiced');
    await send(
      voucher(21, 'receipt', '6000.00', { buyerOrderNo: o.soNo }),
      voucher(22, 'receipt', '4000.00', { buyerOrderNo: o.soNo }),
    );
    expect(await reconcile()).toMatchObject({ linked: 2 });
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'paid 4000.00' });
    expect(await orderState(o)).toBe('closed');
    expect(await released()).toBe(true);
    expect(await paidEvents(o)).toBe(1);
  });

  it('a receipt gone from Tally is undone: the order reopens and the commission is withdrawn', async () => {
    await snapshotWithout(22);
    expect(await voucherState(22)).toMatchObject({ state: 'tombstoned' });
    expect(await reconcile()).toMatchObject({ undone: 1, reversed: 1 });
    expect(await voucherState(22)).toMatchObject({ state: 'reversed' });
    expect(await paymentsOf(22)).toEqual({ count: 2, sum: '0.00' });
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'due 0.00' });
    expect(await orderState(o)).toBe('invoiced');
    expect(await released()).toBe(false);
    const [tombstone] = await asMigrator(
      (m) => m<{ reversed: boolean }[]>`
        select reversal_applied_at is not null as reversed from tally_voucher_tombstones
         where voucher_guid = ${guid(22)}`,
    );
    expect(tombstone?.reversed).toBe(true);
  });

  it('the sale gone from Tally takes the order back to dispatched', async () => {
    await snapshotWithout(20, 22);
    expect(await reconcile()).toMatchObject({ undone: 1, reversed: 1 });
    expect(await orderState(o)).toBe('dispatched');
    expect(await linkOf(20)).toEqual([]);
  });

  it('a purchase gone from Tally is reversed without touching any order', async () => {
    await send(voucher(23, 'purchase', '90.00'));
    await snapshotWithout(20, 22, 23);
    expect(await reconcile()).toMatchObject({ reversed: 1, undone: 0 });
    expect(await voucherState(23)).toMatchObject({ state: 'reversed' });
  });
});

describe('a commission is released only by receipts paying what is owed after credit notes (finding 8)', () => {
  // The owner's decision of 01-12-2026 on review finding 8: a credit note alone never releases a
  // referral partner's commission, nor emits finance.order.paid, even when it leaves the order
  // owing nothing; receipts that pay the rest after a credit note do, once.
  const lakh = { advance: '60000.00', balance: '40000.00' };

  it('a credit note leaving nothing owed after the receipts releases nothing and emits nothing', async () => {
    const o = await order({ amounts: lakh });
    const commission = await accrueCommission(o, 2);
    await send(voucher(140, 'receipt', '90000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    await send(voucher(141, 'credit_note', '10000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await milestones(o)).toEqual({ advance: 'paid 60000.00', balance: 'paid 40000.00' });
    expect(await commissionReleased(commission)).toBe(false);
    expect(await paidEvents(o)).toBe(0);
    // Nor does the withdrawing definer release it when Accounts call it again.
    await asPrincipal(accounts, ({ tx }) =>
      tx.execute(sql`select app.recon_commission(${o.id}::uuid)`),
    );
    expect(await commissionReleased(commission)).toBe(false);
  });

  it('receipts paying the rest after a credit note release it once and emit the event once', async () => {
    const o = await order({ amounts: lakh });
    const commission = await accrueCommission(o, 3);
    await send(voucher(142, 'credit_note', '10000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    await send(voucher(143, 'receipt', '50000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await commissionReleased(commission)).toBe(false);
    expect(await paidEvents(o)).toBe(0);
    await send(voucher(144, 'receipt', '40000.00', { buyerOrderNo: o.soNo }));
    expect(await reconcile()).toMatchObject({ linked: 1 });
    expect(await milestones(o)).toEqual({ advance: 'paid 60000.00', balance: 'paid 40000.00' });
    expect(await commissionReleased(commission)).toBe(true);
    expect(await paidEvents(o)).toBe(1);
    // The event delivered again applies nothing and emits nothing more.
    expect(await reconcile()).toEqual({ linked: 0, queued: 0, undone: 0, reversed: 0 });
    expect(await paidEvents(o)).toBe(1);
  });
});

describe('a voucher changed in Tally', () => {
  it('undoes its old link and applies it again as it now stands', async () => {
    const o = await order();
    const first = voucher(30, 'receipt', '6000.00', { buyerOrderNo: o.soNo });
    await send(first);
    await reconcile();
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'pending 0.00' });
    alterId += 1;
    await send({ ...first, alterId, amount: '2500.00' });
    expect(await voucherState(30)).toMatchObject({ state: 'received' });
    expect(await reconcile()).toMatchObject({ undone: 1, linked: 1 });
    expect(await milestones(o)).toEqual({ advance: 'part_paid 2500.00', balance: 'pending 0.00' });
    expect(await paymentsOf(30)).toEqual({ count: 3, sum: '2500.00' });
  });
});

describe('finance.recon.link and finance.recon.unlink (Accounts, from the review queue)', () => {
  let o: OrderMade;
  let voucherId: string;

  beforeAll(async () => {
    o = await order();
    await send(voucher(40, 'receipt', '6500.00', { buyerOrderNo: 'NO SUCH ORDER' }));
    await reconcile();
    voucherId = (await voucherState(40))?.id ?? '';
  });

  const input = async (refId = o.id) => ({
    entityId: E,
    voucherId,
    refType: 'sales_order' as const,
    refId,
    shown: await shownMatch(voucherId, refId),
  });

  it('is refused without finance.recon.write, in another company, and to the platform', async () => {
    expect(await failure(salesLead, linkVoucher, await input())).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(accountsOther, linkVoucher, await input(), [1])).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(workers(), linkVoucher, await input())).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(accounts, reconcileVouchers, { entityId: E })).toMatchObject({
      code: 'forbidden',
    });
    const unlink = { entityId: E, voucherId, linkId: newId() };
    expect(await failure(salesLead, unlinkVoucher, unlink)).toMatchObject({ code: 'forbidden' });
    expect(await failure(accountsOther, unlinkVoucher, unlink, [1])).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(workers(), reconcileVouchers, { entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
  });

  it('refuses a receipt for an order that owes nothing', async () => {
    const small = await order();
    await asMigrator(
      (
        m,
      ) => m`update payment_milestones set state = 'waived', waived_at = now(), waived_by = ${accounts.id},
                 waive_reason = 'test' where sales_order_id = ${small.id}`,
    );
    expect(await failure(accounts, linkVoucher, await input(small.id))).toEqual({
      code: 'conflict',
      reason: 'reconciliation_over_balance',
    });
    expect(await voucherState(40)).toMatchObject({ state: 'unlinked' });
  });

  it('links the voucher by hand and pays the milestones; unlinking takes it all back', async () => {
    const linked: VoucherLinkDto = await executeCommand(
      accounts,
      { entityIds: [E] },
      linkVoucher,
      await input(),
    );
    expect(linked).toMatchObject({ orderId: o.id, method: 'manual', applied: '6500.00' });
    expect(await voucherState(40)).toMatchObject({ state: 'linked' });
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'part_paid 500.00' });
    // Linked already: the refusal says to which order and by whom.
    expect(await refusal(accounts, linkVoucher, await input())).toEqual({
      code: 'conflict',
      reason: 'reconciliation_record_matched',
      changed: {
        what: 'record_matched',
        order: o.soNo,
        by: await nameOf(accounts),
        automatic: false,
      },
    });
    await unlinkNow(voucherId);
    expect(await voucherState(40)).toMatchObject({ state: 'unlinked' });
    expect(await milestones(o)).toEqual({ advance: 'due 0.00', balance: 'pending 0.00' });
    expect(await paymentsOf(40)).toEqual({ count: 4, sum: '0.00' });
    const audited = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where actor_principal_id = ${accounts.id} and outcome = 'ok'
           and aggregate_type = 'tally_voucher' and aggregate_id = ${voucherId}`,
    );
    expect(audited[0]?.n).toBe(2);
  });

  it('refuses a voucher of another company as not found', async () => {
    const elsewhere = { entityId: E, voucherId: newId(), linkId: newId() };
    expect(await failure(accounts, unlinkVoucher, elsewhere)).toEqual({
      code: 'not_found',
      reason: 'reconciliation_voucher_missing',
    });
  });

  it('undoes only the link the person was shown, not one a colleague made since', async () => {
    const colleague = await createTestPrincipal('accounts', [E]);
    const [a, b] = [await order(), await order()];
    await send(voucher(41, 'receipt', '1000.00', { buyerOrderNo: 'NO SUCH ORDER' }));
    await reconcile();
    const receipt = (await voucherState(41))?.id ?? '';
    const linkTo = async (person: Principal, refId: string) =>
      executeCommand(person, { entityIds: [E] }, linkVoucher, {
        entityId: E,
        voucherId: receipt,
        refType: 'sales_order',
        refId,
        shown: await shownMatch(receipt, refId),
      });
    await linkTo(accounts, a.id);
    // What the first person's list says, and so what their question names: linked to order A.
    const page = await asPrincipal(accounts, (ctx) => listLinkedVouchers(ctx, { entityId: E }));
    const shown = page.items.find((v) => v.voucherId === receipt);
    expect(shown?.orderId).toBe(a.id);
    const asked = { entityId: E, voucherId: receipt, linkId: shown?.linkId ?? '' };

    // The colleague moves the receipt to order B, where it belongs.
    await executeCommand(colleague, { entityIds: [E] }, unlinkVoucher, asked);
    const moved = await linkTo(colleague, b.id);
    const by = await nameOf(colleague);
    expect(await refusal(accounts, unlinkVoucher, asked)).toEqual({
      code: 'conflict',
      reason: 'reconciliation_link_changed',
      changed: { what: 'match_moved', order: b.soNo, by, automatic: false },
    });
    expect(await milestones(b)).toMatchObject({ advance: 'part_paid 1000.00' });
    expect((await linkOf(41)).map((l) => l.sales_order_id)).toEqual([b.id]);

    // Unlinked by the colleague and linked to nothing yet, it is refused the same way.
    const now = { ...asked, linkId: moved.linkId ?? '' };
    await executeCommand(colleague, { entityIds: [E] }, unlinkVoucher, now);
    expect(await refusal(accounts, unlinkVoucher, now)).toEqual({
      code: 'conflict',
      reason: 'reconciliation_link_changed',
      changed: { what: 'match_undone', by, automatic: false },
    });
    expect(await paymentsOf(41)).toEqual({ count: 4, sum: '0.00' });
  });
});

describe('tally.batch.ingest asks for reconciliation only for what can be reconciled', () => {
  const batchEvents = async (): Promise<number> => {
    const [cursor] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from tally_cursors where tally_company = ${COMPANY}`,
    );
    const [row] = await asOutboxPublisher(
      (p) => p<{ n: number }[]>`
        select count(*)::int as n from outbox_events
         where type = 'tally.batch.ingested' and aggregate_id = ${cursor?.id ?? ''}`,
    );
    return row?.n ?? 0;
  };

  it('a batch with no sale, receipt or credit note emits nothing', async () => {
    const before = await batchEvents();
    await send(voucher(50, 'purchase', '10.00'));
    expect(await batchEvents()).toBe(before);
    await send(voucher(51, 'receipt', '10.00', { buyerOrderNo: 'NOT AN ORDER' }));
    expect(await batchEvents()).toBe(before + 1);
    await reconcile();
  });
});

describe('the review queue (finance.recon.write)', () => {
  /** The pages of a company's waiting vouchers until one is found. */
  async function waitingVoucher(voucherId: string) {
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const found: ReconQueuePageDto = await asPrincipal(accounts, (ctx) =>
        listReconQueue(ctx, { entityId: E, limit: 100, cursor }),
      );
      const item = found.items.find((v) => v.voucherId === voucherId);
      if (item !== undefined || found.nextCursor === null) return item;
      cursor = found.nextCursor;
    }
    return undefined;
  }

  it('lists a waiting receipt with the orders it could belong to, and finds an order by number', async () => {
    const name = `Reconciliation queue dealer ${RUN}`;
    const first = await order({ gstin: gstin(5), name });
    const second = await order({ accountId: first.accountId });
    await send(voucher(60, 'receipt', '500.00', { partyGstin: gstin(5) }));
    await reconcile();
    const voucherId = (await voucherState(60))?.id ?? '';
    const item = await waitingVoucher(voucherId);
    expect(item).toMatchObject({ state: 'unlinked', amount: '500.00', restricted: false });
    expect(item?.candidates.map((c) => c.orderId).sort()).toEqual([first.id, second.id].sort());
    expect(item?.candidates.every((c) => c.customerName === name && c.owed === '10000.00')).toBe(
      true,
    );
    const targets: ReconCandidateDto[] = await asPrincipal(accounts, (ctx) =>
      searchReconTargets(ctx, { entityId: E, number: second.soNo.toLowerCase() }),
    );
    expect(targets).toEqual([
      expect.objectContaining({
        orderId: second.id,
        refType: 'sales_order',
        method: 'buyer_order_no',
      }),
    ]);
    // Linked by hand, it leaves the waiting list for the linked one.
    await executeCommand(accounts, { entityIds: [E] }, linkVoucher, {
      entityId: E,
      voucherId,
      refType: 'sales_order',
      refId: second.id,
      shown: await shownMatch(voucherId, second.id),
    });
    expect(await waitingVoucher(voucherId)).toBeUndefined();
    const linked: LinkedVoucherPageDto = await asPrincipal(accounts, (ctx) =>
      listLinkedVouchers(ctx, { entityId: E, limit: 25 }),
    );
    expect(linked.items.find((v) => v.voucherId === voucherId)).toMatchObject({
      orderId: second.id,
      soNo: second.soNo,
      method: 'manual',
      applied: '500.00',
    });
  });

  const search = (who: Principal, q: string, entityId = E) =>
    asPrincipal(who, (ctx) => searchReconOrders(ctx, { entityId, q }));
  const find = (who: Principal, voucherId: string, entityId = E) =>
    asPrincipal(who, (ctx) => readReconVoucher(ctx, { entityId, voucherId }));

  it('finds the orders of a customer, or with part of an order’s or a proforma’s number', async () => {
    const name = `Orders ${RUN} dealer`;
    const first = await order({ name });
    const second = await order({ accountId: first.accountId, state: 'dispatched' });
    const closed = await order({ accountId: first.accountId, state: 'closed' });
    const cancelled = await order({ accountId: first.accountId });
    const proformaNo = `TC3/PI/${RUN}/ORDERS`;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update sales_orders set state = 'cancelled', cancel_reason = 'tc3 test'
                  where id = ${cancelled.id}`;
        await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id,
                   place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, created_by)
          values (${newId()}, ${E}, ${proformaNo}, '2026-27', ${first.id}, '08', 'intra', 10000, 0, 0,
                  0, 0, 0, 10000, ${accounts.id})`;
      }),
    );
    const byName = await search(accounts, `orders ${RUN}`);
    expect(byName.more).toBe(false);
    // Neither a closed nor a cancelled order can take a record.
    expect(byName.items.map((o) => o.orderId).sort()).toEqual([first.id, second.id].sort());
    expect(byName.items.map((o) => o.orderId)).not.toContain(closed.id);
    expect(byName.items.find((o) => o.orderId === first.id)).toEqual({
      orderId: first.id,
      soNo: first.soNo,
      orderState: 'confirmed',
      customerName: name,
      village: null,
      // The balance waits for the dispatch: owed, and not due.
      owed: '10000.00',
      noteRoom: '10000.00',
      dueNow: '6000.00',
      payment: { label: 'Advance', owed: '6000.00' },
    });
    const only = async (q: string) => (await search(accounts, q)).items.map((o) => o.orderId);
    expect(await only(second.soNo.slice(-6).toLowerCase())).toContain(second.id);
    expect(await only(`pi/${RUN}/ord`)).toEqual([first.id]);
    expect(await only('%%')).toEqual([]);
    expect(await only(closed.soNo)).toEqual([]);
  });

  it('answers what an order owes as the candidates do, with a plan and without one', async () => {
    const planned = await order({ gstin: gstin(6), name: `Owes ${RUN} dealer` });
    const none = await order({ accountId: planned.accountId });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from payment_milestones where sales_order_id = ${none.id}`;
        await tx`update payment_milestones set paid_amount = 1000, state = 'part_paid'
                  where id = ${planned.advance}`;
      }),
    );
    await send(voucher(61, 'receipt', '5000.00', { partyGstin: gstin(6) }));
    await reconcile();
    const { voucher: record } = await find(accounts, (await voucherState(61))?.id ?? '');
    const { items } = await search(accounts, `Owes ${RUN}`);
    expect(record.candidates).toHaveLength(2);
    for (const c of record.candidates) {
      expect(items.find((o) => o.orderId === c.orderId)?.owed).toBe(c.owed);
    }
    expect(items.find((o) => o.orderId === none.id)).toMatchObject({
      owed: '10000.00',
      dueNow: '0.00',
      payment: null,
    });
    expect(items.find((o) => o.orderId === planned.id)).toMatchObject({
      owed: '9000.00',
      dueNow: '5000.00',
      payment: { label: 'Advance', owed: '5000.00' },
    });
  });

  it('names the orders that owe nearest to a record’s sum, never another company’s', async () => {
    // Sums far from any other test's, so the nearest are this test's own.
    const base = 700_000_000 + Math.floor(Math.random() * 100_000) * 100;
    const rupees = (n: number) => (base + n).toFixed(2);
    const owing = (n: number) =>
      order({ amounts: { advance: rupees(n), balance: '1.00' }, name: `Near ${RUN}` });
    const exact = await owing(0);
    const above = await owing(3);
    const below = await owing(-5);
    const farther = await owing(9);
    // Two payments due that come to the sum together, neither near it alone.
    const together = await order({
      amounts: { advance: rupees(-1000), balance: '1002.00' },
      name: `Near ${RUN}`,
    });
    const elsewhere = await order({ amounts: { advance: rupees(0), balance: '1.00' } });
    const closed = await order({
      amounts: { advance: rupees(0), balance: '1.00' },
      state: 'closed',
    });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update payment_milestones set state = 'due', due_on = '2026-11-01'
                  where id = ${together.balance}`;
        await tx`update sales_orders set entity_id = 1 where id = ${elsewhere.id}`;
        await tx`update payment_milestones set entity_id = 1 where sales_order_id = ${elsewhere.id}`;
      }),
    );
    try {
      await send(voucher(62, 'receipt', rupees(0)));
      await reconcile();
      const voucherId = (await voucherState(62))?.id ?? '';
      const { voucher: record, near } = await find(accounts, voucherId);
      expect(record).toMatchObject({ voucherId, amount: rupees(0), candidates: [] });
      expect(near.map((o) => [o.orderId, o.difference])).toEqual([
        [exact.id, '0.00'],
        [together.id, '2.00'],
        [above.id, '3.00'],
        [below.id, '5.00'],
        [farther.id, '9.00'],
      ]);
      for (const o of near) {
        expect([elsewhere.id, closed.id]).not.toContain(o.orderId);
        expect(o.customerName).toBe(`Near ${RUN}`);
      }
      // The Executive reads both companies; the record's company alone is looked in.
      const byExec = (await find(exec, voucherId)).near.map((o) => o.orderId);
      expect(byExec).toEqual(near.map((o) => o.orderId));
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update sales_orders set entity_id = ${E} where id = ${elsewhere.id}`;
          await tx`update payment_milestones set entity_id = ${E} where sales_order_id = ${elsewhere.id}`;
        }),
      );
    }
  });

  it('opens a record only while it waits, and only for its company', async () => {
    const o = await order();
    await send(voucher(63, 'receipt', '100.00', { buyerOrderNo: o.soNo }));
    await send(voucher(64, 'receipt', '100.00'));
    await reconcile();
    const [linked, waits] = [
      (await voucherState(63))?.id ?? '',
      (await voucherState(64))?.id ?? '',
    ];
    const missing = {
      code: 'not_found',
      details: { reason: 'reconciliation_voucher_missing' },
    };
    await expect(find(accounts, linked)).rejects.toMatchObject(missing);
    await expect(find(exec, waits, 1)).rejects.toMatchObject(missing);
    await expect(find(accountsOther, waits, 1)).rejects.toMatchObject(missing);
    await expect(find(accountsOther, waits)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(search(accountsOther, 'TC3')).rejects.toMatchObject({ code: 'forbidden' });
    for (const role of ['general_manager', 'sales_team_lead', 'tele_caller_lc'] as const) {
      const who = await createTestPrincipal(role, [E]);
      await expect(find(who, waits)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(search(who, 'TC3')).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('counts Tally work’s tabs as their lists hold them', async () => {
    const o = await order();
    await send(voucher(65, 'receipt', '100.00', { buyerOrderNo: o.soNo }));
    await send(voucher(66, 'receipt', '100.00'));
    await reconcile();
    const every = async (
      list: (
        cursor: string | undefined,
      ) => Promise<{ items: readonly unknown[]; nextCursor: string | null }>,
    ) => {
      let n = 0;
      let cursor: string | undefined;
      for (;;) {
        const page = await list(cursor);
        n += page.items.length;
        if (page.nextCursor === null) return n;
        cursor = page.nextCursor;
      }
    };
    const as = <T>(fn: (ctx: Parameters<typeof listReconQueue>[0]) => Promise<T>) =>
      asPrincipal(accounts, fn);
    const counts = await as((ctx) => readTallyWorkCounts(ctx, { entityId: E }));
    expect(counts.toMatch).toBeGreaterThan(0);
    expect(counts.toMatch).toBe(
      await every((cursor) =>
        as((ctx) => listReconQueue(ctx, { entityId: E, limit: 100, cursor })),
      ),
    );
    expect(counts.matched).toBeGreaterThan(0);
    expect(counts.matched).toBe(
      await every((cursor) =>
        as((ctx) => listLinkedVouchers(ctx, { entityId: E, limit: 100, cursor })),
      ),
    );
    expect(counts.heldChecks).toBe((await as((ctx) => listHeldTallySnapshots(ctx))).length);

    // With a search both lists of records count what it finds in them; the checks have none.
    const q = `TC3-S${RUN}`;
    await send(
      voucher(67, 'receipt', '100.00', { buyerOrderNo: o.soNo, voucherNo: `${q}/1` }),
      voucher(68, 'receipt', '100.00', { voucherNo: `${q}/2` }),
      voucher(69, 'receipt', '100.00', { partyName: `Dealer ${q.toLowerCase()}` }),
    );
    await reconcile();
    const found = await as((ctx) => readTallyWorkCounts(ctx, { entityId: E, q }));
    expect(found).toMatchObject({ toMatch: 2, matched: 1, heldChecks: counts.heldChecks });
    expect((await as((ctx) => listReconQueue(ctx, { entityId: E, q }))).items).toHaveLength(2);
    expect((await as((ctx) => listLinkedVouchers(ctx, { entityId: E, q }))).items).toHaveLength(1);
  });

  it('says when Tally was last read, to whoever matches its records and nobody else', async () => {
    const read = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) => readTallyLastRead(ctx, { entityId }));
    const report = (
      at: string | null,
      reachable: boolean | null,
      problem: string | null,
      book = COMPANY,
    ) =>
      asMigrator(
        (m) => m`update tally_connector_companies
                    set reported_at = ${at}, reachable = ${reachable}, problem = ${problem}
                  where tally_company = ${book} and entity_id = ${E}`,
      );
    const before = await asMigrator(
      (m) => m<
        { book: string; at: string | null; reachable: boolean | null; problem: string | null }[]
      >`
        select tally_company as book, reported_at::text as at, reachable, problem
          from tally_connector_companies where entity_id = ${E}`,
    );
    const others = before.filter((b) => b.book !== COMPANY);
    expect(before).toHaveLength(others.length + 1);
    const second = `TC3 ${RUN} second book`;
    const [mine] = await asMigrator(
      (m) => m<{ connector_id: string; created_by: string }[]>`
        select connector_id, created_by from tally_connector_companies
         where tally_company = ${COMPANY}`,
    );
    if (mine === undefined) throw new Error('the book is missing');
    try {
      // Every other suite's book is read later than any batch of this run, and then this one.
      for (const { book } of others) await report('2098-12-01T06:00:00Z', true, null, book);
      await report('2098-11-20T06:00:00Z', true, null);
      const named = others.length === 0 ? null : COMPANY;
      expect(await read(accounts)).toEqual({
        entityId: E,
        lastReadAt: '2098-11-20T06:00:00.000Z',
        book: named,
      });
      expect(await read(exec)).toEqual(await read(accounts));
      // A look that could not read Tally is no reading: the last records sent are.
      for (const [reachable, problem] of [
        [false, null],
        [true, 'tally_behind_bos'],
      ] as const) {
        await report('2098-11-21T06:00:00Z', reachable, problem);
        const { lastReadAt } = await read(accounts);
        expect(lastReadAt).not.toBeNull();
        expect(Date.parse(lastReadAt ?? '')).toBeLessThan(Date.parse('2098-01-01'));
      }
      // Of several books the one furthest behind is said, by its name: a second one read five days
      // before the first, though the first was read a moment ago; and one never read before that.
      await report('2098-11-20T06:00:00Z', true, null);
      await asMigrator(
        (m) => m`insert into tally_connector_companies
                   (connector_id, tally_company, entity_id, reachable, reported_at, created_by)
                 values (${mine.connector_id}, ${second}, ${E}, true, '2098-11-15T06:00:00Z',
                         ${mine.created_by})`,
      );
      expect(await read(accounts)).toEqual({
        entityId: E,
        lastReadAt: '2098-11-15T06:00:00.000Z',
        book: second,
      });
      await report('2098-11-21T06:00:00Z', false, null, second);
      expect(await read(accounts)).toEqual({ entityId: E, lastReadAt: null, book: second });
    } finally {
      // Left as it was: the hourly check would raise a book that went back, in the web suite too.
      await asMigrator(
        (m) => m`delete from tally_connector_companies where tally_company = ${second}`,
      );
      for (const b of before) await report(b.at, b.reachable, b.problem, b.book);
    }
    await expect(read(salesLead)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(read(accountsOther)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(accountsOther, (ctx) => readTallyWorkCounts(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(salesLead, (ctx) => readTallyWorkCounts(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('finds the waiting and the matched by part of a number or of a party’s name', async () => {
    const so = await order();
    const names = (n: number) => ({
      voucherNo: `F${RUN}-${String(n)}`,
      partyName: `Findable ${RUN} ${n % 2 === 0 ? 'Even' : '100%'} Traders`,
      buyerOrderNo: 'NOT AN ORDER',
    });
    await send(...[161, 162, 163].map((n) => voucher(n, 'receipt', '100.00', names(n))));
    await reconcile();
    const idOf = async (n: number) => (await voucherState(n))?.id ?? '';
    const [a, b, c] = [await idOf(161), await idOf(162), await idOf(163)];
    const found = async (q: string, who = accounts) =>
      (await asPrincipal(who, (ctx) => listReconQueue(ctx, { entityId: E, q }))).items.map(
        (v) => v.voucherId,
      );
    expect((await found(`f${RUN.toLowerCase()}-`)).sort()).toEqual([a, b, c].sort());
    expect(await found(`${RUN}-162`)).toEqual([b]);
    // A percent sign in a name is a percent sign.
    expect((await found(`${RUN} 100% tr`)).sort()).toEqual([a, c].sort());
    expect(await found(`${RUN}%Traders`)).toEqual([]);
    // A page at a time, the search with it.
    const pages: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await asPrincipal(accounts, (ctx) =>
        listReconQueue(ctx, { entityId: E, q: `F${RUN}`, limit: 1, cursor }),
      );
      pages.push(...page.items.map((v) => v.voucherId));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(pages.sort()).toEqual([a, b, c].sort());
    await expect(found(`F${RUN}`, accountsOther)).rejects.toMatchObject({ code: 'forbidden' });

    // Matched, it is found among those and no longer among the waiting.
    await executeCommand(accounts, { entityIds: [E] }, linkVoucher, {
      entityId: E,
      voucherId: b,
      refType: 'sales_order',
      refId: so.id,
      shown: await shownMatch(b, so.id),
    });
    expect((await found(`F${RUN}`)).sort()).toEqual([a, c].sort());
    const matched = await asPrincipal(accounts, (ctx) =>
      listLinkedVouchers(ctx, { entityId: E, q: `findable ${RUN}` }),
    );
    expect(matched.items.map((v) => v.voucherId)).toEqual([b]);
  });

  it('is refused without finance.recon.write and in another company', async () => {
    await expect(
      asPrincipal(salesLead, (ctx) => listReconQueue(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(accountsOther, (ctx) => listLinkedVouchers(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('dealer outstanding from Tally (question 11 (a))', () => {
  interface Position {
    outstanding: string;
    as_of: string | null;
    oldest_unpaid_invoice_date: string | null;
    oldest_unpaid_invoice_no: string | null;
    confirmed_unpaid: string;
  }
  const position = async (accountId: string): Promise<Position | undefined> => {
    const [row] = await asPrincipal(
      accounts,
      async ({ tx }) =>
        (await tx.execute(sql`
          select outstanding::numeric(14, 2)::text as outstanding, as_of::text as as_of,
                 oldest_unpaid_invoice_date::text as oldest_unpaid_invoice_date,
                 oldest_unpaid_invoice_no, confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid
            from app.dealer_credit_position(${E}::smallint, ${accountId}::uuid, null)`)) as unknown as Position[],
    );
    return row;
  };
  const ledger = (n: number, over: Partial<TallyLedger>): TallyLedger => {
    alterId += 1;
    return {
      guid: guid(n),
      alterId,
      name: `Ledger ${n.toString()}`,
      parent: 'Sundry Debtors',
      gstin: null,
      openingBalance: '0.00',
      closingBalance: '0.00',
      asOf: '2026-11-25',
      ...over,
    };
  };

  it("reads the dealer's Tally balance by GSTIN, else by name, and the oldest linked invoice still owed", async () => {
    const byGstin = await order({
      gstin: gstin(7),
      name: `Tally dealer ${RUN} one`,
      state: 'dispatched',
    });
    const byName = await order({ name: `Tally dealer ${RUN} two` });
    await sendWith(
      [voucher(70, 'sales', '10000.00', { buyerOrderNo: byGstin.soNo })],
      [
        ledger(71, { name: 'Some other name', gstin: gstin(7), closingBalance: '-12345.50' }),
        ledger(72, { name: `TALLY DEALER ${RUN} TWO`, closingBalance: '-800.00' }),
      ],
    );
    await reconcile();
    expect(await position(byGstin.accountId)).toEqual({
      outstanding: '12345.50',
      as_of: '2026-11-25',
      oldest_unpaid_invoice_date: '2026-11-20',
      oldest_unpaid_invoice_no: 'TC3/70',
      // Invoiced: Tally's balance holds it already.
      confirmed_unpaid: '0.00',
    });
    expect(await position(byName.accountId)).toMatchObject({
      outstanding: '800.00',
      oldest_unpaid_invoice_date: null,
      // Confirmed with no sale linked yet: not in Tally's balance.
      confirmed_unpaid: '10000.00',
    });
    const page: DealerCreditPageDto = await asPrincipal(accounts, (ctx) =>
      listDealerCredit(ctx, { entityId: E, limit: 1 }),
    );
    expect(page.fromTally).toBe(true);
  });

  const enter = (accountId: string, outstanding: string) => ({
    entityId: E,
    accountId,
    outstanding,
    oldestUnpaidInvoiceDate: '2026-10-05',
    oldestUnpaidInvoiceNo: 'OLD/1',
    asOf: '2026-11-25',
  });

  it('refuses an outstanding entered by hand for a dealer whose ledger Tally holds', async () => {
    const dealer = await order({ gstin: gstin(10), name: `Tally dealer ${RUN} three` });
    await sendWith([], [ledger(100, { gstin: gstin(10), closingBalance: '-100.00' })]);
    expect(
      await failure(accounts, recordDealerOutstanding, enter(dealer.accountId, '100.00')),
    ).toEqual({ code: 'conflict', reason: 'outstanding_from_tally' });
  });

  it('keeps the figure entered by hand for a dealer whose ledger Tally does not hold, and says so', async () => {
    const name = `Tally dealer ${RUN} four`;
    const dealer = await order({ name });
    // A namesake's ledger carrying another dealer's GSTIN is not this dealer's.
    await sendWith([], [ledger(101, { name, gstin: gstin(11), closingBalance: '-99999.00' })]);
    expect(await position(dealer.accountId)).toMatchObject({ outstanding: '0.00', as_of: null });
    await executeCommand(
      accounts,
      { entityIds: [E] },
      recordDealerOutstanding,
      enter(dealer.accountId, '2500.00'),
    );
    expect(await position(dealer.accountId)).toMatchObject({
      outstanding: '2500.00',
      as_of: '2026-11-25',
      oldest_unpaid_invoice_date: '2026-10-05',
      oldest_unpaid_invoice_no: 'OLD/1',
    });
    let cursor: string | undefined;
    let row: DealerCreditPageDto['items'][number] | undefined;
    for (let page = 0; page < 20 && row === undefined; page += 1) {
      const found: DealerCreditPageDto = await asPrincipal(accounts, (ctx) =>
        listDealerCredit(ctx, { entityId: E, limit: 100, cursor }),
      );
      row = found.items.find((r) => r.accountId === dealer.accountId);
      if (found.nextCursor === null) break;
      cursor = found.nextCursor;
    }
    expect(row).toMatchObject({ fromTally: false, outstanding: '2500.00' });
  });

  it("dates the oldest unpaid invoice from the dealer's Tally sales the balance still covers", async () => {
    const dealer = await order({ gstin: gstin(12), name: `Tally dealer ${RUN} five` });
    // Three sales before the BOS linked anything; the balance covers the newest two.
    await sendWith(
      [
        { ...voucher(110, 'sales', '1000.00', { partyGstin: gstin(12) }), date: '2026-09-01' },
        { ...voucher(111, 'sales', '1000.00', { partyGstin: gstin(12) }), date: '2026-10-01' },
        { ...voucher(112, 'sales', '1000.00', { partyGstin: gstin(12) }), date: '2026-11-01' },
      ],
      [ledger(113, { gstin: gstin(12), closingBalance: '-1500.00' })],
    );
    expect(await position(dealer.accountId)).toMatchObject({
      outstanding: '1500.00',
      oldest_unpaid_invoice_date: '2026-10-01',
      oldest_unpaid_invoice_no: 'TC3/111',
    });
    await reconcile();
  });
});

describe('a waiting payment whose moment has come falls due (the review of 29-11-2026)', () => {
  it('a payment taken back after the dispatch is due again, not waiting', async () => {
    const o = await order({ state: 'dispatched' });
    await send(voucher(120, 'receipt', '10000.00', { buyerOrderNo: o.soNo }));
    await reconcile();
    expect(await milestones(o)).toEqual({ advance: 'paid 6000.00', balance: 'paid 4000.00' });
    const voucherId = (await voucherState(120))?.id ?? '';
    await unlinkNow(voucherId);
    const [balance] = await asMigrator(
      (m) => m<{ state: string; due_on: string | null }[]>`
        select state, due_on::text from payment_milestones where id = ${o.balance}`,
    );
    expect(balance?.state).toBe('due');
    expect(balance?.due_on).not.toBeNull();
  });

  it('a days-after-invoice payment falls due once its sale is linked and its days have passed', async () => {
    const o = await order({ state: 'dispatched', balanceAfterInvoiceDays: 15 });
    await send({
      ...voucher(121, 'sales', '10000.00', { buyerOrderNo: o.soNo }),
      date: '2026-11-01',
    });
    await reconcile();
    const [balance] = await asMigrator(
      (m) => m<{ state: string; due_on: string | null }[]>`
        select state, due_on::text from payment_milestones where id = ${o.balance}`,
    );
    expect(balance).toEqual({ state: 'due', due_on: '2026-11-16' });
  });
});

describe('two at once (the review of 29-11-2026)', () => {
  it('two matchers of one company apply a voucher once', async () => {
    const o = await order();
    await send(voucher(130, 'receipt', '2000.00', { buyerOrderNo: o.soNo }));
    const call = () =>
      executeCommand(workers(), { entityIds: [E] }, reconcileVouchers, { entityId: E });
    const [first, second] = await Promise.all([call(), call()]);
    expect(first.linked + second.linked).toBe(1);
    expect(await paymentsOf(130)).toEqual({ count: 1, sum: '2000.00' });
    expect(await milestones(o)).toEqual({ advance: 'part_paid 2000.00', balance: 'pending 0.00' });
  });

  it("two of Accounts' links of one voucher apply it once", async () => {
    const o = await order();
    await send(voucher(131, 'receipt', '3000.00', { buyerOrderNo: 'NOT AN ORDER' }));
    await reconcile();
    const voucherId = (await voucherState(131))?.id ?? '';
    const shown = await shownMatch(voucherId, o.id);
    const link = () =>
      executeCommand(accounts, { entityIds: [E] }, linkVoucher, {
        entityId: E,
        voucherId,
        refType: 'sales_order',
        refId: o.id,
        shown,
      });
    const results = await Promise.allSettled([link(), link()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await paymentsOf(131)).toEqual({ count: 1, sum: '3000.00' });
  });
});

describe('a match applies what the page said, or nothing', () => {
  /** A receipt waiting to be matched, and what the page says of it beside the order. */
  async function waiting(n: number, amount: string, o: OrderMade) {
    await send(voucher(n, 'receipt', amount, { buyerOrderNo: 'NOT AN ORDER' }));
    await reconcile();
    const voucherId = (await voucherState(n))?.id ?? '';
    const [item] = (
      await asPrincipal(accounts, (ctx) => readReconVoucher(ctx, { entityId: E, voucherId }))
    ).near.filter((near) => near.orderId === o.id);
    const { voucher: record } = await asPrincipal(accounts, (ctx) =>
      readReconVoucher(ctx, { entityId: E, voucherId }),
    );
    const shown = await shownMatch(voucherId, o.id);
    // The page's own figures are the ones sent back.
    expect(record).toMatchObject({ version: shown.version, amount: shown.amount });
    if (item !== undefined) expect(item.owed).toBe(shown.owed);
    return {
      entityId: E,
      voucherId,
      refType: 'sales_order' as const,
      refId: o.id,
      shown,
    };
  }

  it('a record changed in Tally since the page was read is not matched, at its old sum or its new', async () => {
    const o = await order();
    const input = await waiting(150, '700.00', o);
    // Tally sends the receipt again with twice the sum; the platform has not taken it up yet.
    await send(voucher(150, 'receipt', '1400.00', { buyerOrderNo: 'NOT AN ORDER' }));
    const changed = {
      code: 'conflict',
      reason: 'reconciliation_record_changed',
      changed: { what: 'record', amount: '1400.00', sameSum: false },
    };
    expect(await refusal(accounts, linkVoucher, input)).toEqual(changed);
    // Nor once the platform has: it waits again, at the new sum.
    await reconcile();
    expect(await voucherState(150)).toMatchObject({ state: 'unlinked' });
    expect(await refusal(accounts, linkVoucher, input)).toEqual(changed);
    expect(await milestones(o)).toEqual({ advance: 'due 0.00', balance: 'pending 0.00' });
    expect(await paymentsOf(150)).toEqual({ count: 0, sum: null });

    // Read again, the new sum is what is matched.
    const again = { ...input, shown: await shownMatch(input.voucherId, o.id) };
    const linked = await executeCommand(accounts, { entityIds: [E] }, linkVoucher, again);
    expect(linked.applied).toBe('1400.00');
  });

  it('a record whose sum alone moved, or its version alone, is refused too', async () => {
    const o = await order();
    const input = await waiting(151, '500.00', o);
    for (const shown of [
      { ...input.shown, amount: '499.99' },
      { ...input.shown, version: input.shown.version - 1 },
    ]) {
      expect(await refusal(accounts, linkVoucher, { ...input, shown })).toMatchObject({
        reason: 'reconciliation_record_changed',
        // Altered in Tally and still of the sum shown is not told as another sum.
        changed: { what: 'record', amount: '500.00', sameSum: shown.amount === '500.00' },
      });
    }
    expect(await voucherState(151)).toMatchObject({ state: 'unlinked' });
  });

  it('a record matched meanwhile is said to be, with its order and by whom, at the same instant too', async () => {
    const colleague = await createTestPrincipal('accounts', [E]);
    const [a, b] = [await order(), await order()];
    const mine = await waiting(154, '400.00', a);
    const theirs = { ...mine, refId: b.id, shown: await shownMatch(mine.voucherId, b.id) };
    const held = await heldCommand<VoucherLinkDto>(colleague, linkVoucher, theirs, {
      entityIds: [E],
    });
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(accounts, linkVoucher, mine);
    });
    expect(met.waited).toBe(true);
    const matched = {
      code: 'conflict',
      reason: 'reconciliation_record_matched',
      changed: {
        what: 'record_matched',
        order: b.soNo,
        by: await nameOf(colleague),
        automatic: false,
      },
    };
    expect(said).toEqual(matched);
    expect(await refusal(accounts, linkVoucher, mine)).toEqual(matched);
    expect(await milestones(a)).toEqual({ advance: 'due 0.00', balance: 'pending 0.00' });
    expect(await milestones(b)).toMatchObject({ advance: 'part_paid 400.00' });
    // Who may match in another company is told neither the order nor the person.
    expect(await refusal(accountsOther, linkVoucher, mine)).toMatchObject({
      code: 'forbidden',
      changed: undefined,
    });
  });

  it('a record the platform matched, or Tally no longer has, is said to be so', async () => {
    const o = await order();
    await send(voucher(155, 'receipt', '300.00', { buyerOrderNo: o.soNo }));
    await reconcile();
    const voucherId = (await voucherState(155))?.id ?? '';
    const input = {
      entityId: E,
      voucherId,
      refType: 'sales_order' as const,
      refId: o.id,
      shown: await shownMatch(voucherId, o.id),
    };
    expect(await refusal(accounts, linkVoucher, input)).toMatchObject({
      reason: 'reconciliation_record_matched',
      changed: { order: o.soNo, by: null, automatic: true },
    });
    const [live] = await asMigrator(
      (m) => m<{ id: string }[]>`select app.recon_live_link(${voucherId}::uuid) as id`,
    );
    await snapshotWithout(155);
    // Gone from Tally: before the platform has undone its match, and after.
    for (const undone of [false, true]) {
      if (undone) await reconcile();
      expect(await refusal(accounts, linkVoucher, input)).toEqual({
        code: 'conflict',
        reason: 'reconciliation_record_gone',
        changed: { what: 'record_gone' },
      });
    }
    expect(
      await refusal(accounts, unlinkVoucher, { entityId: E, voucherId, linkId: live?.id ?? '' }),
    ).toEqual({
      code: 'conflict',
      reason: 'reconciliation_link_changed',
      changed: { what: 'match_undone', by: null, automatic: true },
    });
  });

  it('waits for a colleague paying the same order, then does nothing and says what it owes', async () => {
    const colleague = await createTestPrincipal('accounts', [E]);
    const o = await order();
    const mine = await waiting(152, '1500.00', o);
    const theirs = await waiting(153, '2500.00', o);
    expect([mine.shown.owed, theirs.shown.owed]).toEqual(['10000.00', '10000.00']);
    // Two pages open on one order: the colleague's match is done and not yet committed.
    const held = await heldCommand<VoucherLinkDto>(colleague, linkVoucher, theirs, {
      entityIds: [E],
    });
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(accounts, linkVoucher, mine);
    });
    expect(met.waited).toBe(true);
    expect(met.held.applied).toBe('2500.00');
    expect(said).toEqual({
      code: 'conflict',
      reason: 'reconciliation_order_changed',
      changed: { what: 'order', owed: '7500.00' },
    });
    expect(await milestones(o)).toEqual({ advance: 'part_paid 2500.00', balance: 'pending 0.00' });
    expect(await voucherState(152)).toMatchObject({ state: 'unlinked' });
    // The refusal is a failed call on the trail, not a denied one.
    const [row] = await asMigrator(
      (m) => m<{ outcome: string; error_code: string }[]>`
        select outcome, error_code from audit_logs
         where actor_principal_id = ${accounts.id} and command = 'finance.recon.link'
         order by created_at desc limit 1`,
    );
    expect(row).toEqual({ outcome: 'failed', error_code: 'conflict' });
  });
});

describe('a held Tally check says what confirming it does now', () => {
  const held = async () => {
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from tally_snapshots where tally_company = ${COMPANY} and state = 'held'`,
    );
    return row?.id ?? '';
  };
  const read = (snapshotId: string) =>
    asPrincipal(accounts, (ctx) => listHeldTallyVouchers(ctx, { snapshotId, limit: 50 }));

  it('counts each receipt that pays an order once, and matches what is then undone', async () => {
    const o = await order();
    const twice = await order();
    const sales = Array.from({ length: 21 }, (_, i) => 200 + i);
    await send(
      ...sales.map((n) => voucher(n, 'sales', '100.00')),
      // One receipt across both of its order's payments, two on another order, one on no order.
      voucher(230, 'receipt', '10000.00', { buyerOrderNo: o.soNo }),
      voucher(231, 'receipt', '1000.00', { buyerOrderNo: twice.soNo }),
      voucher(232, 'receipt', '2000.00', { buyerOrderNo: twice.soNo }),
      voucher(233, 'receipt', '50.00', { buyerOrderNo: 'NOT AN ORDER' }),
    );
    await reconcile();
    expect(await paymentsOf(230)).toEqual({ count: 2, sum: '10000.00' });

    await snapshotWithout(...sales, 230, 231, 232, 233);
    const snapshotId = await held();
    expect(await read(snapshotId)).toMatchObject({
      total: 25,
      recordsMarked: 25,
      paymentsUndone: 3,
    });

    // Each record says which order it changes: the receipts', and none for one matched to nothing.
    const changes = async () => {
      const { items } = await read(snapshotId);
      return Object.fromEntries(
        [230, 231, 232, 233, 200].map((n) => [n, items.find((v) => v.guid === guid(n))?.order]),
      );
    };
    expect(await changes()).toEqual({
      230: { id: o.id, soNo: o.soNo },
      231: { id: twice.id, soNo: twice.soNo },
      232: { id: twice.id, soNo: twice.soNo },
      233: null,
      200: null,
    });

    // Accounts take one off its order meanwhile: it is no longer a payment to undo.
    const voucherId = (await voucherState(232))?.id ?? '';
    await unlinkNow(voucherId);
    expect(await read(snapshotId)).toMatchObject({ total: 25, paymentsUndone: 2 });
    expect((await changes())[232]).toBeNull();

    // A receipt linked meanwhile is one more, and a sale read from Tally again after the check was
    // taken (a minute ahead here) is no longer marked.
    const loose = (await voucherState(233))?.id ?? '';
    await executeCommand(accounts, { entityIds: [E] }, linkVoucher, {
      entityId: E,
      voucherId: loose,
      refType: 'sales_order',
      refId: twice.id,
      shown: await shownMatch(loose, twice.id),
    });
    await asMigrator(
      (m) => m`update tally_vouchers set received_at = now() + interval '5 minutes'
                where guid = ${guid(200)}`,
    );
    expect(await read(snapshotId)).toMatchObject({
      total: 25,
      recordsMarked: 24,
      paymentsUndone: 3,
    });
    expect((await changes())[233]).toEqual({ id: twice.id, soNo: twice.soNo });
    // One the confirmation would leave changes no order, matched or not.
    const received = (at: string) =>
      asMigrator(
        (m) => m`update tally_vouchers set received_at = now() + ${at}::interval
                  where guid = ${guid(231)}`,
      );
    await received('5 minutes');
    expect((await changes())[231]).toBeNull();
    await received('0 minutes');

    // Somebody of another company reads neither the check nor its count.
    await expect(
      asPrincipal(accountsOther, (ctx) => listHeldTallyVouchers(ctx, { snapshotId, limit: 50 })),
    ).rejects.toMatchObject({ code: 'not_found' });

    const { mark } = await read(snapshotId);
    // Asked about more records, or about another number of payments, nothing is marked.
    for (const shown of [
      { recordsMarked: 25, paymentsUndone: 3, mark },
      { recordsMarked: 24, paymentsUndone: 2, mark },
    ]) {
      expect(
        await refusal(accounts, confirmTallySnapshot, { entityId: E, snapshotId, shown }),
      ).toEqual({
        code: 'conflict',
        reason: 'tally_snapshot_changed',
        changed: { what: 'check', records: 24, payments: 3, sameCounts: false },
      });
    }
    expect(await voucherState(230)).toMatchObject({ state: 'linked' });

    const done = await executeCommand(accounts, { entityIds: [E] }, confirmTallySnapshot, {
      entityId: E,
      snapshotId,
      shown: { recordsMarked: 24, paymentsUndone: 3, mark },
    });
    expect(done.tombstoned).toBe(24);
    expect(await reconcile()).toMatchObject({ undone: 3, reversed: 24 });
    expect(await milestones(o)).toEqual({ advance: 'due 0.00', balance: 'pending 0.00' });
  });

  it('marks nothing when a match moved to another order, on a page that was never listed too', async () => {
    const colleague = await createTestPrincipal('accounts', [E]);
    const [a, b] = [await order(), await order()];
    const sales = Array.from({ length: 30 }, (_, i) => 301 + i);
    await send(
      ...sales.map((n) => voucher(n, 'sales', '100.00')),
      voucher(300, 'receipt', '900.00', { buyerOrderNo: a.soNo }),
    );
    await reconcile();
    await snapshotWithout(...sales, 300);
    const snapshotId = await held();
    const page = (cursor?: string) =>
      asPrincipal(accounts, (ctx) =>
        listHeldTallyVouchers(ctx, {
          snapshotId,
          limit: 20,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
    // The first page lists twenty of the thirty-one; the receipt stands on the second.
    const listed = await page();
    expect(listed).toMatchObject({ total: 31, recordsMarked: 31, paymentsUndone: 1 });
    expect(listed.items).toHaveLength(20);
    expect(listed.items.some((v) => v.guid === guid(300))).toBe(false);
    const rest = await page(listed.nextCursor ?? undefined);
    expect(rest.items.find((v) => v.guid === guid(300))?.order).toEqual({ id: a.id, soNo: a.soNo });
    expect(rest.mark).toBe(listed.mark);
    const pressed = ({ recordsMarked, paymentsUndone, mark }: typeof listed) => ({
      entityId: E,
      snapshotId,
      shown: { recordsMarked, paymentsUndone, mark },
    });

    // The colleague moves the receipt to the other order: as many records, as many payments.
    const receipt = (await voucherState(300))?.id ?? '';
    await unlinkNow(receipt);
    await executeCommand(colleague, { entityIds: [E] }, linkVoucher, {
      entityId: E,
      voucherId: receipt,
      refType: 'sales_order',
      refId: b.id,
      shown: await shownMatch(receipt, b.id),
    });
    expect(await refusal(accounts, confirmTallySnapshot, pressed(listed))).toEqual({
      code: 'conflict',
      reason: 'tally_snapshot_changed',
      changed: { what: 'check', records: 31, payments: 1, sameCounts: true },
    });
    expect(await voucherState(300)).toMatchObject({ state: 'linked' });
    expect(await milestones(b)).toMatchObject({ advance: 'part_paid 900.00' });

    // An invoice, which pays nothing, matched as the press is on its way: found under the locks.
    const again = await page();
    expect(again.mark).not.toBe(listed.mark);
    const invoice = (await voucherState(305))?.id ?? '';
    const matching = await heldCommand<VoucherLinkDto>(
      colleague,
      linkVoucher,
      {
        entityId: E,
        voucherId: invoice,
        refType: 'sales_order',
        refId: a.id,
        shown: await shownMatch(invoice, a.id),
      },
      { entityIds: [E] },
    );
    let said: unknown;
    const met = await meets(matching, async () => {
      said = await refusal(accounts, confirmTallySnapshot, pressed(again));
    });
    expect(met.waited).toBe(true);
    expect(said).toMatchObject({
      reason: 'tally_snapshot_changed',
      changed: { records: 31, payments: 1, sameCounts: true },
    });
    expect(await voucherState(305)).toMatchObject({ state: 'linked' });

    // Two people confirm what they both read: one does, the other is told by whom.
    const now = pressed(await page());
    const first = await heldCommand<{ tombstoned: number }>(colleague, confirmTallySnapshot, now, {
      entityIds: [E],
    });
    const second = await meets(first, async () => {
      said = await refusal(accounts, confirmTallySnapshot, now);
    });
    expect([second.waited, second.held.tombstoned]).toEqual([true, 31]);
    const confirmed = {
      code: 'conflict',
      reason: 'tally_snapshot_not_held',
      changed: { what: 'check_confirmed', by: await nameOf(colleague) },
    };
    expect(said).toEqual(confirmed);
    expect(await refusal(accounts, confirmTallySnapshot, now)).toEqual(confirmed);
    await reconcile();
  });
});
