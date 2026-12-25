import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CommissionRuleDto,
  type ConfirmSalesOrderDto,
  type Principal,
  type QuoteDto,
  type SalesOrderDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { sql as sqlTag } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { setCommissionRule } from '../../src/commands/crm/referrals';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { createTask } from '../../src/commands/crm/tasks';
import { acceptQuote } from '../../src/commands/sales/accept-quote';
import { attachQuotePdf } from '../../src/commands/sales/attach-quote-pdf';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { createSalesOrder } from '../../src/commands/sales/create-order';
import { createQuote } from '../../src/commands/sales/create-quote';
import { recordDealerOutstanding, setDealerTerms } from '../../src/commands/sales/dealer-credit';
import { releaseCredit } from '../../src/commands/sales/release-credit';
import { sendQuote } from '../../src/commands/sales/send-quote';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { dealerCreditHistory, listDealerCredit } from '../../src/queries/sales/dealer-credit';
import {
  accountSalesOrders,
  getSalesOrder,
  listSalesOrders,
  searchSalesOrders,
} from '../../src/queries/sales/list-orders';
import {
  loadSalesOrderBuilder,
  loadSalesOrderForm,
  previewSalesOrder,
  searchOrderItems,
} from '../../src/queries/sales/order-facts';
import { readDealerOrderCredit } from '../../src/queries/sales/order-credit';
import { asShown } from '../as-shown';
import { callBackIn } from '../fixtures/call-back-time';
import { asShown as salesShown } from '../sales-shown';
import { heldCommand, meets } from '../held-command';

// Orders are made in company 4 (RCREF): no other command suite numbers orders there, and company 3
// is kept for the journeys' screenshots.
// Every price, rate, limit, outstanding figure and commission rule here is a synthetic test value
// made for this file, never a client figure (SALE-4, SALE-6, CRM-5); the rows it adds that other
// suites read whole (tax rates, commission rules) are removed afterwards.
const E = 4;
const P = '01990000-0000-7000-8000-000000a5';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const ids = {
  tier: fixed(0x0001),
  list: fixed(0x0002),
  module: fixed(0x0003),
  cable: fixed(0x0004),
  rateModule: fixed(0x0005),
  rateCable: fixed(0x0006),
  priced: [fixed(0x0010), fixed(0x0011)],
  partnerPercent: fixed(0x0020),
  partnerPerKw: fixed(0x0021),
  partnerNone: fixed(0x0022),
  partnerFuture: fixed(0x0023),
  partnerEnded: fixed(0x0024),
  rulePercent: fixed(0x0030),
  rulePerKw: fixed(0x0031),
  ruleFuture: fixed(0x0032),
  ruleEnded: fixed(0x0033),
  ruleDefault: fixed(0x0034),
};

let teamId: string;
let lc: Principal;
let otherLc: Principal;
let cc: Principal;
let exec: Principal;
let gm: Principal;
let gm1: Principal;
let accounts: Principal;
let accounts1: Principal;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/**
 * The append-only and guard triggers are off for the rest of this migrator transaction only
 * (`session_replication_role`), so test rows can be removed. Unlike `alter table ... disable
 * trigger`, it takes no lock on the tables, so it never waits behind another connection with no
 * time limit (the migrator has none), and never makes one wait.
 */
const withoutTriggers = (tx: (strings: TemplateStringsArray) => PromiseLike<unknown>) =>
  tx`set local session_replication_role = replica`;

/** Removes this file's orders, commission, credit entries, quotes and the shared rows they name. */
async function removeOrderRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await withoutTriggers(tx);
      const orders = tx`select id from sales_orders where price_list_id = ${ids.list}`;
      await tx`delete from commission_accruals where sales_order_id in (${orders})`;
      await tx`delete from commission_rules where id in (${ids.rulePercent}, ${ids.rulePerKw},
        ${ids.ruleFuture}, ${ids.ruleEnded}, ${ids.ruleDefault})
        or partner_id = ${ids.partnerEnded}`;
      // H2: confirmed orders' needs and any reservations (no stock of these items, so none held).
      await tx`delete from reservations where sales_order_id in (${orders})`;
      await tx`delete from reservation_needs where sales_order_id in (${orders})`;
      await tx`delete from sales_order_lines where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${ids.list}`;
      const dealers = tx`select id from accounts where tier_id = ${ids.tier} and type = 'dealer'`;
      await tx`delete from dealer_terms where account_id in (${dealers})`;
      await tx`delete from dealer_outstanding where account_id in (${dealers})`;
      const quotes = tx`select id from quotes where price_list_id = ${ids.list}`;
      await tx`delete from quote_versions where quote_id in (${quotes})`;
      await tx`delete from quote_lines where quote_id in (${quotes})`;
      await tx`delete from quotes where price_list_id = ${ids.list}`;
      await tx`delete from tax_rates where id in (${ids.rateModule}, ${ids.rateCable})`;
    }),
  );
}

beforeAll(async () => {
  await removeOrderRows();
  teamId = await createTestTeam(E, 'order team');
  const otherTeam = await createTestTeam(E, 'order other team');
  lc = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  otherLc = await createTestPrincipal('tele_caller_lc', [E], { teamId: otherTeam });
  cc = await createTestPrincipal('tele_caller_cc', [E], { teamId });
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  gm1 = await createTestPrincipal('general_manager', [1]);
  accounts = await createTestPrincipal('accounts', [E]);
  accounts1 = await createTestPrincipal('accounts', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values (${ids.tier}, 't_order_test', 'Order test tier')
        on conflict (id) do update set is_active = true, archived_at = null`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json) values
        (${ids.module}, 'OT-MODULE', 'order test module', 'solar_module', '8541', 'nos', true,
         ${tx.json({ wp: 540 })}),
        (${ids.cable}, 'OT-CABLE', 'order test cable', 'cable', '8544', 'metre', false, '{}'::jsonb)
        on conflict (id) do nothing`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${ids.list}, ${ids.tier}, ${E}, 1, '2026-04-01', ${exec.id}, now())
        on conflict (id) do update set entity_id = ${E}, archived_at = null, approved_by = ${exec.id}, approved_at = now()`;
      await withoutTriggers(tx);
      await tx`delete from price_list_items where price_list_id = ${ids.list}`;
      await tx`insert into price_list_items (id, price_list_id, item_id, price) values
        (${ids.priced[0] ?? ''}, ${ids.list}, ${ids.module}, 12000.00),
        (${ids.priced[1] ?? ''}, ${ids.list}, ${ids.cable}, 85.50)`;
      // Every row below is checked and logged by its triggers as usual.
      await tx`set local session_replication_role = origin`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
        (${ids.rateModule}, ${ids.module}, 12.00, '2026-04-01', 'order test'),
        (${ids.rateCable}, ${ids.cable}, 18.00, '2026-04-01', 'order test')`;
      // Three referral partners related to the company: one paid a percentage, one paid per kW,
      // one with no rule.
      for (const [partner, code] of [
        [ids.partnerPercent, 'OTPCT1'],
        [ids.partnerPerKw, 'OTKW1'],
        [ids.partnerNone, 'OTNONE1'],
        [ids.partnerFuture, 'OTFUT1'],
        [ids.partnerEnded, 'OTEND1'],
      ] as const) {
        await tx`insert into accounts (id, type, name, created_by)
          values (${partner}, 'referral_partner', 'Order test partner', ${exec.id})
          on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${partner}, ${E}, ${exec.id}, ${exec.id})
          on conflict (account_id, entity_id) do nothing`;
        await tx`insert into referral_partners (account_id, code, created_by)
          values (${partner}, ${code}, ${exec.id}) on conflict (account_id) do nothing`;
      }
      await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by) values
        (${ids.rulePercent}, ${ids.partnerPercent}, 'percent', 2.50, '2026-01-01', ${exec.id}),
        (${ids.rulePerKw}, ${ids.partnerPerKw}, 'per_kw', 1000.00, '2026-01-01', ${exec.id})`;
      // A rule that starts tomorrow and one that ended today (its last day is the day before):
      // neither is in force on the day orders are confirmed here.
      await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, effective_to, created_by) values
        (${ids.ruleFuture}, ${ids.partnerFuture}, 'fixed', 900.00, ${tomorrow()}, null, ${exec.id}),
        (${ids.ruleEnded}, ${ids.partnerEnded}, 'fixed', 800.00, '2026-01-01', ${today()}, ${exec.id})`;
    }),
  );
});

