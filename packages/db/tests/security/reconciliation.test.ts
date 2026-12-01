// TC3 Reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1): reconciliation_links and
// payments on real row security. No request role writes either table, and both are append-only
// even to their owner; the platform (finance.recon.match) and a person with finance.recon.write
// link and undo only through the definers, which hold a payment to the order's open milestones and
// never past what they owe; people read links and payments with finance.read over the order; the
// review queue shows a purchase voucher only with procurement.rate.read. The role × company matrix
// covers every role's reads of a company's rows (role-entity-matrix.test.ts).
import {
  hasGrant,
  newId,
  type Principal,
  ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
  tierId,
  withoutContext,
} from '../../src/testing/index';

/** The company the vouchers are reconciled in, and another; TC2's suites use companies 1 to 3. */
const E = 4;
const RUN = testTag(8);
const COMPANY = `TC3 ${RUN} one`;
const connector = newId();
const owner = newId();
const account = newId();
const order1 = newId();
const order2 = newId();
const milestoneA = newId();
const milestoneB = newId();
const milestone2 = newId();
const receipt = newId();
const sale = newId();
const purchase = newId();
const receipt2 = newId();
const guid = (n: number): string => `0a0b0c0d-1e2f-4a5b-8c9d-${RUN}0003-${n.toString(16)}`;

let accountsE: Principal;
let accounts2: Principal;
let salesLead: Principal;
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** The database's own error code, whether thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const code = (cause as { code?: unknown }).code;
    return typeof code === 'string' ? code : 'unknown';
  }
  throw new Error('expected the statement to fail');
}

/** The constraint a refused statement names, whether thrown bare or wrapped by Drizzle. */
async function refusedBy(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const name = (cause as { constraint_name?: unknown }).constraint_name;
    return typeof name === 'string' ? name : undefined;
  }
  throw new Error('expected the statement to fail');
}

function run<T = Record<string, unknown>>(
  principal: Principal,
  entityIds: number[],
  query: SQL,
  reader = false,
): Promise<T[]> {
  return withRequestContext(
    principal,
    { entityIds },
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    reader ? { reader: true, readOnly: true } : {},
  );
}

const link = (over: Record<string, unknown>) =>
  sql`select app.recon_link(${JSON.stringify({
    id: newId(),
    voucherId: receipt,
    orderId: order1,
    refType: 'sales_order',
    refId: order1,
    method: 'buyer_order_no',
    applied: '700.00',
    payments: [
      { id: newId(), milestoneId: milestoneA, amount: '600.00' },
      { id: newId(), milestoneId: milestoneB, amount: '100.00' },
    ],
    milestones: [
      { id: milestoneA, state: 'paid' },
      { id: milestoneB, state: 'part_paid' },
    ],
    ...over,
  })}::jsonb)`;

