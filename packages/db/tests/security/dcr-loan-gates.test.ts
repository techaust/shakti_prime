// J8 DCR/ALMM and loan gates on dispatch (docs/03-roadmap-appendix/phase4.md §8.1, PRD PRJ-02 and
// CRM-08): no request role writes a serial's DCR certificate number but through its two definers,
// each checking its grant and company; app.dispatch_gate(), called directly, holds a delivery for
// the order's loan and a DCR project's dispatch for its panels' serials; the reads answer only
// the dispatch's and the project's readers; and the subsidy guard refuses a direct move past
// `material` with a serial missing its number. The departure by the command, the receipt and the
// correction are in packages/domain/tests/commands/dcr-loan-gates.test.ts.
import { newId, serializeGrants, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  dcrDispatch,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeDcrDispatches,
  removeEntityMatrixFixture,
  testTag,
  type DcrModuleSpec,
} from '../../src/testing/index';

const E = 1;
const OTHER = 2;
const tag = testTag(6);
const MX = `${ENTITY_MATRIX_FIXTURE_PREFIX}%`;

let exec: Principal;
let manager: Principal;
let managerOther: Principal;
let pm: Principal;
let lc: Principal;
let lenderId: string;
const orders: string[] = [];
const quotes: string[] = [];
const projects: string[] = [];

/** A valid DCR module with its serials, each with a certificate number unless given none. */
const valid = (serials: readonly (string | null)[] = ['DCR/J8/0001']): DcrModuleSpec => ({
  isDcr: true,
  almmRef: 'ALMM-J8-SUITE',
  tracked: true,
  serials: serials.map((certificateNo, i) => ({
    serialNo: `J8${tag}-${String(orders.length)}-${String(i + 1)}`.toUpperCase(),
    certificateNo,
  })),
});

let seq = 0;

/**
 * A copy of the matrix's dealer order of the company, confirmed, with no loan, no project and no
 * quote, or a copy of the matrix quote under the scheme given.
 */
async function order(entityId = E, quoteScheme?: string): Promise<string> {
  seq += 1;
  const id = newId();
  const quote = quoteScheme === undefined ? null : newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (quote !== null) {
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                   sgst, igst, tax_total, round_off, grand_total, created_by)
          select ${quote}, q.entity_id, ${`J8${tag}/Q/${String(seq)}`}, q.fy, q.opportunity_id, q.account_id,
                 q.site_id, q.tier_id, q.price_list_id, ${quoteScheme ?? 'none'}, q.place_of_supply_state, q.supply_kind,
                 q.valid_until, 0, 0, 0, 0, 0, 0, 0, q.created_by
            from quotes q where q.entity_id = ${entityId} and q.id::text like ${MX} limit 1`;
        quotes.push(quote);
      }
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        select ${id}, so.entity_id, ${`J8${tag}/SO/${String(seq)}`}, '2098-99', ${quote},
               (select q.opportunity_id from quotes q where q.id = ${quote}), so.account_id,
               so.account_type, so.site_id, so.tier_id, so.place_of_supply_state, so.supply_kind, 'confirmed',
               0, 0, 0, 0, 0, 0, 0, now(), ${exec.id}, ${exec.id}
          from sales_orders so
         where so.entity_id = ${entityId} and so.quote_id is null and so.id::text like ${MX}
         limit 1`;
      // Its payment taken on confirmation, so FN1's gate is clear.
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                 paid_amount, due_rule, state, created_by)
        values (${newId()}, ${entityId}, ${id}, 1, 'advance', 'Advance', 1.00, 1.00, 'on_confirmation',
                'paid', ${exec.id})`;
    }),
  );
  orders.push(id);
  return id;
}

/** A live project of the order under the scheme, owned by the Project Manager. */
async function project(orderId: string, scheme: 'none' | 'pm_surya_ghar' | 'pm_kusum') {
  const id = newId();
  seq += 1;
  await asMigrator(
    (
      m,
    ) => m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
               flow, owner_id, created_by)
      select ${id}, so.entity_id, ${`J8${tag}/PRJ/${String(seq)}`}, '2098-99', so.id, so.account_id,
             'residential_rooftop', ${scheme}, ${scheme === 'pm_surya_ghar' ? 'surya_ghar' : 'standard'},
             ${pm.id}, ${pm.id}
        from sales_orders so where so.id = ${orderId}`,
  );
  projects.push(id);
  return id;
}

