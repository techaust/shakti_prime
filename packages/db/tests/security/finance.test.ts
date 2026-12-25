import {
  AGENT_ROLE_KEYS,
  newId,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tierId } from '../../seeds/price-tiers';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  principalFor,
  stageId,
  SWEEP_POOLS,
  withoutContextOn,
  withoutGrants,
  type SweepPool,
} from '../../src/testing/index';

// FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1, the FN1 row
// security migration): a proforma is issued only by finance.proforma.write from a confirmed order,
// with the order's totals, and its lines only as the order's lines value for value, in the
// transaction that issued it; afterwards only its cancel changes. Payment terms are the
// Executive's and never change. An order's milestones are written only through
// app.record_order_milestones(), summing to the total and following the terms, and change by a
// request only through the Executive's waiver. finance.read decides who reads them. Company 4
// holds this file's rows; every amount is a synthetic test value.

const E = 4;
const LIST = '01990000-0000-7000-8000-000000f20001';
const ITEM = '01990000-0000-7000-8000-000000f20002';
const RATE = '01990000-0000-7000-8000-000000f20003';
const QUOTE_TOTAL = '1180.00';

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let lc: Principal;
let otherLc: Principal;
let accounts: Principal;
let exec: Principal;
let inventory: Principal;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/**
 * A customer of company 4 whose relationship `owner` holds, and its confirmed order with one line. It
 * has no lead, so it follows the standard terms; a dealer's follows the terms of dealers, or none
 * published, the dealer's own days.
 */