afterAll(async () => {
  await removeOrderRows();
  await asMigrator(async (m) => {
    await m`update price_lists set archived_at = now() where id = ${ids.list}`;
    await m`update price_tiers set is_active = false, archived_at = now() where id = ${ids.tier}`;
  });
  await closeDb();
});

async function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  const shown = await asShown(principal, command, input);
  const pressed = await salesShown(principal, {}, command, shown);
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, pressed),
  ) as Promise<T>;
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{ code?: string | undefined; reason?: unknown; stage?: string | undefined }> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

async function eventsOf(aggregateId: string): Promise<{ type: string; payload: unknown }[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string; payload_json: unknown }[]>`
      select type, payload_json from outbox_events where aggregate_id = ${aggregateId}
       order by created_at, type`,
  );
  return rows.map((r) => ({ type: r.type, payload: r.payload_json }));
}

/** A sized rooftop lead of company 3 owned by the LC, its customer on the test tier. */
async function sizedLead(): Promise<{ id: string; accountId: string }> {
  const lead = await run<{ id: string; account: { id: string } }>(lc, createLead, {
    entityId: E,
    pipelineKey: 'residential_rooftop',
    contact: {
      name: 'Order test customer',
      phone: testPhone(),
    },
    account: { type: 'household' },
    site: { type: 'rooftop', village: 'Order test village' },
  });
  await run(exec, setAccountTier, { entityId: E, accountId: lead.account.id, tierId: ids.tier });
  await run(lc, recordSizing, {
    entityId: E,
    opportunityId: lead.id,
    sizing: {
      kind: 'rooftop',
      inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
    },
  });
  return { id: lead.id, accountId: lead.account.id };
}

/** A ready file of the company, as the upload's checks leave one. */
async function readyFile(purpose: 'quote_pdf' | 'signed_quote', status = 'ready'): Promise<string> {
  const id = newId();
  const by = purpose === 'quote_pdf' ? SYSTEM_WORKERS_PRINCIPAL_ID : lc.id;
  const type = purpose === 'quote_pdf' ? 'application/pdf' : 'image/jpeg';
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
             values (${id}, ${E}, ${purpose}, 'local', ${`${String(E)}/${purpose}/${id}`}, 'file',
                     ${type}, 10, ${'c'.repeat(64)}, ${status}, ${by})`,
  );
  return id;
}

/** A sent quote of a sized lead, its lead optionally credited to a referral partner. */
async function sentQuote(partnerId: string | null = null): Promise<QuoteDto> {
  const lead = await sizedLead();
  if (partnerId !== null) {
    await asMigrator(
      (m) => m`update opportunities set referral_partner_id = ${partnerId} where id = ${lead.id}`,
    );
  }
  const quote = await run<QuoteDto>(lc, createQuote, {
    entityId: E,
    opportunityId: lead.id,
    lines: [
      { itemId: ids.module, qty: '5' },
      { itemId: ids.cable, qty: '10' },
    ],
  });
  const pdf = await readyFile('quote_pdf');
  await run(workers(), attachQuotePdf, { entityId: E, quoteId: quote.id, fileId: pdf });
  return run<QuoteDto>(lc, sendQuote, { entityId: E, quoteId: quote.id });
}

async function acceptedOrder(partnerId: string | null = null): Promise<SalesOrderDto> {
  const quote = await sentQuote(partnerId);
  const signed = await readyFile('signed_quote');
  const accepted = await run<QuoteDto>(lc, acceptQuote, {
    entityId: E,
    quoteId: quote.id,
    signedFileId: signed,
  });
  return asPrincipal(lc, (context) =>
    getSalesOrder(context, { entityId: E, orderId: accepted.orderId ?? '' }),
  );
}

/** A dealer of company 3 on the test tier, its relationship owned by the LC. */
async function newDealer(): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, tier_id, created_by)
        values (${id}, 'dealer', 'Order test dealer', ${ids.tier}, ${lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${id}, ${E}, ${lc.id}, ${teamId}, ${lc.id})`;
    }),
  );
  return id;
}

/** A dealer's draft order of `modules` solar modules at ₹12,000 with 12% GST. */
function dealerOrder(accountId: string, modules: number): Promise<SalesOrderDto> {
  return run<SalesOrderDto>(lc, createSalesOrder, {
    entityId: E,
    accountId,
    lines: [{ itemId: ids.module, qty: String(modules) }],
  });
}

/** A person confirms the order (the line manager of the dealer's relationship). */
function confirm(orderId: string): Promise<ConfirmSalesOrderDto> {
  return run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, { entityId: E, orderId });
}

const today = () => istCalendarDate(new Date());
const yesterday = () => istCalendarDate(new Date(Date.now() - 86_400_000));
const tomorrow = () => istCalendarDate(new Date(Date.now() + 86_400_000));
const daysAgo = (days: number) => istCalendarDate(new Date(Date.now() - days * 86_400_000));