/** A loan of the order in the state given, its dispatch gate `disbursed`. */
async function loan(
  orderId: string,
  state: 'applied' | 'sanctioned' | 'disbursed' | 'rejected',
  waived = false,
): Promise<void> {
  const sanctioned = state === 'sanctioned' || state === 'disbursed';
  await asMigrator(
    (
      m,
    ) => m`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_id, amount, state,
               sanctioned_amount, sanctioned_at, disbursed_at, rejected_reason, gates_json,
               gates_waived_at, gates_waived_by, gates_waived_reason, created_by)
      select ${newId()}, so.entity_id, so.account_id, so.id, ${lenderId}, 100000.00, ${state},
             ${sanctioned ? '100000.00' : null}, ${sanctioned ? new Date() : null},
             ${state === 'disbursed' ? new Date() : null},
             ${state === 'rejected' ? 'J8 suite turned down' : null}, '{"dispatch":"disbursed"}'::jsonb,
             ${waived ? new Date() : null}, ${waived ? exec.id : null},
             ${waived ? 'J8 suite pays in cash' : null}, ${exec.id}
        from sales_orders so where so.id = ${orderId}`,
  );
}

/**
 * Calls app.dispatch_gate() directly with the caller's request settings (it is revoked from every
 * request role: app.dispatch_depart() alone runs it) and answers `passed`, or the refusal's
 * constraint with its detail.
 */
async function gate(
  principal: Principal,
  dispatchId: string,
): Promise<{ refusal: string; detail?: unknown }> {
  try {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${principal.id}, true),
                        set_config('app.entity_ids', ${`{${principal.entityIds.join(',')}}`}, true),
                        set_config('app.role', ${principal.roleKey}, true),
                        set_config('app.permissions', ${serializeGrants(principal.permissions)}, true),
                        set_config('app.team_id', '', true)`;
        await tx`select app.dispatch_gate(d) from dispatches d where d.id = ${dispatchId}`;
      }),
    );
    return { refusal: 'passed' };
  } catch (e) {
    const failure = e as { constraint_name?: string; code?: string; detail?: string };
    return {
      refusal: failure.constraint_name ?? failure.code ?? String(e),
      ...(failure.detail === undefined || failure.detail === '{}'
        ? {}
        : { detail: JSON.parse(failure.detail) as unknown }),
    };
  }
}

/** The database's own error, whether thrown bare or wrapped by Drizzle. */
async function failure(
  promise: Promise<unknown>,
): Promise<{ code?: string; constraint?: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = (e instanceof Error && e.cause instanceof Error ? e.cause : e) as {
      code?: unknown;
      constraint_name?: unknown;
      message?: unknown;
    };
    return {
      ...(typeof cause.code === 'string' ? { code: cause.code } : {}),
      ...(typeof cause.constraint_name === 'string' ? { constraint: cause.constraint_name } : {}),
      message: typeof cause.message === 'string' ? cause.message : String(e),
    };
  }
  throw new Error('expected the statement to fail');
}

function as<T = Record<string, unknown>>(
  principal: Principal,
  query: SQL,
  reader = false,
): Promise<T[]> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    { reader },
  );
}

beforeAll(async () => {
  await entityMatrixFixture();
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [OTHER]);
  pm = await createTestPrincipal('project_manager', [E]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  lenderId = newId();
  await asMigrator(
    (m) => m`insert into lenders (id, entity_id, name, created_by)
      values (${lenderId}, ${E}, ${`J8 suite bank ${tag}`}, ${exec.id})`,
  );
});

afterAll(async () => {
  await removeDcrDispatches(orders);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from customer_loans where sales_order_id = any (${orders}::uuid[])`;
      await tx`delete from payment_milestones where sales_order_id = any (${orders}::uuid[])`;
      await tx`delete from lenders where id = ${lenderId}`;
      await tx`delete from projects where id = any (${projects}::uuid[])`;
      await tx`delete from sales_orders where id = any (${orders}::uuid[])`;
      await tx`delete from quotes where id = any (${quotes}::uuid[])`;
    }),
  );
  await removeEntityMatrixFixture();
  await closeDb();
});