async function confirmedOrder(
  owner: Principal = lc,
  state = 'confirmed',
  type: 'farm' | 'dealer' = 'farm',
): Promise<string> {
  const account = newId();
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, ${type}, 'Finance policy customer', ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${E}, ${owner.id}, ${owner.teamId ?? null}, ${owner.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${id}, ${E}, ${`FNRLS/${id}`}, '2098-99', ${account}, ${tierId('dealer')}, ${LIST}, '08',
                'intra', ${state}, ${state === 'draft' ? null : new Date()},
                ${state === 'draft' ? null : owner.id}, 1000.00, 90.00, 90.00, 0, 180.00, 0,
                ${QUOTE_TOTAL}, ${owner.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                 cgst, sgst, igst, line_total)
        values (${newId()}, ${E}, ${id}, 1, ${ITEM}, 'FNRLS-ITEM', 'finance policy item', 'nos', 2,
                500.00, '8479', ${RATE}, 18.00, 1000.00, 90.00, 90.00, 0, 1180.00)`;
    }),
  );
  return id;
}

/** A proforma row of the order as `by` would insert it, with its totals overridable. */
const insertProforma = (id: string, orderId: string, by: Principal, grandTotal = QUOTE_TOTAL) =>
  sql`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
                             supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                             grand_total, created_by)
      values (${id}, ${E}, ${`FNRLS/PI/${id}`}, '2098-99', ${orderId}, '08', 'intra', 1000.00, 90.00,
              90.00, 0, 180.00, ${Number(grandTotal) - 1180}, ${grandTotal}, ${by.id})`;

/** A copy of the order's line into the proforma, with its unit price overridable. */
const copyLine = (proformaId: string, orderId: string, unitPrice = '500.00') =>
  sql`insert into proforma_lines (id, entity_id, proforma_id, sales_order_line_id, position, item_id,
                                  kit_id, sku, description, unit, qty, unit_price, hsn, works_contract,
                                  tax_rate_id, tax_rate_pct, composite_rule_id, goods_rate_pct,
                                  services_rate_pct, taxable_value, goods_taxable, services_taxable,
                                  cgst, sgst, igst, line_total)
      select ${newId()}, l.entity_id, ${proformaId}, l.id, l.position, l.item_id, l.kit_id, l.sku,
             l.description, l.unit, l.qty, ${unitPrice}::numeric, l.hsn, l.works_contract,
             l.tax_rate_id, l.tax_rate_pct, l.composite_rule_id, l.goods_rate_pct,
             l.services_rate_pct, l.taxable_value, l.goods_taxable, l.services_taxable, l.cgst,
             l.sgst, l.igst, l.line_total
        from sales_order_lines l where l.sales_order_id = ${orderId}`;

const rows = (order: string, amounts: readonly string[], keys = ['advance', 'balance']) =>
  JSON.stringify(
    amounts.map((amount, i) => ({
      id: newId(),
      key: keys[i],
      label: i === 0 ? 'Advance' : 'Balance',
      percent: '50.00',
      amount,
      dueRule: i === 0 ? 'on_confirmation' : 'before_dispatch',
      dueDays: null,
      loanGate: 'none',
      state: i === 0 ? 'due' : 'pending',
      dueOn: i === 0 ? '2098-04-01' : null,
      order,
    })),
  );

const record = (by: Principal, orderId: string, json: string, template: string | null = null) =>
  asPrincipal(by, async ({ tx }) =>
    tx.execute(
      sql`select app.record_order_milestones(${orderId}::uuid, ${template}::uuid, ${json}::jsonb) as n`,
    ),
  );

const one = async <T>(by: Principal, query: ReturnType<typeof sql>): Promise<T | undefined> =>
  asPrincipal(by, async ({ tx }) => {
    const [row] = (await tx.execute(query)) as unknown as T[];
    return row;
  });

beforeAll(async () => {
  const team = await createTestTeam(E, 'finance policy team');
  const otherTeam = await createTestTeam(E, 'finance policy other team');
  lc = await createTestPrincipal('tele_caller_lc', [E], { teamId: team });
  otherLc = await createTestPrincipal('tele_caller_lc', [E], { teamId: otherTeam });
  accounts = await createTestPrincipal('accounts', [E]);
  exec = await createTestPrincipal('executive');
  inventory = await createTestPrincipal('inventory_manager', [E]);
  await asMigrator(async (m) => {
    await m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
            values (${LIST}, ${tierId('dealer')}, ${E}, 9300, '2090-01-01', now()) on conflict (id) do nothing`;
    await m`insert into items (id, sku, name, category, hsn) values
            (${ITEM}, 'FNRLS-ITEM', 'finance policy item', 'other', '8479') on conflict (id) do nothing`;
    await m`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
            values (${RATE}, ${ITEM}, 18.00, '2090-01-01', 'finance policy test') on conflict (id) do nothing`;
  });
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where price_list_id = ${LIST}`;
      await tx`delete from customer_loans where sales_order_id in (${orders})`;
      await tx`delete from payment_milestones where sales_order_id in (${orders})`;
      await tx`delete from proforma_lines where proforma_id in
                 (select id from proformas where sales_order_id in (${orders}))`;
      await tx`delete from proformas where sales_order_id in (${orders})`;
      await tx`delete from files where purpose = 'proforma_pdf' and entity_id = ${E}
                 and sha256 = ${'e'.repeat(64)}`;
      await tx`delete from payment_milestone_templates where entity_id = ${E}`;
      await tx`delete from sales_order_lines where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${LIST}`;
      await tx`delete from quotes where price_list_id = ${LIST}`;
      await tx`delete from tax_rates where id = ${RATE}`;
    }),
  );
  await closeDb();
});

describe('proformas and proforma_lines', () => {
  it('are issued by Accounts from a confirmed order with its totals, the lines copied value for value', async () => {
    const orderId = await confirmedOrder();
    const id = newId();
    await asPrincipal(accounts, async ({ tx }) => {
      await tx.execute(insertProforma(id, orderId, accounts));
      await tx.execute(copyLine(id, orderId));
    });
    const seen = await one<{ n: number }>(
      accounts,
      sql`select count(*)::int as n from proforma_lines where proforma_id = ${id}`,
    );
    expect(seen?.n).toBe(1);
  });

  it('refuses a proforma by a Lead Converter, of a draft order, or with totals the order does not have', async () => {
    const orderId = await confirmedOrder();
    const draft = await confirmedOrder(lc, 'draft');
    for (const [by, order, total] of [
      [lc, orderId, QUOTE_TOTAL],
      [accounts, draft, QUOTE_TOTAL],
      [accounts, orderId, '1180.50'],
    ] as const) {
      expect(
        await failure(
          asPrincipal(by, async ({ tx }) => tx.execute(insertProforma(newId(), order, by, total))),
        ),
      ).toMatch(/row-level security/);
    }
  });

  it('refuses a line whose price is not the order line’s, and a line added in a later transaction', async () => {
    const orderId = await confirmedOrder();
    const id = newId();
    expect(
      await failure(
        asPrincipal(accounts, async ({ tx }) => {
          await tx.execute(insertProforma(id, orderId, accounts));
          await tx.execute(copyLine(id, orderId, '499.00'));
        }),
      ),
    ).toMatch(/row-level security/);
    await asPrincipal(accounts, async ({ tx }) =>
      tx.execute(insertProforma(id, orderId, accounts)),
    );
    expect(
      await failure(asPrincipal(accounts, async ({ tx }) => tx.execute(copyLine(id, orderId)))),
    ).toMatch(/row-level security/);
  });

  it('keeps one live proforma per order, changes only by its cancel, once, and keeps its lines', async () => {
    const orderId = await confirmedOrder();
    const id = newId();
    await asPrincipal(accounts, async ({ tx }) => {
      await tx.execute(insertProforma(id, orderId, accounts));
      await tx.execute(copyLine(id, orderId));
    });
    expect(
      await failure(
        asPrincipal(accounts, async ({ tx }) =>
          tx.execute(insertProforma(newId(), orderId, accounts)),
        ),
      ),
    ).toMatch(/proformas_order_live_unique/);
    expect(
      await failure(
        asPrincipal(accounts, async ({ tx }) =>
          tx.execute(sql`update proformas set grand_total = 1 where id = ${id}`),
        ),
      ),
    ).toMatch(/permission denied/);
    const cancel = (by: Principal, name: string) =>
      asPrincipal(by, async ({ tx }) =>
        tx.execute(sql`update proformas set state = 'cancelled', cancel_reason = 'wrong address',
                         cancelled_at = now(), cancelled_by = ${name}, updated_by = ${by.id}
                        where id = ${id}`),
      );
    expect(await failure(cancel(accounts, exec.id))).toMatch(/changes only by its cancel/);
    await cancel(accounts, accounts.id);
    expect(await failure(cancel(accounts, accounts.id))).toMatch(/changes only by its cancel/);
    expect(await failure(asMigrator((m) => m`delete from proformas where id = ${id}`))).toMatch(
      /never removed/,
    );
    expect(
      await failure(
        asMigrator((m) => m`update proforma_lines set unit_price = 1 where proforma_id = ${id}`),
      ),
    ).toMatch(/append-only/);
  });
});

describe('app.proforma_for_print(): what a proforma asks for now, and when it was cancelled', () => {
  const printOf = (id: string) => sql`select app.proforma_for_print(${id}::uuid) as proforma`;
  interface Printed {
    [field: string]: unknown;
    cancelledAt: string | null;
    milestones: Record<string, unknown>[];
  }
  /** The proforma as `by` reads it on `pool`; null when it is not theirs to read. */
  const printed = async (by: Principal, pool: SweepPool, id: string): Promise<Printed | null> =>
    asPrincipalOn(by, pool, async ({ tx }) => {
      const [row] = (await tx.execute(printOf(id))) as unknown as { proforma: Printed | null }[];
      return row?.proforma ?? null;
    });
  /** An issued proforma with its two payments: the first due and part paid, the second waiting. */
  async function asked(): Promise<{ id: string; orderId: string }> {
    const orderId = await confirmedOrder();
    const id = newId();
    await asPrincipal(accounts, async ({ tx }) => {
      await tx.execute(insertProforma(id, orderId, accounts));
      await tx.execute(copyLine(id, orderId));
    });
    await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
    await asMigrator(
      (m) => m`update payment_milestones set state = 'part_paid', paid_amount = 90.50
                where sales_order_id = ${orderId} and seq = 1`,
    );
    return { id, orderId };
  }

  it('answers the render worker what was paid of each payment and the day it fell due, and nothing more than it did', async () => {
    const { id } = await asked();
    for (const pool of SWEEP_POOLS) {
      const proforma = await printed(workers(), pool, id);
      expect(proforma?.milestones, pool).toEqual([
        {
          label: 'Advance',
          amount: '590.00',
          paidAmount: '90.50',
          dueRule: 'on_confirmation',
          dueDays: null,
          dueOn: '2098-04-01',
          state: 'part_paid',
          waitsForLoan: null,
        },
        {
          label: 'Balance',
          amount: '590.00',
          paidAmount: '0.00',
          dueRule: 'before_dispatch',
          dueDays: null,
          dueOn: null,
          state: 'pending',
          waitsForLoan: null,
        },
      ]);
      expect(proforma?.cancelledAt, pool).toBeNull();
      // The whole answer, by name: a field added to it is a decision, never an accident.
      expect(Object.keys(proforma ?? {}).sort(), pool).toEqual(
        [
          ...['id', 'entityId', 'proformaNo', 'state', 'createdAt', 'cancelledAt', 'soNo'],
          ...['placeOfSupplyState', 'supplyKind', 'subtotal', 'cgst', 'sgst', 'igst', 'roundOff'],
          ...['grandTotal', 'customerName', 'customerGstin', 'site', 'preparedBy', 'lines'],
          'milestones',
        ].sort(),
      );
      expect(JSON.stringify(proforma), pool).not.toMatch(/phone|email|cost|margin|reason/i);
    }
  });

  it('says which payment waits for the customer’s loan, until the loan gets there', async () => {
    const { id, orderId } = await asked();
    await asMigrator(
      (m) => m`update payment_milestones set loan_gate = 'disbursed'
                where sales_order_id = ${orderId} and seq = 2`,
    );
    const waits = async (pool: SweepPool) =>
      (await printed(workers(), pool, id))?.milestones.map((m) => m.waitsForLoan);
    const loan = newId();
    await asMigrator(
      (m) => m`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name,
                                           amount, created_by)
        select ${loan}, ${E}, account_id, id, 'Proforma print lender', 500.00, ${accounts.id}
          from sales_orders where id = ${orderId}`,
    );
    for (const pool of SWEEP_POOLS) expect(await waits(pool), pool).toEqual([null, 'disbursed']);
    await asMigrator(
      (m) => m`update customer_loans set state = 'sanctioned', sanctioned_amount = 500.00,
                      sanctioned_at = now() where id = ${loan}`,
    );
    for (const pool of SWEEP_POOLS) expect(await waits(pool), pool).toEqual([null, 'disbursed']);
    await asMigrator(
      (m) => m`update customer_loans set state = 'disbursed', disbursed_at = now()
                where id = ${loan}`,
    );
    for (const pool of SWEEP_POOLS) expect(await waits(pool), pool).toEqual([null, null]);
  });

  it('says when a cancelled proforma was cancelled, never why or by whom', async () => {
    const { id } = await asked();
    await asPrincipal(accounts, async ({ tx }) =>
      tx.execute(sql`update proformas set state = 'cancelled', cancel_reason = 'office words only',
                       cancelled_at = '2098-04-03T05:00:00Z', cancelled_by = ${accounts.id},
                       updated_by = ${accounts.id} where id = ${id}`),
    );
    for (const pool of SWEEP_POOLS) {
      const proforma = await printed(workers(), pool, id);
      expect(proforma?.state, pool).toBe('cancelled');
      expect(new Date(proforma?.cancelledAt ?? '').toISOString(), pool).toBe(
        '2098-04-03T05:00:00.000Z',
      );
      expect(JSON.stringify(proforma), pool).not.toContain('office words only');
    }
  });

  it('refuses every role and every agent, though they read the order’s payments on the screen', async () => {
    const { id } = await asked();
    const people = STAFF_ROLE_KEYS.map((role) =>
      principalFor(role, [E], {
        id: lc.id,
        ...(lc.teamId === undefined ? {} : { teamId: lc.teamId }),
      }),
    );
    const agents = AGENT_ROLE_KEYS.map((role) => principalFor(role, [E]));
    for (const by of [...people, ...agents, accounts, exec, withoutGrants(workers())]) {
      for (const pool of SWEEP_POOLS) {
        expect(await failure(printed(by, pool, id)), `${by.roleKey} on ${pool}`).toBe(
          'files.process is required',
        );
      }
    }
  });

  it('answers nothing to the worker of another company, and nothing at all without a context', async () => {
    const { id } = await asked();
    for (const pool of SWEEP_POOLS) {
      for (const entityId of [1, 2, 3]) {
        const elsewhere = { ...workers(), entityIds: [entityId] };
        expect(await printed(elsewhere, pool, id), `company ${entityId} on ${pool}`).toBeNull();
      }
      expect(await failure(withoutContextOn(pool, printOf(id))), pool).toBe(
        'files.process is required',
      );
    }
  });
});

describe('payment_milestone_templates', () => {
  it('are published by the Executive alone and never changed', async () => {
    // The next version of the company's terms for the segment, whatever an earlier run left.
    const [latest] = await asMigrator(
      (m) => m<
        { v: number }[]
      >`select coalesce(max(version), 0)::int as v from payment_milestone_templates
                                 where entity_id = ${E} and segment = 'commercial_epc'`,
    );
    const next = (latest?.v ?? 0) + 1;
    const insert = (by: Principal, version: number) =>
      asPrincipal(by, async ({ tx }) =>
        tx.execute(sql`insert into payment_milestone_templates (id, entity_id, segment, version, steps_json, created_by)
                       values (${newId()}, ${E}, 'commercial_epc', ${version}, '[{}]'::jsonb, ${by.id})`),
      );
    expect(await failure(insert(accounts, next))).toMatch(/row-level security/);
    await insert(exec, next);
    expect(await failure(insert(exec, next))).toMatch(/payment_milestone_templates_version_unique/);
    expect(
      await failure(
        asMigrator(
          (m) => m`update payment_milestone_templates set version = 2 where entity_id = ${E}`,
        ),
      ),
    ).toMatch(/append-only/);
    // Read with finance.read: Accounts and a Lead Converter of the company, not a store manager.
    const count = (by: Principal) =>
      one<{ n: number }>(
        by,
        sql`select count(*)::int as n from payment_milestone_templates
             where segment = 'commercial_epc' and version = ${next}`,
      );
    expect((await count(accounts))?.n).toBe(1);
    expect((await count(lc))?.n).toBe(1);
    expect((await count(await createTestPrincipal('store_manager', [E])))?.n).toBe(0);
  });
});

describe('payment_milestones and app.record_order_milestones()', () => {
  it('are never written directly by a request', async () => {
    const orderId = await confirmedOrder();
    expect(
      await failure(
        asPrincipal(accounts, async ({ tx }) =>
          tx.execute(sql`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label,
                           amount, due_rule, state, created_by)
                         values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', ${QUOTE_TOTAL},
                                 'on_confirmation', 'pending', ${accounts.id})`),
        ),
      ),
    ).toMatch(/permission denied/);
  });

  it('records milestones summing to the total, once, for the platform or Accounts', async () => {
    const orderId = await confirmedOrder();
    expect(await failure(record(accounts, orderId, rows(orderId, ['590.00', '589.00'])))).toMatch(
      /add up to the order total/,
    );
    await record(workers(), orderId, rows(orderId, ['590.00', '590.00']));
    expect(await failure(record(accounts, orderId, rows(orderId, ['590.00', '590.00'])))).toMatch(
      /payment_milestones_order_seq_unique/,
    );
    const other = await confirmedOrder();
    await record(accounts, other, rows(other, ['1180.00'], ['whole']));
  });

  it('takes one payment, their own days after the invoice, for a dealer with no published terms', async () => {
    const orderId = await confirmedOrder(lc, 'confirmed', 'dealer');
    const plan = (change: object) =>
      JSON.stringify([
        {
          id: newId(),
          key: 'on_credit',
          label: 'On credit',
          percent: '100.00',
          amount: QUOTE_TOTAL,
          dueRule: 'days_after_invoice',
          dueDays: 30,
          loanGate: 'none',
          state: 'pending',
          dueOn: null,
          ...change,
        },
      ]);
    const own = /a dealer on credit pays by their own days/;
    // Nobody set their days yet: no plan is taken for them.
    expect(await failure(record(accounts, orderId, plan({})))).toMatch(own);
    await asMigrator(
      (
        m,
      ) => m`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
               select ${newId()}, entity_id, account_id, 100000.00, 30, ${exec.id}
                 from sales_orders where id = ${orderId}`,
    );
    for (const change of [{ dueDays: 45 }, { dueRule: 'on_confirmation', dueDays: null }]) {
      expect(await failure(record(accounts, orderId, plan(change)))).toMatch(own);
    }
    expect(await failure(record(accounts, orderId, rows(orderId, ['590.00', '590.00'])))).toMatch(
      own,
    );
    await record(accounts, orderId, plan({}));
  });

  it('refuses a caller without the grants, an order outside the request, a draft order and steps the terms do not have', async () => {
    const orderId = await confirmedOrder();
    expect(await failure(record(lc, orderId, rows(orderId, ['590.00', '590.00'])))).toMatch(
      /finance.milestones.process or finance.payment.write is required/,
    );
    // Accounts of company 1: company 4's order is outside the request.
    const accounts1 = principalFor('accounts', [1], { id: accounts.id });
    expect(await failure(record(accounts1, orderId, rows(orderId, ['590.00', '590.00'])))).toMatch(
      /not one of the request/,
    );
    const draft = await confirmedOrder(lc, 'draft');
    expect(await failure(record(accounts, draft, rows(draft, ['590.00', '590.00'])))).toMatch(
      /confirmed order/,
    );
    // Terms of the order's segment exist: a plan from the named default, or from steps the terms
    // do not have, is refused.
    const ofDealer = await confirmedOrder(lc, 'confirmed', 'dealer');
    const template = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestone_templates (id, entity_id, segment, version, steps_json, created_by)
               values (${template}, ${E}, 'dealer_wholesale', 1, ${m.json([
                 {
                   key: 'advance',
                   label: 'Advance',
                   percent: '50.00',
                   amount: null,
                   dueRule: 'on_confirmation',
                   dueDays: null,
                   loanGate: 'none',
                 },
                 {
                   key: 'balance',
                   label: 'Balance',
                   percent: '50.00',
                   amount: null,
                   dueRule: 'on_installation',
                   dueDays: null,
                   loanGate: 'none',
                 },
               ])}, ${exec.id})`,
    );
    expect(await failure(record(accounts, ofDealer, rows(ofDealer, ['590.00', '590.00'])))).toMatch(
      /from the current terms/,
    );
    expect(
      await failure(record(accounts, ofDealer, rows(ofDealer, ['590.00', '590.00']), template)),
    ).toMatch(/from the current terms/);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from payment_milestone_templates where id = ${template}`;
      }),
    );
  });

  it('change by a request only through the Executive’s waiver, in their own name, once', async () => {
    const orderId = await confirmedOrder();
    await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
    const waive = (by: Principal, name: string) =>
      asPrincipal(by, async ({ tx }) =>
        tx.execute(sql`update payment_milestones set state = 'waived', waived_at = now(),
                         waived_by = ${name}, waive_reason = 'settled', updated_by = ${by.id}
                        where sales_order_id = ${orderId} and key = 'balance' returning id`),
      );
    // Accounts' update reaches no row.
    expect(await waive(accounts, accounts.id)).toHaveLength(0);
    expect(await failure(waive(exec, accounts.id))).toMatch(/changes only by its waiver/);
    expect(await waive(exec, exec.id)).toHaveLength(1);
    expect(await failure(waive(exec, exec.id))).toMatch(/changes only by its waiver/);
    expect(
      await failure(
        asPrincipal(exec, async ({ tx }) =>
          tx.execute(
            sql`update payment_milestones set amount = 1 where sales_order_id = ${orderId}`,
          ),
        ),
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(
        asMigrator((m) => m`delete from payment_milestones where sales_order_id = ${orderId}`),
      ),
    ).toMatch(/never removed/);
  });
});

describe('finance.read and the gates', () => {
  it('reads an order’s milestones with finance.read over it: its LC, not another LC, not the platform', async () => {
    const orderId = await confirmedOrder();
    await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
    const count = (by: Principal) =>
      one<{ n: number }>(
        by,
        sql`select count(*)::int as n from payment_milestones where sales_order_id = ${orderId}`,
      );
    expect((await count(lc))?.n).toBe(2);
    expect((await count(accounts))?.n).toBe(2);
    expect((await count(otherLc))?.n).toBe(0);
    expect((await count(workers()))?.n).toBe(0);
    expect((await count(inventory))?.n).toBe(0);
  });

  it('app.order_dispatch_payment_gate() is open while a before-dispatch milestone is unsettled', async () => {
    const orderId = await confirmedOrder();
    const gate = (by: Principal) =>
      one<{ gate: string | null }>(
        by,
        sql`select app.order_dispatch_payment_gate(${orderId}::uuid) as gate`,
      );
    // No milestones yet, under the standard terms (a balance before dispatch): the dispatch waits
    // until they are planned (review finding 3).
    expect((await gate(inventory))?.gate).toBe('open');
    // Whoever sends another company's goods is told nothing of it.
    const elsewhere = await createTestPrincipal('inventory_manager', [1]);
    expect((await gate(elsewhere))?.gate).toBeNull();
    await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
    expect((await gate(inventory))?.gate).toBe('open');
    expect((await gate(lc))?.gate).toBe('open');
    expect((await gate(otherLc))?.gate).toBeNull();
    expect(await failure(gate(workers()))).toMatch(/inventory.dispatch.write or finance.read/);
    await asMigrator(
      (m) => m`update payment_milestones set state = 'paid', paid_amount = amount
                where sales_order_id = ${orderId} and due_rule = 'before_dispatch'`,
    );
    expect((await gate(inventory))?.gate).toBe('clear');
  });

  it('app.order_dispatch_payment_gate() says yes or no to a person who reads the order, and to nobody for another’s', async () => {
    const gate = (by: Principal, orderId: string) =>
      one<{ gate: string | null }>(
        by,
        sql`select app.order_dispatch_payment_gate(${orderId}::uuid) as gate`,
      );
    const theirs = await confirmedOrder();
    // Neither reads payments nor sends goods.
    for (const role of ['store_manager', 'tele_caller_cc'] as const) {
      const who = await createTestPrincipal(role, [E]);
      const orderId = await confirmedOrder(who);
      expect((await gate(who, orderId))?.gate, role).toBe('open');
      await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
      await asMigrator(
        (m) => m`update payment_milestones set state = 'paid', paid_amount = amount
                  where sales_order_id = ${orderId}`,
      );
      expect((await gate(who, orderId))?.gate, role).toBe('clear');
      expect((await gate(who, theirs))?.gate, role).toBeNull();
      // Its payments stay closed to them: only the answer is theirs.
      const seen = await one<{ n: number }>(
        who,
        sql`select count(*)::int as n from payment_milestones where sales_order_id = ${orderId}`,
      );
      expect(seen?.n, role).toBe(0);
      const elsewhere = await createTestPrincipal(role, [1]);
      expect((await gate(elsewhere, orderId))?.gate, role).toBeNull();
    }
    // A person who reads neither leads nor customers, and an agent that reads both.
    const refused = /inventory.dispatch.write or finance.read/;
    expect(await failure(gate(await createTestPrincipal('hr_admin', [E]), theirs))).toMatch(
      refused,
    );
    expect(await failure(gate(principalFor('agent:chief', [E]), theirs))).toMatch(refused);
  });

  it('app.order_milestone_facts() names a lead order’s segment by its pipeline, and answers only its callers', async () => {
    const orderId = await confirmedOrder(lc, 'confirmed', 'dealer');
    const facts = (by: Principal, order: string) =>
      one<{ facts: Record<string, unknown> | null }>(
        by,
        sql`select app.order_milestone_facts(${order}::uuid) as facts`,
      );
    expect((await facts(workers(), orderId))?.facts).toMatchObject({
      segment: 'dealer_wholesale',
      grandTotal: QUOTE_TOTAL,
      planned: false,
      template: null,
    });
    expect(await failure(facts(lc, orderId))).toMatch(/is required/);
    // A rooftop lead's order, made from its quote.
    const pipeline = PIPELINE_SEED.findIndex((p) => p.segment === 'residential_rooftop');
    const account = newId();
    const lead = newId();
    const quote = newId();
    const order = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'household', 'Finance policy customer', ${lc.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${account}, ${E}, ${lc.id}, ${lc.teamId ?? null}, ${lc.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
          values (${lead}, ${E}, ${account}, ${PIPELINE_SEED[pipeline]?.id ?? ''}, ${stageId(pipeline + 1, 1)},
                  ${lc.id}, ${lc.teamId ?? null}, ${lc.id})`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal,
                   cgst, sgst, igst, tax_total, round_off, grand_total, state, created_by)
          values (${quote}, ${E}, ${`FNRLS/Q/${quote}`}, '2098-99', ${lead}, ${account}, ${tierId('dealer')},
                  ${LIST}, 'none', '08', 'intra', now() + interval '1 day', 0, 0, 0, 0, 0, 0, 0,
                  'draft', ${lc.id})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                   tier_id, price_list_id, place_of_supply_state, supply_kind, state, confirmed_at,
                   confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${order}, ${E}, ${`FNRLS/${order}`}, '2098-99', ${quote}, ${lead}, ${account},
                  ${tierId('dealer')}, ${LIST}, '08', 'intra', 'confirmed', now(), ${lc.id},
                  0, 0, 0, 0, 0, 0, 0, ${lc.id})`;
      }),
    );
    expect((await facts(workers(), order))?.facts).toMatchObject({
      segment: 'residential_rooftop',
    });
  });

  it('the follow-up definers answer the platform alone, and only for what they name', async () => {
    const orderId = await confirmedOrder();
    for (const [query, pattern] of [
      [
        sql`select app.record_order_milestone_failure(${orderId}::uuid, 'forbidden') as x`,
        /finance.milestones.process is required/,
      ],
      [
        sql`select app.cancel_order_finance(${orderId}::uuid) as x`,
        /finance.milestones.process is required/,
      ],
      [
        sql`select app.orders_to_follow(${E}::smallint, null, 1) as x`,
        /finance.milestones.process is required/,
      ],
      [
        sql`select * from app.notice_finance_people(${E}::smallint, ${orderId}::uuid)`,
        /notifications.send is required/,
      ],
    ] as const) {
      expect(await failure(one(accounts, query))).toMatch(pattern);
    }
    // A failure is recorded on a confirmed order with no milestones, and only on it.
    const recordFailure = (order: string) =>
      one<{ x: boolean }>(
        workers(),
        sql`select app.record_order_milestone_failure(${order}::uuid, 'milestone_amounts_exceed_total') as x`,
      );
    expect((await recordFailure(orderId))?.x).toBe(true);
    const draft = await confirmedOrder(lc, 'draft');
    expect((await recordFailure(draft))?.x).toBe(false);
    expect(
      await failure(
        one(
          workers(),
          sql`select app.record_order_milestone_failure(${orderId}::uuid, 'other') as x`,
        ),
      ),
    ).toMatch(/an unknown reason/);
    // Recording the milestones clears it, and a request changes neither column.
    await record(accounts, orderId, rows(orderId, ['590.00', '590.00']));
    const [after] = await asMigrator(
      (m) =>
        m<
          { f: string | null }[]
        >`select payment_plan_failure as f from sales_orders where id = ${orderId}`,
    );
    expect(after?.f).toBeNull();
    expect(
      await failure(
        asPrincipal(exec, async ({ tx }) =>
          tx.execute(sql`update sales_orders set payment_plan_failure = 'forbidden', payment_plan_failed_at = now()
                         where id = ${orderId}`),
        ),
      ),
    ).toMatch(/permission denied/);
    // An order not cancelled settles nothing.
    expect(
      (
        await one<{ x: unknown }>(
          workers(),
          sql`select app.cancel_order_finance(${orderId}::uuid) as x`,
        )
      )?.x,
    ).toBeNull();
  });

  it('takes a proforma’s PDF as issued while it is live, and the marked one alone once it is cancelled', async () => {
    const orderId = await confirmedOrder();
    const id = newId();
    await asPrincipal(accounts, async ({ tx }) => {
      await tx.execute(insertProforma(id, orderId, accounts));
      await tx.execute(copyLine(id, orderId));
    });
    const file = async () => {
      const fileId = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
                 values (${fileId}, ${E}, 'proforma_pdf', 'local', ${`${String(E)}/proforma_pdf/${fileId}`},
                         'p.pdf', 'application/pdf', 1, ${'e'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
      return fileId;
    };
    const attach = async (fileId: string, version: number) =>
      (
        await one<{ x: string }>(
          workers(),
          sql`select app.attach_proforma_pdf(${E}::smallint, ${id}::uuid, ${fileId}::uuid,
                                             ${version}) as x`,
        )
      )?.x;
    const named = async () =>
      (
        await asMigrator(
          (m) => m<{ x: string | null }[]>`select pdf_file_id as x from proformas where id = ${id}`,
        )
      )[0]?.x;
    // A live proforma takes no marked one, and no version the worker does not print.
    expect(await attach(await file(), 2)).toBe('refused');
    expect(await attach(await file(), 3)).toBe('refused');
    expect(await named()).toBeNull();
    const live = await file();
    expect(await attach(live, 1)).toBe('attached');
    expect(await attach(live, 1)).toBe('attached');
    expect(await attach(await file(), 1)).toBe('refused');
    await asPrincipal(accounts, async ({ tx }) =>
      tx.execute(sql`update proformas set state = 'cancelled', cancel_reason = 'wrong address',
                       cancelled_at = now(), cancelled_by = ${accounts.id}, updated_by = ${accounts.id}
                      where id = ${id}`),
    );
    // One as issued, though its print ended after the cancel, is not the marked one: neither in place
    // of the first, nor in place of the marked one, nor the first file itself delivered again.
    expect(await attach(await file(), 1)).toBe('superseded');
    expect(await named()).toBe(live);
    const marked = await file();
    expect(await attach(marked, 2)).toBe('attached');
    expect(await attach(marked, 2)).toBe('attached');
    expect(await attach(await file(), 1)).toBe('superseded');
    expect(await attach(live, 1)).toBe('superseded');
    expect(await named()).toBe(marked);
    // Another company's request, and a proforma that is not there, answer nothing of it.
    expect(
      await failure(
        one(
          { ...workers(), entityIds: [1] },
          sql`select app.attach_proforma_pdf(${E}::smallint, ${id}::uuid, ${live}::uuid, 1) as x`,
        ),
      ),
    ).toMatch(/outside the request/);
    expect(
      (
        await one<{ x: string }>(
          workers(),
          sql`select app.attach_proforma_pdf(${E}::smallint, ${newId()}::uuid, ${live}::uuid, 1) as x`,
        )
      )?.x,
    ).toBe('refused');
  });

  it('app.order_loan_gate() answers the platform planning milestones', async () => {
    const orderId = await confirmedOrder();
    const gate = await one<{ gate: Record<string, unknown> | null }>(
      workers(),
      sql`select app.order_loan_gate(${orderId}::uuid) as gate`,
    );
    expect(gate?.gate).toMatchObject({ loanState: null, dispatch: 'none', waived: false });
  });

  it('finance.milestones.process is platform-only and held by no person’s role', async () => {
    const [row] = await asMigrator(
      (m) => m<{ listed: boolean; held: number }[]>`
        select 'finance.milestones.process' = any (app.platform_only_permissions()) as listed,
               (select count(*)::int from role_permissions rp join roles r on r.id = rp.role_id
                 where rp.permission_key = 'finance.milestones.process'
                   and r.key not like 'system:%') as held`,
    );
    expect(row).toEqual({ listed: true, held: 0 });
  });
});