describe('sales.quote.accept (SAL-05, SAL-06)', () => {
  it('accepts a sent quote by its signed copy and makes the order draft with the quote’s lines', async () => {
    const quote = await sentQuote();
    const signed = await readyFile('signed_quote');
    const accepted = await run<QuoteDto>(lc, acceptQuote, {
      entityId: E,
      quoteId: quote.id,
      signedFileId: signed,
    });
    expect(accepted).toMatchObject({
      state: 'accepted',
      acceptedVia: 'signed_upload',
      signedFileId: signed,
      canAccept: false,
    });
    expect(accepted.orderNo).toMatch(/^RCREF\/SO\/\d{4}-\d{2}\/\d{4,}$/);
    const order = await asPrincipal(lc, (context) =>
      getSalesOrder(context, { entityId: E, orderId: accepted.orderId ?? '' }),
    );
    expect(order).toMatchObject({
      soNo: accepted.orderNo,
      state: 'draft',
      quoteId: quote.id,
      quoteNo: quote.quoteNo,
      opportunityId: quote.opportunityId,
      accountId: quote.accountId,
      tierId: ids.tier,
      priceListId: ids.list,
      placeOfSupplyState: quote.placeOfSupplyState,
      supplyKind: quote.supplyKind,
      creditHold: null,
      canConfirm: true,
      canCancel: false,
    });
    // The order's lines and totals are the quote's, price and tax snapshot as they stood.
    expect(order.lines).toEqual(quote.lines);
    expect(order.totals).toEqual(quote.totals);
    expect((await eventsOf(quote.id)).map((e) => e.type)).toContain('sales.quote.accepted');
    expect(await eventsOf(order.id)).toEqual([
      {
        type: 'sales.order.created',
        payload: {
          v: 1,
          accountId: quote.accountId,
          quoteId: quote.id,
          opportunityId: quote.opportunityId,
          lineCount: 2,
        },
      },
    ]);
    // A quote becomes one order.
    expect(
      await failure(lc, acceptQuote, { entityId: E, quoteId: quote.id, signedFileId: signed }),
    ).toMatchObject({ code: 'conflict', reason: 'quote_transition_not_allowed' });
  });

  it('refuses a quote past its validity with the re-quote sentence, and a quote not yet sent', async () => {
    const quote = await sentQuote();
    const signed = await readyFile('signed_quote');
    await asMigrator(
      (m) => m`update quotes set valid_until = now() - interval '1 minute' where id = ${quote.id}`,
    );
    expect(
      await failure(lc, acceptQuote, { entityId: E, quoteId: quote.id, signedFileId: signed }),
    ).toMatchObject({ code: 'conflict', reason: 'quote_expired' });

    const lead = await sizedLead();
    const draft = await run<QuoteDto>(lc, createQuote, {
      entityId: E,
      opportunityId: lead.id,
      lines: [{ itemId: ids.module, qty: '1' }],
    });
    expect(
      await failure(lc, acceptQuote, { entityId: E, quoteId: draft.id, signedFileId: signed }),
    ).toMatchObject({ code: 'conflict', reason: 'quote_transition_not_allowed' });
  });

  it('needs a checked signed copy of the quote’s company', async () => {
    const quote = await sentQuote();
    const input = (signedFileId: string) => ({ entityId: E, quoteId: quote.id, signedFileId });
    expect(await failure(lc, acceptQuote, input(newId()))).toMatchObject({
      code: 'not_found',
      reason: 'signed_copy_missing',
    });
    expect(await failure(lc, acceptQuote, input(await readyFile('quote_pdf')))).toMatchObject({
      reason: 'signed_copy_missing',
    });
    expect(
      await failure(lc, acceptQuote, input(await readyFile('signed_quote', 'scanning'))),
    ).toMatchObject({ code: 'conflict', reason: 'signed_copy_checking' });
    expect(
      await failure(lc, acceptQuote, input(await readyFile('signed_quote', 'rejected'))),
    ).toMatchObject({ code: 'validation_failed', reason: 'signed_copy_refused' });
  });

  it('takes a signed copy for one quote only', async () => {
    const first = await sentQuote();
    const second = await sentQuote();
    const signed = await readyFile('signed_quote');
    await run(lc, acceptQuote, { entityId: E, quoteId: first.id, signedFileId: signed });
    expect(
      await failure(lc, acceptQuote, { entityId: E, quoteId: second.id, signedFileId: signed }),
    ).toMatchObject({ code: 'conflict', reason: 'signed_copy_used' });
    // The refused acceptance left the second quote sent, with no order.
    const [row] = await asMigrator(
      (m) => m<{ state: string; orders: number }[]>`
        select q.state, (select count(*)::int from sales_orders o where o.quote_id = q.id) as orders
          from quotes q where q.id = ${second.id}`,
    );
    expect(row).toEqual({ state: 'sent', orders: 0 });
  });

  it('is denied without the permission, to a colleague and to another company', async () => {
    const quote = await sentQuote();
    const signed = await readyFile('signed_quote');
    const input = { entityId: E, quoteId: quote.id, signedFileId: signed };
    expect(await failure(cc, acceptQuote, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(otherLc, acceptQuote, input)).toMatchObject({
      code: 'not_found',
      reason: 'quote_missing',
    });
    expect(await failure(gm1, acceptQuote, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(lc, acceptQuote, { ...input, entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('sales.order.create (SAL-06, SAL-03)', () => {
  it('prices a dealer’s order from the live list of the dealer’s tier and taxes it by the engine', async () => {
    const dealer = await newDealer();
    const builder = await asPrincipal(lc, (context) =>
      loadSalesOrderBuilder(context, { entityId: E, accountId: dealer }),
    );
    expect(builder).toMatchObject({ tierName: 'Order test tier', priceListId: ids.list });
    expect(builder.choices.map((c) => c.sku)).toEqual(['OT-CABLE', 'OT-MODULE']);
    const input = { entityId: E, accountId: dealer, lines: [{ itemId: ids.module, qty: '2' }] };
    const preview = await asPrincipal(lc, (context) => previewSalesOrder(context, input));
    const order = await run<SalesOrderDto>(lc, createSalesOrder, input);
    expect(order).toMatchObject({
      state: 'draft',
      quoteId: null,
      opportunityId: null,
      accountId: dealer,
      accountType: 'dealer',
      tierId: ids.tier,
      priceListId: ids.list,
      placeOfSupplyState: '08',
      supplyKind: 'intra',
    });
    expect(order.soNo).toMatch(/^RCREF\/SO\/\d{4}-\d{2}\/\d{4,}$/);
    // 2 modules at 12,000 = 24,000 at 12%.
    expect(order.lines.map((l) => [l.sku, l.unitPrice, l.taxableValue, l.cgst, l.sgst])).toEqual([
      ['OT-MODULE', '12000.00', '24000.00', '1440.00', '1440.00'],
    ]);
    expect(order.totals).toEqual(preview.totals);
    expect(order.totals.grandTotal).toBe('26880.00');
  });

  it('refuses a price in the input, a customer who is not a dealer, and an item off the list', async () => {
    const dealer = await newDealer();
    expect(
      await failure(lc, createSalesOrder, {
        entityId: E,
        accountId: dealer,
        lines: [{ itemId: ids.module, qty: '1', unitPrice: '1.00' }],
      }),
    ).toMatchObject({ code: 'validation_failed' });
    const lead = await sizedLead();
    expect(
      await failure(lc, createSalesOrder, {
        entityId: E,
        accountId: lead.accountId,
        lines: [{ itemId: ids.module, qty: '1' }],
      }),
    ).toMatchObject({ code: 'conflict', reason: 'order_needs_accepted_quote' });
    expect(
      await failure(lc, createSalesOrder, {
        entityId: E,
        accountId: dealer,
        lines: [{ itemId: newId(), qty: '1' }],
      }),
    ).toMatchObject({ reason: 'order_item_missing' });
  });

  it('is denied without the permission, to a colleague and to another company', async () => {
    const dealer = await newDealer();
    const input = { entityId: E, accountId: dealer, lines: [{ itemId: ids.module, qty: '1' }] };
    expect(await failure(cc, createSalesOrder, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(otherLc, createSalesOrder, input)).toMatchObject({
      code: 'not_found',
      reason: 'account_missing',
    });
    expect(await failure(gm1, createSalesOrder, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(lc, createSalesOrder, { ...input, entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('sales.order.confirm (SAL-06, SAL-07)', () => {
  it('confirms an order of a lead, wins the lead and ends its open callbacks', async () => {
    const order = await acceptedOrder();
    const lead = order.opportunityId ?? '';
    const callback = await run<{ id: string }>(lc, createTask, {
      entityId: E,
      opportunityId: lead,
      kind: 'callback',
      dueAt: callBackIn(24),
    });
    const result = await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, {
      entityId: E,
      orderId: order.id,
    });
    expect(result.outcome).toBe('confirmed');
    expect(result.order).toMatchObject({ state: 'confirmed', canConfirm: false, creditHold: null });
    expect(result.order.confirmedAt).not.toBeNull();
    const [row] = await asMigrator(
      (m) => m<{ state: string; task: string }[]>`
        select o.state, t.state as task from opportunities o, tasks t
         where o.id = ${lead} and t.id = ${callback.id}`,
    );
    expect(row).toEqual({ state: 'won', task: 'cancelled' });
    const events = await eventsOf(order.id);
    expect(events.map((e) => e.type)).toEqual(['sales.order.created', 'sales.order.confirmed']);
    expect(events[1]?.payload).toEqual({
      v: 1,
      accountId: order.accountId,
      opportunityId: lead,
      released: false,
    });
    expect((await eventsOf(lead)).map((e) => e.type)).toContain('crm.opportunity.won');
  });

  it('holds a dealer order over the limit with the limit and the exposure, and keeps the hold', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '50000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '30000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: yesterday(),
    });
    const order = await dealerOrder(dealer, 1); // 13,440.00
    expect(
      (await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, { entityId: E, orderId: order.id }))
        .outcome,
    ).toBe('confirmed');
    // 30,000 outstanding + 13,440 confirmed since + 13,440 now = 56,880 over 50,000.
    const second = await dealerOrder(dealer, 1);
    const held = await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, {
      entityId: E,
      orderId: second.id,
    });
    expect(held.outcome).toBe('held');
    expect(held.order).toMatchObject({
      state: 'draft',
      creditHold: {
        reason: 'credit_limit_exceeded',
        limit: '50000.00',
        exposure: '56880.00',
        invoiceNo: null,
      },
      canRelease: false,
      // Confirming it now would only hold it again.
      canConfirm: false,
    });
    const read = (who: Principal) =>
      asPrincipal(who, (context) =>
        getSalesOrder(context, { entityId: E, orderId: second.id }),
      ).then((o) => ({
        held: o.creditHold !== null,
        canConfirm: o.canConfirm,
        canRelease: o.canRelease,
      }));
    expect(await read(lc)).toEqual({ held: true, canConfirm: false, canRelease: false });
    expect(await read(exec)).toEqual({ held: true, canConfirm: false, canRelease: true });
    expect(await read(accounts)).toEqual({ held: true, canConfirm: false, canRelease: false });
    const events = await eventsOf(second.id);
    expect(events.at(-1)).toEqual({
      type: 'sales.order.credit_held',
      payload: { v: 1, accountId: dealer, createdBy: lc.id, reason: 'credit_limit_exceeded' },
    });
    // Accounts' figure of today includes the first order: it was confirmed before the figure was
    // entered, so it is not counted twice and 36,000 + 13,440 = 49,440 now passes.
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '36000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: today(),
    });
    // What the hold waited for is in: Confirm is offered again, to those who may confirm it. A
    // person whose reading is wider than what they may confirm reads the order without it.
    expect(await read(lc)).toEqual({ held: true, canConfirm: true, canRelease: false });
    expect(await read(accounts)).toEqual({ held: true, canConfirm: false, canRelease: false });
    const wideReader: Principal = {
      ...otherLc,
      permissions: [
        ...otherLc.permissions.filter((g) => g.key !== 'crm.account.read'),
        { key: 'crm.account.read', scope: 'entity' },
      ],
    };
    expect(await read(wideReader)).toEqual({ held: true, canConfirm: false, canRelease: false });
    const passed = await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, {
      entityId: E,
      orderId: second.id,
    });
    expect(passed).toMatchObject({ outcome: 'confirmed', order: { creditHold: null } });
  });

  it('holds a dealer with no limit set, and names the overdue invoice', async () => {
    const bare = await newDealer();
    const order = await dealerOrder(bare, 1);
    expect(
      await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, { entityId: E, orderId: order.id }),
    ).toMatchObject({ outcome: 'held', order: { creditHold: { reason: 'credit_limit_missing' } } });

    const late = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: late,
      creditLimit: '1000000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: late,
      outstanding: '1000.00',
      oldestUnpaidInvoiceDate: daysAgo(45),
      oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0001',
      asOf: today(),
    });
    const overdue = await dealerOrder(late, 1);
    expect(
      await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, { entityId: E, orderId: overdue.id }),
    ).toMatchObject({
      outcome: 'held',
      order: {
        creditHold: {
          reason: 'credit_overdue',
          invoiceNo: 'RCREF/SI/TEST/0001',
          invoiceAgeDays: 45,
          creditDays: 30,
        },
      },
    });
  });

  it('counts an order confirmed today after Accounts entered today’s figure, so the second is held', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '50000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '36000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: today(),
    });
    const first = await dealerOrder(dealer, 1); // 13,440.00
    const second = await dealerOrder(dealer, 1);
    // 36,000 + 13,440 = 49,440 passes.
    expect(await confirm(first.id)).toMatchObject({ outcome: 'confirmed' });
    // 36,000 + 13,440 confirmed after the figure was entered + 13,440 = 62,880 over 50,000.
    expect(await confirm(second.id)).toMatchObject({
      outcome: 'held',
      order: { creditHold: { reason: 'credit_limit_exceeded', exposure: '62880.00' } },
    });
  });

  it('lets only one of two orders confirmed at the same moment pass when both exceed the limit', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '20000.00',
      creditDays: 30,
    });
    const first = await dealerOrder(dealer, 1); // 13,440.00 each: 26,880 together
    const second = await dealerOrder(dealer, 1);
    const outcomes = await Promise.all([confirm(first.id), confirm(second.id)]);
    expect(outcomes.map((o) => o.outcome).sort()).toEqual(['confirmed', 'held']);
  });

  it('confirms by the terms and the dues Accounts are entering, or before they count', async () => {
    const dealer = await newDealer();
    const terms = (creditLimit: string) => ({
      entityId: E,
      accountId: dealer,
      creditLimit,
      creditDays: 30,
    });
    await run(accounts, setDealerTerms, terms('100000.00'));
    const [first, second, third] = [
      await dealerOrder(dealer, 1), // 13,440.00 each
      await dealerOrder(dealer, 1),
      await dealerOrder(dealer, 1),
    ];

    // The confirmation is first: the lower limit waits, and counts from the next order.
    const confirming = await heldCommand<{ outcome: string }>(lc, confirmSalesOrder, {
      entityId: E,
      orderId: first.id,
    });
    const lowered = await meets(confirming, () => run(accounts, setDealerTerms, terms('14000.00')));
    expect(lowered).toMatchObject({ waited: true, held: { outcome: 'confirmed' } });

    // The new terms are first: the order waits for them and passes by them.
    const raising = await heldCommand(
      accounts,
      setDealerTerms,
      await asShown(accounts, setDealerTerms, terms('30000.00')),
    );
    expect(await meets(raising, () => confirm(second.id))).toMatchObject({
      waited: true,
      other: { outcome: 'confirmed' },
    });

    // The dues too.
    await run(accounts, setDealerTerms, terms('50000.00'));
    const owing = await heldCommand(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '40000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: yesterday(),
    });
    expect(await meets(owing, () => confirm(third.id))).toMatchObject({
      waited: true,
      other: { outcome: 'held' },
    });
  });

  it('holds on the age of the oldest unpaid invoice today, not on its age on the day it was entered', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '1000000.00',
      creditDays: 30,
    });
    // The figure was entered for 40 days ago, naming an invoice 29 days old on that day: it is 69
    // days old today, past the 30 credit days.
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '1000.00',
      oldestUnpaidInvoiceDate: daysAgo(69),
      oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0003',
      asOf: daysAgo(40),
    });
    const order = await dealerOrder(dealer, 1);
    expect(await confirm(order.id)).toMatchObject({
      outcome: 'held',
      order: {
        creditHold: {
          reason: 'credit_overdue',
          invoiceNo: 'RCREF/SI/TEST/0003',
          invoiceAgeDays: 69,
          creditDays: 30,
        },
      },
    });
    // An invoice dated after its figure is refused.
    expect(
      await failure(accounts, recordDealerOutstanding, {
        entityId: E,
        accountId: dealer,
        outstanding: '1000.00',
        oldestUnpaidInvoiceDate: today(),
        oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0004',
        asOf: yesterday(),
      }),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('tells of a credit hold once, however often Confirm is pressed on the held order', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '10000.00',
      creditDays: 30,
    });
    const order = await dealerOrder(dealer, 1); // 13,440.00 over the limit
    for (let press = 0; press < 3; press += 1) {
      expect((await confirm(order.id)).outcome).toBe('held');
    }
    expect((await eventsOf(order.id)).map((e) => e.type)).toEqual([
      'sales.order.created',
      'sales.order.credit_held',
    ]);
    // A different rule is news again: the limit is lifted, and an old unpaid invoice now holds it.
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '1000000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '100.00',
      oldestUnpaidInvoiceDate: daysAgo(50),
      oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0005',
      asOf: today(),
    });
    expect((await confirm(order.id)).outcome).toBe('held');
    expect((await eventsOf(order.id)).map((e) => e.type)).toEqual([
      'sales.order.created',
      'sales.order.credit_held',
      'sales.order.credit_held',
    ]);
  });

  it('refuses a release of an order of another company', async () => {
    const dealer = await newDealer();
    const order = await dealerOrder(dealer, 1);
    await confirm(order.id); // no limit set: held
    expect(
      await failure(exec, releaseCredit, { entityId: 1, orderId: order.id, reason: 'Paid today' }),
    ).toMatchObject({ code: 'not_found', reason: 'order_missing' });
    expect(
      await failure(exec, releaseCredit, { entityId: E, orderId: newId(), reason: 'Paid today' }),
    ).toMatchObject({ code: 'not_found', reason: 'order_missing' });
  });

  it('is released once by the Executive with a reason, and then confirmed', async () => {
    const dealer = await newDealer();
    const order = await dealerOrder(dealer, 1);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
    const release = {
      entityId: E,
      orderId: order.id,
      reason: 'Paid by cheque this morning',
      creditDays: 30,
    };
    // Only the Executive releases, and only with a reason.
    for (const who of [lc, gm, accounts]) {
      expect(await failure(who, releaseCredit, release)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await failure(exec, releaseCredit, { ...release, reason: ' ' })).toMatchObject({
      code: 'validation_failed',
    });
    const released = await run<SalesOrderDto>(exec, releaseCredit, release);
    expect(released).toMatchObject({
      state: 'draft',
      creditHold: null,
      creditRelease: { reason: 'Paid by cheque this morning' },
    });
    // A release needs a hold.
    expect(await failure(exec, releaseCredit, release)).toMatchObject({
      code: 'conflict',
      reason: 'order_not_held',
    });
    const confirmed = await run<ConfirmSalesOrderDto>(lc, confirmSalesOrder, {
      entityId: E,
      orderId: order.id,
    });
    expect(confirmed.outcome).toBe('confirmed');
    const events = await eventsOf(order.id);
    expect(events.map((e) => e.type)).toEqual([
      'sales.order.created',
      'sales.order.credit_held',
      'sales.order.credit_released',
      'sales.order.confirmed',
    ]);
    expect(events.at(-1)?.payload).toMatchObject({ released: true });
    const [audited] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where command = 'sales.credit.release' and outcome = 'ok' and actor_principal_id = ${exec.id}
           and aggregate_id = ${order.id}`,
    );
    expect(audited?.n).toBe(1);
  });

  it('is denied without the permission, to a colleague and to another company', async () => {
    const dealer = await newDealer();
    const order = await dealerOrder(dealer, 1);
    const input = { entityId: E, orderId: order.id };
    expect(await failure(cc, confirmSalesOrder, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(otherLc, confirmSalesOrder, input)).toMatchObject({
      code: 'not_found',
      reason: 'order_missing',
    });
    expect(await failure(gm1, confirmSalesOrder, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(lc, confirmSalesOrder, { ...input, entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('the order form and its search', () => {
  it('names the dealer’s orders that are not confirmed yet, by anybody the reader may see', async () => {
    const dealer = await newDealer();
    const at = { entityId: E, accountId: dealer };
    const form = (who: Principal) => asPrincipal(who, (ctx) => loadSalesOrderForm(ctx, at));
    expect((await form(lc)).unconfirmed).toEqual({ orders: [], more: false });
    const mine = await dealerOrder(dealer, 1);
    const theirs = await run<SalesOrderDto>(gm, createSalesOrder, {
      ...at,
      lines: [{ itemId: ids.module, qty: '2' }],
    });
    // Another dealer's order is not this dealer's.
    await dealerOrder(await newDealer(), 1);
    const named = (order: SalesOrderDto) => ({
      id: order.id,
      soNo: order.soNo,
      createdAt: order.createdAt,
      grandTotal: order.totals.grandTotal,
    });
    expect((await form(lc)).unconfirmed).toEqual({
      orders: [named(theirs), named(mine)],
      more: false,
    });
    await run(gm, cancelSalesOrder, { entityId: E, orderId: theirs.id, reason: 'Not wanted' });
    expect((await form(gm)).unconfirmed.orders).toEqual([named(mine)]);
  });

  it('opens as the builder does without its choices, and finds priced items, never a kit', async () => {
    const dealer = await newDealer();
    const at = { entityId: E, accountId: dealer };
    const read = <T>(who: Principal, fn: (context: RequestContext) => Promise<T>) =>
      asPrincipal(who, fn);
    const builder = await read(lc, (context) => loadSalesOrderBuilder(context, at));
    expect(builder.choices.map((c) => c.sku)).toEqual(['OT-CABLE', 'OT-MODULE']);
    expect(await read(lc, (context) => loadSalesOrderForm(context, at))).toEqual({
      ...builder,
      choices: [],
    });
    const search = (who: Principal, q: string, accountId = dealer) =>
      read(who, (context) => searchOrderItems(context, { ...at, accountId, q }));
    expect(await search(lc, 'test mod')).toEqual({
      choices: builder.choices.filter((c) => c.sku === 'OT-MODULE'),
      kitsOffered: false,
      more: false,
    });
    // A kit is on the same list, and its order line would be refused.
    const kit = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into kits (id, sku, name) values (${kit}, ${`OT-${kit}`}, 'order test kit')`;
        await tx`alter table price_list_items disable trigger price_list_items_log_change`;
        await tx`insert into price_list_items (id, price_list_id, kit_id, price)
                 values (${newId()}, ${ids.list}, ${kit}, 5000.00)`;
        await tx`alter table price_list_items enable trigger price_list_items_log_change`;
      }),
    );
    expect((await search(lc, 'order test')).choices.map((c) => c.sku)).toEqual([
      'OT-CABLE',
      'OT-MODULE',
    ]);
    await expect(search(otherLc, 'OT-')).rejects.toMatchObject({
      details: { reason: 'account_missing' },
    });
    await expect(search(cc, 'OT-')).rejects.toMatchObject({ code: 'forbidden' });
    await expect(search(gm1, 'OT-')).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      search(await createTestVoicePrincipal('executive', [E]), 'OT-'),
    ).rejects.toMatchObject({ details: { reason: 'people_only' } });
    // A customer who is no dealer is quoted, not ordered for.
    await asMigrator((m) => m`update accounts set type = 'business' where id = ${dealer}`);
    await expect(search(lc, 'OT-')).rejects.toMatchObject({
      details: { reason: 'order_needs_accepted_quote' },
    });
  });
});