describe('the certificate number on a serial', () => {
  let fixture: Awaited<ReturnType<typeof dcrDispatch>>;
  let plain: Awaited<ReturnType<typeof dcrDispatch>>;
  let other: Awaited<ReturnType<typeof dcrDispatch>>;
  const serialOf = (f: typeof fixture): string => [...f.serialIds.values()][0] ?? '';

  beforeAll(async () => {
    fixture = await dcrDispatch({
      entityId: E,
      salesOrderId: await order(),
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [valid([null, null])],
    });
    plain = await dcrDispatch({
      entityId: E,
      salesOrderId: await order(),
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [{ ...valid([null]), isDcr: false }],
    });
    other = await dcrDispatch({
      entityId: OTHER,
      salesOrderId: await order(OTHER),
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [valid([null])],
    });
  });

  const set = (
    who: Principal,
    entity: number,
    serials: string[],
    number: string,
    reason = 'J8 suite',
  ) =>
    as<{ changes: { serialId: string; before: string | null }[] }>(
      who,
      sql`select app.serial_dcr_set(${entity}::smallint, ${`{${serials.join(',')}}`}::uuid[],
                 ${number}, ${reason}) as changes`,
    );

  it('is written by no request role on either pool, the Executive included', async () => {
    for (const who of [exec, manager]) {
      expect(
        (
          await failure(
            as(
              who,
              sql`update serials set dcr_certificate_no = 'DCR/FORGED' where id = ${serialOf(fixture)}`,
            ),
          )
        ).code,
      ).toBe('42501');
      // The reader pool is read-only.
      expect(
        (
          await failure(
            as(
              who,
              sql`update serials set dcr_certificate_no = 'DCR/FORGED' where id = ${serialOf(fixture)}`,
              true,
            ),
          )
        ).code,
      ).toBe('25006');
    }
    for (const role of ['app_user', 'app_reader']) {
      const [row] = await asMigrator(
        (m) => m<{ can: boolean }[]>`
          select has_column_privilege(${role}, 'serials', 'dcr_certificate_no', 'UPDATE') as can`,
      );
      expect(row?.can).toBe(false);
    }
  });

  it('app.serial_dcr_set() needs inventory.stock.adjust, the company and a DCR item, and a number', async () => {
    const serials = [...fixture.serialIds.values()];
    expect(await failure(set(lc, E, serials, 'DCR/J8/0002'))).toMatchObject({
      code: '42501',
      message: 'inventory.stock.adjust is required',
    });
    expect(await failure(set(managerOther, E, serials, 'DCR/J8/0002'))).toMatchObject({
      code: '42501',
    });
    // Asked for the other company's serial in this company: it is not there.
    expect(await failure(set(manager, E, [serialOf(other)], 'DCR/J8/0002'))).toMatchObject({
      constraint: 'dcr_serial_missing',
    });
    expect(await failure(set(manager, E, [serialOf(plain)], 'DCR/J8/0002'))).toMatchObject({
      constraint: 'dcr_certificate_not_dcr_item',
    });
    for (const blank of ['', '   ', ' DCR/J8/0002', 'DCR/J8\n0002']) {
      expect(await failure(set(manager, E, serials, blank))).toMatchObject({
        constraint: 'dcr_certificate_invalid',
      });
    }
    expect(await failure(set(manager, E, serials, 'DCR/J8/0002', ''))).toMatchObject({
      constraint: 'dcr_certificate_reason',
    });
    // An agent never writes it, even with the grant's name in its settings.
    const agent = principalFor('agent:orchestrator', [E]);
    expect((await failure(set(agent, E, serials, 'DCR/J8/0002'))).code).toBe('42501');

    const [first] = await set(manager, E, serials, 'DCR/J8/0002');
    expect(first?.changes.map((c) => c.before)).toEqual([null, null]);
    const [again] = await set(manager, E, serials, 'DCR/J8/0002');
    expect(again?.changes).toEqual([]);
  });

  it('is never cleared and stays on DCR items, for the table owner too', async () => {
    expect(
      await failure(
        asMigrator(
          (m) => m`update serials set dcr_certificate_no = null where id = ${serialOf(fixture)}`,
        ),
      ),
    ).toMatchObject({ constraint: 'dcr_certificate_kept' });
    expect(
      await failure(
        asMigrator(
          (m) =>
            m`update serials set dcr_certificate_no = 'DCR/J8/9' where id = ${serialOf(plain)}`,
        ),
      ),
    ).toMatchObject({ constraint: 'dcr_certificate_not_dcr_item' });
    expect(
      await failure(
        asMigrator(
          (m) =>
            m`update serials set dcr_certificate_no = ${'x'.repeat(81)} where id = ${serialOf(fixture)}`,
        ),
      ),
    ).toMatchObject({ constraint: 'serials_dcr_certificate_no_check' });
  });

  it('app.serial_dcr_receipt() takes only a receipt the caller posted', async () => {
    const receipt = (who: Principal) =>
      as(
        who,
        sql`select app.serial_dcr_receipt(${newId()}::uuid, ${JSON.stringify({})}::jsonb) as ids`,
      );
    expect(await failure(receipt(lc))).toMatchObject({
      code: '42501',
      message: 'procurement.grn.write is required',
    });
    expect(await failure(receipt(manager))).toMatchObject({
      code: '42501',
      message: 'the receipt is not one the caller posted',
    });
  });
});