beforeAll(async () => {
  accountsE = await createTestPrincipal('accounts', [E]);
  accounts2 = await createTestPrincipal('accounts', [2]);
  salesLead = await createTestPrincipal('sales_team_lead', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into principals (id, kind, display_name) values (${owner}, 'user', 'recon test owner')`;
      await tx`insert into principals (id, kind, display_name) values (${connector}, 'system', 'recon test connector')`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, 'recon test connector', ${tx.json({ v: 1 })}, 'rc01', ${owner})`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'dealer', 'Recon test dealer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by) values
        (${newId()}, ${account}, ${E}, ${owner}, ${owner}), (${newId()}, ${account}, 2, ${owner}, ${owner})`;
      for (const [id, entity] of [
        [order1, E],
        [order2, 2],
      ] as const) {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, place_of_supply_state,
                   supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                   confirmed_at, confirmed_by, created_by)
          values (${id}, ${entity}, ${`TC3/SO/${RUN}/${entity.toString()}`}, '2026-27', ${account},
                  ${tierId('dealer')}, '08', 'intra', 'confirmed', 1000.00, 0, 0, 0, 0, 0, 1000.00, now(),
                  ${owner}, ${owner})`;
      }
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, due_rule,
                 state, due_on, created_by) values
        (${milestoneA}, ${E}, ${order1}, 1, 'advance', 'Advance', 600.00, 'on_confirmation', 'due', '2026-11-01', ${owner}),
        (${milestoneB}, ${E}, ${order1}, 2, 'balance', 'Balance', 400.00, 'before_dispatch', 'pending', null, ${owner}),
        (${milestone2}, 2, ${order2}, 1, 'advance', 'Advance', 1000.00, 'on_confirmation', 'due', '2026-11-01', ${owner})`;
      const voucher = (
        id: string,
        entity: number,
        n: number,
        type: string,
        amount: string,
        state: string,
      ) => tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
                state_changed_at, received_at, updated_at)
        values (${id}, ${entity}, ${COMPANY}, ${connector}, ${guid(n)}, ${n}, ${type}, ${type},
                ${`TC3/${n.toString()}`}, '2026-11-20', ${amount}, false, false, '{}'::jsonb, ${state},
                now(), now(), now())`;
      await voucher(receipt, E, 1, 'receipt', '700.00', 'received');
      await voucher(sale, E, 2, 'sales', '1000.00', 'unlinked');
      await voucher(receipt2, 2, 3, 'receipt', '100.00', 'received');
      await tx`insert into tally_purchase_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id,
                 type, type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json,
                 state, state_changed_at, received_at, updated_at)
        values (${purchase}, ${E}, ${COMPANY}, ${connector}, ${guid(4)}, 4, 'purchase', 'Purchase', 'TC3/P',
                '2026-11-20', 90.00, false, false, '{}'::jsonb, 'unlinked', now(), now(), now())`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from payments where sales_order_id in (${order1}, ${order2})`;
      await tx`delete from reconciliation_links where sales_order_id in (${order1}, ${order2})`;
      await tx`delete from tally_vouchers where connector_id = ${connector}`;
      await tx`delete from tally_purchase_vouchers where connector_id = ${connector}`;
      await tx`delete from payment_milestones where sales_order_id in (${order1}, ${order2})`;
      await tx`delete from sales_orders where id in (${order1}, ${order2})`;
      await tx`delete from account_entities where account_id = ${account}`;
      await tx`delete from accounts where id = ${account}`;
      await tx`delete from tally_connectors where id = ${connector}`;
      await tx`delete from principals where id in (${connector}, ${owner})`;
    }),
  );
  await closeDb();
});

describe('links and payments: written only by the definers, never changed', () => {
  it.each(['reconciliation_links', 'payments', 'unlinked_vouchers'])(
    '%s returns no row without a request context',
    async (table) => {
      const [row] = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect(row?.n).toBe(0);
    },
  );

  it('no request role inserts, updates or deletes either table', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_table_privilege('app_user', 'reconciliation_links', 'INSERT, UPDATE, DELETE') as ul,
             has_table_privilege('app_user', 'payments', 'INSERT, UPDATE, DELETE') as up,
             has_table_privilege('app_reader', 'reconciliation_links', 'INSERT, UPDATE, DELETE') as rl,
             has_table_privilege('app_reader', 'payments', 'INSERT, UPDATE, DELETE') as rp,
             has_table_privilege('app_user', 'unlinked_vouchers', 'INSERT, UPDATE, DELETE') as uv,
             has_table_privilege('readonly_reporter', 'unlinked_vouchers', 'SELECT') as rv
    `);
    expect(row).toEqual({ ul: false, up: false, rl: false, rp: false, uv: false, rv: false });
  });

  it('a person cannot reach the platform work list or link as the platform', async () => {
    expect(
      await failure(run(accountsE, [E], sql`select app.recon_waiting(${E}::smallint, 10)`)),
    ).toBe('42501');
    expect(await failure(run(accountsE, [E], link({})))).toBe('40001');
  });

  it('a person without finance.recon.write reaches no voucher, and none of another company', async () => {
    expect(
      await failure(run(salesLead, [E], sql`select app.recon_voucher(${receipt}::uuid)`)),
    ).toBe('42501');
    const [other] = await run<{ v: unknown }>(
      accounts2,
      [2],
      sql`select app.recon_voucher(${receipt}::uuid) as v`,
    );
    expect(other?.v).toBeNull();
    expect(
      await failure(
        run(accounts2, [2], sql`select app.recon_candidates(${E}::smallint, 'TC3', null)`),
      ),
    ).toBe('42501');
  });

  it.each([
    'app.recon_caller(smallint)',
    'app.recon_live_link(uuid)',
    'app.recon_voucher_facts(uuid)',
    'app.recon_order_balance(uuid)',
    'app.dealer_tally_ledger(smallint,uuid)',
  ])('%s is executable by no request role, only by the definers that call it', async (fn) => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('app_user', ${fn}, 'execute') as u,
             has_function_privilege('app_reader', ${fn}, 'execute') as r,
             has_function_privilege('readonly_reporter', ${fn}, 'execute') as rep`);
    expect(row).toEqual({ u: false, r: false, rep: false });
  });

  it('a helper refuses the request role even with a voucher of another company named', async () => {
    expect(
      await failure(run(accounts2, [2], sql`select app.recon_voucher_facts(${receipt}::uuid)`)),
    ).toBe('42501');
    expect(
      await failure(run(accounts2, [2], sql`select app.recon_order_balance(${order1}::uuid)`)),
    ).toBe('42501');
  });

  it('names what refused a payment past a milestone or other than the voucher', async () => {
    expect(
      await refusedBy(
        run(
          workers(),
          [E],
          link({
            applied: '700.00',
            payments: [{ id: newId(), milestoneId: milestoneA, amount: '700.00' }],
            milestones: [{ id: milestoneA, state: 'paid' }],
          }),
        ),
      ),
    ).toMatch(/^payment_milestones_(amounts|paid)_check$/);
    expect(
      await refusedBy(
        run(
          workers(),
          [E],
          link({
            applied: '600.00',
            payments: [{ id: newId(), milestoneId: milestoneA, amount: '600.00' }],
            milestones: [{ id: milestoneA, state: 'paid' }],
          }),
        ),
      ),
    ).toBe('reconciliation_amount_mismatch');
  });

  it('the platform never pays a milestone past what it owes, nor a voucher other than its amount', async () => {
    expect(
      await failure(
        run(
          workers(),
          [E],
          link({
            applied: '700.00',
            payments: [{ id: newId(), milestoneId: milestoneA, amount: '700.00' }],
            milestones: [{ id: milestoneA, state: 'paid' }],
          }),
        ),
      ),
    ).toBe('23514');
    expect(
      await failure(
        run(
          workers(),
          [E],
          link({
            applied: '600.00',
            payments: [{ id: newId(), milestoneId: milestoneA, amount: '600.00' }],
            milestones: [{ id: milestoneA, state: 'paid' }],
          }),
        ),
      ),
    ).toBe('23514');
    // A milestone of another company's order is not the order's.
    expect(
      await failure(
        run(
          workers(),
          [E],
          link({
            applied: '700.00',
            payments: [{ id: newId(), milestoneId: milestone2, amount: '700.00' }],
            milestones: [{ id: milestone2, state: 'part_paid' }],
          }),
        ),
      ),
    ).toBe('23514');
  });

  it('the platform links a receipt once; the rows are append-only even to their owner', async () => {
    await run(workers(), [E], link({}));
    const [milestones] = await asMigrator(
      (m) => m<{ a: string; b: string; sa: string; sb: string }[]>`
        select (select paid_amount::text from payment_milestones where id = ${milestoneA}) as a,
               (select paid_amount::text from payment_milestones where id = ${milestoneB}) as b,
               (select state from payment_milestones where id = ${milestoneA}) as sa,
               (select state from payment_milestones where id = ${milestoneB}) as sb`,
    );
    expect(milestones).toEqual({ a: '600.00', b: '100.00', sa: 'paid', sb: 'part_paid' });
    // Linked already: a second link of the voucher is refused.
    expect(await failure(run(workers(), [E], link({})))).toBe('40001');
    expect(
      await failure(
        asMigrator((m) => m`update payments set amount = 1 where tally_voucher_id = ${receipt}`),
      ),
    ).toBe('42501');
    expect(
      await failure(
        asMigrator((m) => m`delete from reconciliation_links where tally_voucher_id = ${receipt}`),
      ),
    ).toBe('42501');
  });

  it('a closed order needs nothing owed; an invoiced one a linked sale', async () => {
    expect(
      await failure(
        run(
          workers(),
          [E],
          sql`select app.recon_order_state(${order1}::uuid, 'confirmed', 'invoiced')`,
        ),
      ),
    ).toBe('23514');
  });

  it.each(ROLE_KEYS)('%s reads the links and payments exactly with finance.read', async (role) => {
    const principal = principalFor(role, [E]);
    const reads = hasGrant(principal.permissions, 'finance.read', 'entity');
    for (const reader of [false, true]) {
      const [row] = await run<{ l: number; p: number }>(
        principal,
        [E],
        sql`select (select count(*)::int from reconciliation_links where tally_voucher_id = ${receipt}) as l,
                   (select count(*)::int from payments where tally_voucher_id = ${receipt}) as p`,
        reader,
      );
      expect({ role, ...row }).toEqual({ role, l: reads ? 1 : 0, p: reads ? 2 : 0 });
    }
  });

  it('another company reads none of them', async () => {
    const [row] = await run<{ l: number; p: number }>(
      principalFor('executive', [2]),
      [2],
      sql`select (select count(*)::int from reconciliation_links where tally_voucher_id = ${receipt}) as l,
                 (select count(*)::int from payments where tally_voucher_id = ${receipt}) as p`,
    );
    expect(row).toEqual({ l: 0, p: 0 });
  });

  it('the platform undoes the link of a changed voucher: payments reversed, milestones back', async () => {
    const [facts] = await run<{ v: { link: { id: string; payments: { id: string }[] } } }>(
      workers(),
      [E],
      sql`select app.recon_voucher(${receipt}::uuid) as v`,
    );
    const live = facts?.v.link;
    expect(live?.payments).toHaveLength(2);
    // TC2's `alter` put the voucher back to received.
    await asMigrator((m) => m`update tally_vouchers set state = 'received' where id = ${receipt}`);
    const undo = (state: string) =>
      sql`select app.recon_undo(${JSON.stringify({
        linkId: live?.id,
        undoId: newId(),
        reason: 'altered',
        payments: (live?.payments ?? []).map((p) => ({ id: newId(), reverses: p.id })),
        milestones: [
          { id: milestoneA, state },
          { id: milestoneB, state: 'pending' },
        ],
      })}::jsonb)`;
    // A milestone that had fallen due is due again, not waiting.
    expect(await failure(run(workers(), [E], undo('pending')))).toBe('23514');
    expect(await failure(run(accountsE, [E], undo('due')))).toBe('40001');
    await run(workers(), [E], undo('due'));
    const [after] = await asMigrator(
      (m) => m<{ sum: string; a: string; b: string; rows: number }[]>`
        select (select sum(amount)::text from payments where tally_voucher_id = ${receipt}) as sum,
               (select state from payment_milestones where id = ${milestoneA}) as a,
               (select state from payment_milestones where id = ${milestoneB}) as b,
               (select count(*)::int from reconciliation_links where tally_voucher_id = ${receipt}) as rows`,
    );
    expect(after).toEqual({ sum: '0.00', a: 'due', b: 'pending', rows: 2 });
    expect(await failure(run(workers(), [E], undo('due')))).toBe('40001');
  });
});

describe('the review queue', () => {
  it.each(ROLE_KEYS)('%s sees a purchase voucher only with procurement.rate.read', async (role) => {
    const principal = principalFor(role, [E]);
    const finance = hasGrant(principal.permissions, 'finance.read', 'entity');
    const rates = hasGrant(principal.permissions, 'procurement.rate.read', 'entity');
    const [row] = await run<{ sale: number; purchase: number }>(
      principal,
      [E],
      sql`select count(*) filter (where id = ${sale})::int as sale,
                   count(*) filter (where id = ${purchase})::int as purchase
              from unlinked_vouchers where id in (${sale}, ${purchase})`,
      true,
    );
    expect({ role, ...row }).toEqual({
      role,
      sale: finance ? 1 : 0,
      purchase: finance && rates ? 1 : 0,
    });
  });

  it('another company sees none of them', async () => {
    const [row] = await run<{ n: number }>(
      principalFor('executive', [2]),
      [2],
      sql`select count(*)::int as n from unlinked_vouchers where id in (${sale}, ${purchase})`,
    );
    expect(row?.n).toBe(0);
  });

  it('the platform sees the work of its company only, and never a supplier rate', async () => {
    const [row] = await run<{ v: { vouchers: { id: string }[]; purchases: string[] } }>(
      workers([E]),
      [E],
      sql`select app.recon_waiting(${E}::smallint, 200) as v`,
    );
    const ids = row?.v.vouchers.map((v) => v.id) ?? [];
    expect(ids).toContain(receipt);
    expect(ids).not.toContain(receipt2);
    expect(JSON.stringify(row?.v.purchases)).not.toContain('90.00');
    expect(
      await failure(run(workers([E]), [E], sql`select app.recon_waiting(2::smallint, 10)`)),
    ).toBe('42501');
  });
});