describe('the dealer’s credit before the order is made (S14)', () => {
  const credit = (who: Principal, input: Record<string, unknown>) =>
    asPrincipal(who, (context) => readDealerOrderCredit(context, { entityId: E, ...input }));
  const preview = (who: Principal, accountId: string, qty: string) =>
    asPrincipal(who, (context) =>
      previewSalesOrder(context, {
        entityId: E,
        accountId,
        lines: [{ itemId: ids.module, qty }],
      }),
    );

  /** A dealer with a limit of 50,000 who owed 30,000 yesterday and has 13,440 confirmed since. */
  async function owingDealer(): Promise<string> {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '50000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '30000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: yesterday(),
    });
    expect((await confirm((await dealerOrder(dealer, 1)).id)).outcome).toBe('confirmed');
    return dealer;
  }

  it('comes with the total, and says what the confirmation then does', async () => {
    const dealer = await owingDealer();
    expect(await credit(lc, { accountId: dealer })).toEqual({
      limit: '50000.00',
      creditDays: 30,
      owes: '43440.00',
      owesWithOrder: '43440.00',
      left: '6560.00',
      over: null,
      oldestInvoiceNo: null,
      oldestInvoiceAgeDays: null,
      hold: null,
    });
    const before = await preview(lc, dealer, '1');
    expect(before.credit).toMatchObject({
      owes: '43440.00',
      owesWithOrder: '56880.00',
      left: null,
      over: '6880.00',
      hold: 'credit_limit_exceeded',
    });
    const order = await dealerOrder(dealer, 1);
    // The page of the draft counts the draft itself.
    expect(await credit(lc, { accountId: dealer, orderId: order.id })).toEqual(before.credit);
    const held = await confirm(order.id);
    expect(held.order.creditHold).toMatchObject({
      reason: before.credit?.hold,
      exposure: before.credit?.owesWithOrder,
      limit: before.credit?.limit,
    });
  });

  it('is null once the order is no longer a draft, and not found for another dealer’s order', async () => {
    const dealer = await owingDealer();
    const order = await dealerOrder(dealer, 1);
    const other = await newDealer();
    await expect(credit(lc, { accountId: other, orderId: order.id })).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'order_missing' },
    });
    await run(gm, cancelSalesOrder, { entityId: E, orderId: order.id, reason: 'Not wanted' });
    expect(await credit(lc, { accountId: dealer, orderId: order.id })).toBeNull();
  });

  it('is for the people who may make the dealer’s order, and leaves the total to the others', async () => {
    const dealer = await owingDealer();
    expect(await credit(gm, { accountId: dealer })).toMatchObject({ owes: '43440.00' });
    // A colleague's dealer reads as one with no figures.
    expect(await credit(otherLc, { accountId: dealer })).toBeNull();
    for (const who of [cc, accounts]) {
      await expect(credit(who, { accountId: dealer })).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(credit(gm1, { accountId: dealer })).rejects.toMatchObject({ code: 'forbidden' });
    const voice = await createTestVoicePrincipal('executive', [E]);
    await expect(credit(voice, { accountId: dealer })).rejects.toMatchObject({
      details: { reason: 'people_only' },
    });
    const spoken = await preview(voice, dealer, '1');
    expect(spoken.totals.grandTotal).toBe('13440.00');
    expect(spoken.credit).toBeNull();
    // A reader of every customer who orders for their own alone gets the total and no figures.
    const wide: Principal = {
      ...otherLc,
      permissions: [
        ...otherLc.permissions.filter((g) => g.key !== 'crm.account.read'),
        { key: 'crm.account.read', scope: 'entity' },
      ],
    };
    const total = await preview(wide, dealer, '1');
    expect(total.totals.grandTotal).toBe('13440.00');
    expect(total.credit).toBeNull();
  });
});