describe('the loan gate, by a direct call of app.dispatch_gate()', () => {
  async function loanDispatch(
    state: 'applied' | 'sanctioned' | 'disbursed' | 'rejected' | null,
    waived = false,
  ): Promise<string> {
    const orderId = await order();
    if (state !== null) await loan(orderId, state, waived);
    const made = await dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [],
    });
    return made.dispatchId;
  }

  it('holds a delivery while the loan is applied for or sanctioned, its gate being the payout', async () => {
    expect(await gate(manager, await loanDispatch('applied'))).toEqual({
      refusal: 'loan_gate_pending',
    });
    expect(await gate(manager, await loanDispatch('sanctioned'))).toEqual({
      refusal: 'loan_gate_pending',
    });
  });

  it('holds it after a turn-down, until the gates are waived', async () => {
    expect(await gate(manager, await loanDispatch('rejected'))).toEqual({
      refusal: 'loan_rejected',
    });
    expect(await gate(manager, await loanDispatch('rejected', true))).toEqual({
      refusal: 'passed',
    });
  });

  it('lets it leave after the payout, and with no loan', async () => {
    expect(await gate(manager, await loanDispatch('disbursed'))).toEqual({ refusal: 'passed' });
    expect(await gate(manager, await loanDispatch(null))).toEqual({ refusal: 'passed' });
  });

  it('fails closed when the loan gate gives the caller no answer', async () => {
    const dispatchId = await loanDispatch('disbursed');
    // The request names no company: the order is not the caller's to ask about.
    const outside: Principal = { ...manager, entityIds: [OTHER] };
    expect(await gate(outside, dispatchId)).toEqual({ refusal: 'loan_gate_pending' });
  });
});

describe('the panels, by a direct call of app.dispatch_gate()', () => {
  async function panels(
    modules: readonly DcrModuleSpec[],
    scheme: 'none' | 'pm_surya_ghar' | 'pm_kusum' | { quote: string } = 'pm_surya_ghar',
    kind: 'delivery' | 'collect' = 'delivery',
  ) {
    const orderId = typeof scheme === 'string' ? await order() : await order(E, scheme.quote);
    if (typeof scheme === 'string') await project(orderId, scheme);
    return dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      kind,
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules,
    });
  }

  it('refuses a PM Surya Ghar dispatch for each of the four reasons, naming each serial', async () => {
    const cases: [DcrModuleSpec, string][] = [
      [{ ...valid([null]), isDcr: false }, 'dcr_module_not_dcr'],
      [{ ...valid(), almmRef: null }, 'dcr_almm_missing'],
      [{ isDcr: true, almmRef: 'ALMM-J8-SUITE', tracked: false }, 'dcr_module_untracked'],
      [valid([null]), 'dcr_certificate_missing'],
    ];
    for (const [module, reason] of cases) {
      const made = await panels([module]);
      const result = await gate(manager, made.dispatchId);
      expect(result.refusal).toBe('dcr_serials_unvalidated');
      const problems = (result.detail as { problems: { reason: string; serialNo: unknown }[] })
        .problems;
      expect(problems.map((p) => p.reason)).toEqual([reason]);
      if (reason === 'dcr_certificate_missing') {
        expect(problems[0]?.serialNo).toBe([...made.serialIds.keys()][0]);
      }
    }
  });

  it('lets it leave once every module passes, a collection too', async () => {
    expect((await gate(manager, (await panels([valid(['A', 'B'])])).dispatchId)).refusal).toBe(
      'passed',
    );
    expect(
      (await gate(manager, (await panels([valid([null])], 'pm_kusum', 'collect')).dispatchId))
        .refusal,
    ).toBe('dcr_serials_unvalidated');
  });

  it('checks no panel on a project that needs no DCR', async () => {
    expect(
      (await gate(manager, (await panels([{ ...valid([null]), isDcr: false }], 'none')).dispatchId))
        .refusal,
    ).toBe('passed');
  });

  it('falls back to the quote’s scheme when the order has no live project', async () => {
    const kusum = await panels([valid([null])], { quote: 'pm_kusum' });
    expect((await gate(manager, kusum.dispatchId)).refusal).toBe('dcr_serials_unvalidated');
    const none = await panels([valid([null])], { quote: 'none' });
    expect((await gate(manager, none.dispatchId)).refusal).toBe('passed');
    // A cancelled project is not the live one: the quote decides.
    const orderId = await order(E, 'none');
    const cancelled = await project(orderId, 'pm_surya_ghar');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'cancelled', cancel_reason = 'J8 suite' where id = ${cancelled}`;
      }),
    );
    const made = await dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [valid([null])],
    });
    expect((await gate(manager, made.dispatchId)).refusal).toBe('passed');
  });
});

describe('the reads', () => {
  it('app.dispatch_dcr_problems() answers only the dispatch’s readers, on both pools', async () => {
    const orderId = await order();
    await project(orderId, 'pm_surya_ghar');
    const made = await dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [valid([null])],
    });
    const read = (who: Principal, reader: boolean) =>
      as<{ p: { required: boolean; problems: { reason: string; sku: string }[] } | null }>(
        who,
        sql`select app.dispatch_dcr_problems(${made.dispatchId}::uuid) as p`,
        reader,
      );
    for (const reader of [false, true]) {
      for (const who of [manager, pm]) {
        const [row] = await read(who, reader);
        expect(row?.p?.required).toBe(true);
        expect(row?.p?.problems.map((p) => p.reason)).toEqual(['dcr_certificate_missing']);
        expect(row?.p?.problems[0]?.sku).toMatch(/^J8-/);
      }
      expect(await read(managerOther, reader)).toEqual([{ p: null }]);
      expect((await failure(read(lc, reader))).code).toBe('42501');
    }
  });

  it('app.project_dcr_problems() answers only the project’s readers', async () => {
    const orderId = await order();
    const projectId = await project(orderId, 'pm_surya_ghar');
    const read = (who: Principal) =>
      as<{ p: { required: boolean; problems: { reason: string }[] } }>(
        who,
        sql`select app.project_dcr_problems(${projectId}::uuid) as p`,
      );
    // Nothing has gone out yet.
    expect((await read(pm))[0]?.p.problems.map((p) => p.reason)).toEqual(['dcr_serials_none']);
    // The Inventory Manager reads no project; the Lead Converter reads only their own.
    for (const who of [manager, lc, managerOther]) {
      expect((await failure(read(who))).code).toBe('42501');
    }
    // A ready dispatch has not gone out; one in transit has.
    await dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      state: 'ready',
      createdBy: exec.id,
      tag,
      modules: [valid(['A'])],
    });
    expect((await read(pm))[0]?.p.problems.map((p) => p.reason)).toEqual(['dcr_serials_none']);
    await dcrDispatch({
      entityId: E,
      salesOrderId: orderId,
      state: 'in_transit',
      createdBy: exec.id,
      tag,
      modules: [valid([null])],
    });
    expect((await read(pm))[0]?.p.problems.map((p) => p.reason)).toEqual([
      'dcr_certificate_missing',
    ]);
  });
});

describe('the subsidy guard', () => {
  it('refuses a direct move past `material` while a serial that went out misses its number', async () => {
    const orderId = await order();
    const projectId = await project(orderId, 'pm_surya_ghar');
    const application = newId();
    // The flow at `material`, with a DCR panel on the order, so J4's own check passes.
    const panel = newId();
    const rate = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, created_by, updated_by)
          values (${application}, ${E}, ${projectId}, 'material', ${pm.id}, ${pm.id})`;
        await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, almm_ref)
          values (${panel}, ${`J8-${tag}-ORDER`.toUpperCase()}, 'J8 suite order panel', 'solar_module',
                  '8541', 'nos', true, 'ALMM-J8-SUITE')`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${rate}, ${panel}, 0.00, '2090-01-01', 'J8 suite')`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${newId()}, ${E}, ${orderId}, 1, ${panel}, ${`J8-${tag}-ORDER`.toUpperCase()},
                  'J8 suite order panel', 'nos', 2, 0, '8541', ${rate}, 0.00, 0, 0, 0, 0, 0)`;
      }),
    );
    const move = () =>
      as(
        pm,
        sql`update subsidy_applications set state = 'installation' where id = ${application} returning id`,
      );
    try {
      // No serial has gone out.
      expect(await failure(move())).toMatchObject({ constraint: 'dcr_serials_unvalidated' });
      const made = await dcrDispatch({
        entityId: E,
        salesOrderId: orderId,
        state: 'delivered',
        createdBy: exec.id,
        tag,
        modules: [valid([null])],
      });
      expect(await failure(move())).toMatchObject({ constraint: 'dcr_serials_unvalidated' });
      await asMigrator(
        (m) => m`update serials set dcr_certificate_no = 'DCR/J8/0003'
                  where id = ${[...made.serialIds.values()][0] ?? ''}`,
      );
      expect(await move()).toHaveLength(1);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from subsidy_applications where id = ${application}`;
          await tx`delete from sales_order_lines where sales_order_id = ${orderId}`;
          await tx`delete from tax_rates where id = ${rate}`;
          await tx`delete from items where id = ${panel}`;
        }),
      );
    }
  });
});