describe('the referral commission (CRM-09)', () => {
  async function accrualOf(orderId: string) {
    const [row] = await asMigrator(
      (m) => m<
        {
          partner_id: string;
          commission_rule_id: string;
          basis: string;
          rate: string;
          measure: string;
          amount: string;
          state: string;
          created_by: string;
        }[]
      >`select partner_id, commission_rule_id, basis, rate, measure, amount, state, created_by
          from commission_accruals where sales_order_id = ${orderId}`,
    );
    return row;
  }

  it('accrues a percentage of the order’s taxable value by the partner’s rule in force', async () => {
    const order = await acceptedOrder(ids.partnerPercent);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
    // 2.5% of 60,855.00 = 1,521.375, rounded half-up.
    expect(await accrualOf(order.id)).toMatchObject({
      partner_id: ids.partnerPercent,
      commission_rule_id: ids.rulePercent,
      basis: 'percent',
      rate: '2.50',
      amount: '1521.38',
      state: 'accrued',
      created_by: lc.id,
    });
    expect(order.totals.subtotal).toBe('60855.00');
    // The person confirming cannot read the commission; the Executive and Accounts can.
    const seen = async (who: Principal) =>
      asPrincipal(who, async ({ tx }) => {
        const rows = (await tx.execute(sqlCount(order.id))) as unknown as { n: number }[];
        return rows[0]?.n;
      });
    expect(await seen(lc)).toBe(0);
    expect(await seen(exec)).toBe(1);
    expect(await seen(accounts)).toBe(1);
  });

  it('accrues per kW of the lead’s sizing, and nothing for a partner with no rule', async () => {
    const order = await acceptedOrder(ids.partnerPerKw);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
    const accrual = await accrualOf(order.id);
    expect(accrual).toMatchObject({ basis: 'per_kw', rate: '1000.00', state: 'accrued' });
    // The rooftop sizing of 300 units a month, a 40 m² roof and 5 kW sanctioned recommends
    // 2.7 kWp: 2.7 × 1,000.00 a kW.
    expect(accrual).toMatchObject({ measure: '2.700', amount: '2700.00' });

    const none = await acceptedOrder(ids.partnerNone);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: none.id });
    expect(await accrualOf(none.id)).toBeUndefined();
  });

  it('counts the last day a person typed, to midnight in India, and no day after it', async () => {
    // Typed and read as the page has it, for a partner whose earlier rule counted to yesterday.
    const rule = await run<CommissionRuleDto>(exec, setCommissionRule, {
      partnerId: ids.partnerEnded,
      basis: 'percent',
      amount: '2.35',
      effectiveFrom: today(),
      lastDay: today(),
    });
    expect(rule.lastDay).toBe(today());
    const order = await acceptedOrder(ids.partnerEnded);
    try {
      await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
      // 2.35% of 60,855.00 = 1,430.0925.
      expect(await accrualOf(order.id)).toMatchObject({
        commission_rule_id: rule.id,
        amount: '1430.09',
      });
      /** The rule for the same order, had it been confirmed at this time of a day in India. */
      const ruleAt = async (day: string, time: string) => {
        await asMigrator(
          (m) => m`update sales_orders
                      set confirmed_at = ${`${day} ${time}`}::timestamp at time zone 'Asia/Kolkata'
                    where id = ${order.id}`,
        );
        const rows = (await asPrincipal(lc, ({ tx }) =>
          tx.execute(sqlTag`select rule_id from app.order_commission_rule(${order.id}::uuid)`),
        )) as unknown as { rule_id: string }[];
        return rows[0]?.rule_id;
      };
      expect(await ruleAt(today(), '00:00:00')).toBe(rule.id);
      expect(await ruleAt(today(), '23:59:59.999')).toBe(rule.id);
      expect(await ruleAt(tomorrow(), '00:00:00')).toBeUndefined();
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await withoutTriggers(tx);
          await tx`delete from commission_accruals where sales_order_id = ${order.id}`;
          await tx`delete from commission_rules where id = ${rule.id}`;
        }),
      );
    }
  });

  /** The database's message for a refused statement (drizzle wraps it as the cause). */
  async function refusal(promise: Promise<unknown>): Promise<string> {
    try {
      await promise;
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
      return cause instanceof Error ? cause.message : String(cause);
    }
    throw new Error('expected the statement to fail');
  }

  /** Confirms the order, then clears its accrual so the definer can be called again. */
  async function confirmedWithoutAccrual(partner: string): Promise<SalesOrderDto> {
    const order = await acceptedOrder(partner);
    await confirm(order.id);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await withoutTriggers(tx);
        await tx`delete from commission_accruals where sales_order_id = ${order.id}`;
      }),
    );
    return order;
  }

  const record = (who: Principal, order: string, rule: string, measure: string, amount: string) =>
    asPrincipal(who, async ({ tx }) => {
      const rows = (await tx.execute(
        sqlTag`select app.record_commission_accrual(${newId()}::uuid, ${order}::uuid, ${rule}::uuid,
                                                    ${measure}::numeric, ${amount}::numeric) as id`,
      )) as unknown as { id: string | null }[];
      return rows[0]?.id ?? null;
    });

  it('records a commission only for the rule in force and the amount it gives', async () => {
    const order = await confirmedWithoutAccrual(ids.partnerPercent);
    // 2.5% of the taxable value 60,855.00 is 1,521.38.
    expect(await refusal(record(lc, order.id, ids.ruleFuture, '60855.000', '1521.38'))).toMatch(
      /not the one in force/,
    );
    expect(await refusal(record(lc, order.id, ids.rulePercent, '60855.000', '1521.37'))).toMatch(
      /does not follow its rule/,
    );
    expect(await refusal(record(lc, order.id, ids.rulePercent, '1.000', '1521.38'))).toMatch(
      /does not follow its rule/,
    );
    // Only someone who may confirm the order records it.
    expect(
      await refusal(record(otherLc, order.id, ids.rulePercent, '60855.000', '1521.38')),
    ).toMatch(/sales.order.confirm over the order/);
    expect(await accrualOf(order.id)).toBeUndefined();
    expect(await record(lc, order.id, ids.rulePercent, '60855.000', '1521.38')).not.toBeNull();
    expect(await accrualOf(order.id)).toMatchObject({ amount: '1521.38' });

    // A rule that is not yet in force, or has ended, is refused for its own partner.
    for (const [partner, rule] of [
      [ids.partnerFuture, ids.ruleFuture],
      [ids.partnerEnded, ids.ruleEnded],
    ] as const) {
      const out = await confirmedWithoutAccrual(partner);
      expect(await refusal(record(lc, out.id, rule, '1.000', '900.00'))).toMatch(
        /not the one in force/,
      );
    }
  });

  it('records a per-kW commission only for the size of the lead’s sizing', async () => {
    const order = await confirmedWithoutAccrual(ids.partnerPerKw);
    // The sizing recommends 2.7 kWp; a caller's own size is not taken.
    const wrong = '99.000';
    expect(await refusal(record(lc, order.id, ids.rulePerKw, wrong, '99000.00'))).toMatch(
      /not the lead's size/,
    );
    expect(await refusal(record(lc, order.id, ids.rulePerKw, '2.700', '1.00'))).toMatch(
      /does not follow its rule/,
    );
    expect(await record(lc, order.id, ids.rulePerKw, '2.700', '2700.00')).not.toBeNull();
  });

  it('records the commission of the largest order a money column holds', async () => {
    const order = await confirmedWithoutAccrual(ids.partnerPercent);
    // The largest taxable value numeric(14,2) allows, with no tax.
    const largest = '999999999999.99';
    await asMigrator(
      (m) => m`
        update sales_orders
           set subtotal = ${largest}, cgst = 0, sgst = 0, igst = 0, tax_total = 0, round_off = 0,
               grand_total = ${largest}
         where id = ${order.id}`,
    );
    // 2.5% of 999,999,999,999.99 is 24,999,999,999.99975, rounded half-up to the paisa.
    expect(
      await record(lc, order.id, ids.rulePercent, `${largest}0`, '25000000000.00'),
    ).not.toBeNull();
    expect(await accrualOf(order.id)).toMatchObject({
      basis: 'percent',
      measure: '999999999999.990',
      amount: '25000000000.00',
    });
  });

  it('uses no rule that is not in force on the confirmation date', async () => {
    for (const partner of [ids.partnerFuture, ids.partnerEnded]) {
      const order = await acceptedOrder(partner);
      await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
      expect(await accrualOf(order.id)).toBeUndefined();
    }
    // An archived rule is not in force either.
    await asMigrator(
      (m) => m`update commission_rules set archived_at = now() where id = ${ids.rulePercent}`,
    );
    try {
      const order = await acceptedOrder(ids.partnerPercent);
      await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
      expect(await accrualOf(order.id)).toBeUndefined();
    } finally {
      await asMigrator(
        (m) => m`update commission_rules set archived_at = null where id = ${ids.rulePercent}`,
      );
    }
  });

  it('uses a partner’s own rule over the group’s default, and the default for a partner with none', async () => {
    await asMigrator(
      (
        m,
      ) => m`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by)
               values (${ids.ruleDefault}, null, 'fixed', 777.00, '2026-01-01', ${exec.id})`,
    );
    try {
      const own = await acceptedOrder(ids.partnerPercent);
      await run(lc, confirmSalesOrder, { entityId: E, orderId: own.id });
      expect(await accrualOf(own.id)).toMatchObject({
        commission_rule_id: ids.rulePercent,
        basis: 'percent',
        amount: '1521.38',
      });
      const none = await acceptedOrder(ids.partnerNone);
      await run(lc, confirmSalesOrder, { entityId: E, orderId: none.id });
      expect(await accrualOf(none.id)).toMatchObject({
        partner_id: ids.partnerNone,
        commission_rule_id: ids.ruleDefault,
        basis: 'fixed',
        amount: '777.00',
      });
    } finally {
      // Archived, so no later test finds it; the file's cleanup deletes it with the accruals.
      await asMigrator(
        (m) => m`update commission_rules set archived_at = now() where id = ${ids.ruleDefault}`,
      );
    }
  });

  it('is cancelled with its order by the General Manager; the lead stays won', async () => {
    const order = await acceptedOrder(ids.partnerPercent);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });
    const input = { entityId: E, orderId: order.id, reason: 'The customer changed their mind' };
    expect(await failure(lc, cancelSalesOrder, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(gm, cancelSalesOrder, { ...input, reason: ' ' })).toMatchObject({
      code: 'validation_failed',
    });
    // A General Manager of company 1 is outside the request; one of both companies finds no
    // order of company 4 under company 1 (audit OPS-6).
    expect(await failure(gm1, cancelSalesOrder, input)).toMatchObject({ code: 'forbidden' });
    const both = await createTestPrincipal('general_manager', [1, E]);
    expect(await failure(both, cancelSalesOrder, { ...input, entityId: 1 })).toMatchObject({
      code: 'not_found',
      reason: 'order_missing',
    });
    const cancelled = await run<SalesOrderDto>(gm, cancelSalesOrder, input);
    expect(cancelled).toMatchObject({
      state: 'cancelled',
      cancelReason: 'The customer changed their mind',
      canCancel: false,
    });
    expect(await accrualOf(order.id)).toMatchObject({ state: 'cancelled' });
    const [lead] = await asMigrator(
      (m) =>
        m<{ state: string }[]>`select state from opportunities where id = ${order.opportunityId}`,
    );
    expect(lead?.state).toBe('won');
    expect((await eventsOf(order.id)).at(-1)).toEqual({
      type: 'sales.order.cancelled',
      payload: {
        v: 1,
        accountId: order.accountId,
        opportunityId: order.opportunityId,
        fromState: 'confirmed',
      },
    });
  });
});

describe('dealer terms and outstanding (SALE-4, SALE-6)', () => {
  it('Accounts enter terms and outstanding, kept as history, and the list shows the exposure', async () => {
    const dealer = await newDealer();
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '20000.00',
      creditDays: 15,
    });
    await run(accounts, setDealerTerms, {
      entityId: E,
      accountId: dealer,
      creditLimit: '40000.00',
      creditDays: 30,
    });
    await run(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: dealer,
      outstanding: '5000.00',
      oldestUnpaidInvoiceDate: daysAgo(10),
      oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0002',
      asOf: yesterday(),
    });
    const order = await dealerOrder(dealer, 1);
    await run(lc, confirmSalesOrder, { entityId: E, orderId: order.id });

    const history = await asPrincipal(accounts, (context) =>
      dealerCreditHistory(context, { entityId: E, accountId: dealer }),
    );
    expect(history.terms.map((t) => [t.creditLimit, t.creditDays])).toEqual([
      ['40000.00', 30],
      ['20000.00', 15],
    ]);
    expect(history.outstanding).toHaveLength(1);

    let found: unknown;
    let cursor: string | undefined;
    do {
      const page = await asPrincipal(accounts, (context) =>
        listDealerCredit(context, { entityId: E, limit: 100, ...(cursor ? { cursor } : {}) }),
      );
      found = found ?? page.items.find((row) => row.accountId === dealer);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined && found === undefined);
    expect(found).toMatchObject({
      creditLimit: '40000.00',
      creditDays: 30,
      outstanding: '5000.00',
      oldestUnpaidInvoiceNo: 'RCREF/SI/TEST/0002',
      asOf: yesterday(),
      confirmedUnpaid: '13440.00',
      exposure: '18440.00',
    });
  });

  it('refuses a customer who is not a dealer, a date after today, other people and another company', async () => {
    const dealer = await newDealer();
    const lead = await sizedLead();
    const terms = { entityId: E, accountId: dealer, creditLimit: '1000.00', creditDays: 10 };
    expect(
      await failure(accounts, setDealerTerms, { ...terms, accountId: lead.accountId }),
    ).toMatchObject({ reason: 'credit_not_dealer' });
    expect(
      await failure(accounts, recordDealerOutstanding, {
        entityId: E,
        accountId: dealer,
        outstanding: '1.00',
        oldestUnpaidInvoiceDate: null,
        oldestUnpaidInvoiceNo: null,
        asOf: istCalendarDate(new Date(Date.now() + 3 * 86_400_000)),
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'outstanding_date_future' });
    for (const who of [lc, gm]) {
      expect(await failure(who, setDealerTerms, terms)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await failure(accounts1, setDealerTerms, terms)).toMatchObject({ code: 'forbidden' });
    expect(await failure(accounts, setDealerTerms, { ...terms, entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
    await expect(
      asPrincipal(lc, (context) => listDealerCredit(context, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  // Audit OPS-6: the outstanding has the refusals the terms have. A Lead Converter and a General
  // Manager hold no sales.credit.write; Accounts of company 1 are outside the request; Accounts of
  // both companies find no dealer of company 4 under company 1. Nothing is recorded.
  it('records no outstanding for other people, another company or a dealer of another company', async () => {
    const dealer = await newDealer();
    const outstanding = (entityId: number) => ({
      entityId,
      accountId: dealer,
      outstanding: '1.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: yesterday(),
    });
    for (const who of [lc, gm]) {
      expect(await failure(who, recordDealerOutstanding, outstanding(E))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await failure(accounts1, recordDealerOutstanding, outstanding(E))).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(accounts, recordDealerOutstanding, outstanding(1))).toMatchObject({
      code: 'forbidden',
    });
    const both = await createTestPrincipal('accounts', [1, E]);
    expect(await failure(both, recordDealerOutstanding, outstanding(1))).toMatchObject({
      code: 'not_found',
      reason: 'account_missing',
    });
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from dealer_outstanding where account_id = ${dealer}`,
    );
    expect(row?.n).toBe(0);
  });
});

describe('the order lists', () => {
  it('lists orders by state, on Account 360, and only those the caller reads', async () => {
    const dealer = await newDealer();
    const order = await dealerOrder(dealer, 1);
    const drafts = await asPrincipal(lc, (context) =>
      listSalesOrders(context, { entityId: E, state: 'draft', limit: 100 }),
    );
    expect(drafts.items.every((row) => row.state === 'draft')).toBe(true);
    expect(drafts.items.some((row) => row.id === order.id)).toBe(true);
    const mine = await asPrincipal(lc, (context) => accountSalesOrders(context, dealer, E));
    expect(mine.map((row) => row.soNo)).toEqual([order.soNo]);
    const theirs = await asPrincipal(otherLc, (context) =>
      listSalesOrders(context, { entityId: E, limit: 100 }),
    );
    expect(theirs.items.some((row) => row.id === order.id)).toBe(false);
  });

  it('finds an order by any part of its number, in ⌘K and on /orders, only for whoever reads it (RPT-03)', async () => {
    const dealer = await newDealer();
    const order = await dealerOrder(dealer, 1);
    const tail = order.soNo.slice(-6);
    const hits = await asPrincipal(lc, (context) =>
      searchSalesOrders(context, { q: order.soNo, limit: 8 }),
    );
    // The number typed whole comes first.
    expect(hits[0]).toMatchObject({ id: order.id, soNo: order.soNo, state: order.state });
    const byPart = await asPrincipal(lc, (context) =>
      searchSalesOrders(context, { q: tail, limit: 20 }),
    );
    expect(byPart.map((hit) => hit.id)).toContain(order.id);
    const listed = await asPrincipal(lc, (context) =>
      listSalesOrders(context, { entityId: E, q: order.soNo, limit: 100 }),
    );
    expect(listed.items.map((row) => row.id)).toEqual([order.id]);
    expect(listed.searchCapped).toBe(false);
    // The status filter applies before the search's limit: another status finds nothing.
    const confirmed = await asPrincipal(lc, (context) =>
      listSalesOrders(context, { entityId: E, q: order.soNo, state: 'confirmed', limit: 100 }),
    );
    expect(confirmed.items).toEqual([]);
    const theirs = await asPrincipal(otherLc, (context) =>
      searchSalesOrders(context, { q: order.soNo, limit: 8 }),
    );
    expect(theirs).toEqual([]);
    // A request for another company never finds it.
    const elsewhere = await asPrincipal(principalFor('general_manager', [1]), (context) =>
      searchSalesOrders(context, { q: order.soNo, limit: 8 }),
    );
    expect(elsewhere).toEqual([]);
  });

  it('refuses the number search to a role that reads neither leads nor customers', async () => {
    const hr = await createTestPrincipal('hr_admin', [E]);
    await expect(
      asPrincipal(hr, (context) => searchSalesOrders(context, { q: 'SO/2026', limit: 8 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

function sqlCount(orderId: string) {
  return sqlTag`select count(*)::int as n from commission_accruals where sales_order_id = ${orderId}`;
}
