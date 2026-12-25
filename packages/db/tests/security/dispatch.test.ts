import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * D2 dispatch, challans and the e-way bill gate (docs/03-roadmap-appendix/phase3.md §8.1): no
 * request role writes a dispatch row but through the dispatch definers, each of which checks its
 * own grant and company; a transfer, which has no order, is read only with the stock or dispatch
 * grants; e-way bills, picks, serials and packages are append-only, a pick changing only once to
 * name the movement that put it back. The role × company matrix covers each table's rows by role
 * and company; the definers' behaviour is in packages/domain/tests/commands/dispatch.test.ts.
 */

const E = 1;
const tag = testTag(8).toUpperCase();
const ids = {
  hub: newId(),
  dispatchBin: newId(),
  otherHub: newId(),
  item: newId(),
  transfer: newId(),
  transferOther: newId(),
  line: newId(),
  bill: newId(),
};
let exec: Principal;
let manager: Principal;
let managerOther: Principal;
let lc: Principal;
let gm: Principal;
let accounts: Principal;

/** The database's own error, whether thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const code = (cause as { code?: unknown }).code;
    return {
      ...(typeof code === 'string' ? { code } : {}),
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }
  throw new Error('expected the statement to fail');
}

function as(principal: Principal, query: SQL) {
  return asPrincipal(principal, ({ tx }) => tx.execute(query));
}

async function count(principal: Principal, table: string, id: string): Promise<number> {
  const rows = (await as(
    principal,
    sql`select count(*)::int as n from ${sql.identifier(table)} where id = ${id}`,
  )) as unknown as { n: number }[];
  return rows[0]?.n ?? 0;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [2]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
        (${ids.hub}, ${`DH${tag}`}, ${`Dispatch hub ${tag}`}, 'godown', '08', '302001', ${exec.id}),
        (${ids.otherHub}, ${`DO${tag}`}, ${`Dispatch other ${tag}`}, 'godown', '08', '302002', ${exec.id})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${ids.dispatchBin}, ${ids.hub}, 'DISPATCH', 'dispatch', ${exec.id})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active)
        values (${ids.item}, ${`DS-${tag}`}, ${`Dispatch item ${tag}`}, 'pump', '8413', 'nos', false, true)`;
      // A transfer of each company, drafted, with a line and an e-way bill; each the next number of
      // its company, since the suites never clean the table.
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state, created_by)
        select x.id, x.entity_id,
               (select coalesce(max(d.dispatch_no), 0) + 1 from dispatches d where d.entity_id = x.entity_id),
               'transfer', ${ids.hub}, ${ids.otherHub}, 'draft', ${exec.id}
          from (values (${ids.transfer}::uuid, ${E}::smallint), (${ids.transferOther}::uuid, 2::smallint))
               as x(id, entity_id)`;
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, created_by)
        values (${ids.line}, ${E}, ${ids.transfer}, 1, ${ids.item}, 1, ${exec.id})`;
      await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                 linked_ref_type, linked_ref, recorded_by)
        values (${ids.bill}, ${E}, ${ids.transfer}, '281234567890', now(), now() + interval '1 day',
                'RJ14AB1234', 'challan', 'DC-1', ${exec.id})`;
    }),
  );
});

describe('reading a dispatch', () => {
  it('a transfer is read with the stock or dispatch grants of its company, never through an order', async () => {
    expect(await count(manager, 'dispatches', ids.transfer)).toBe(1);
    expect(await count(gm, 'dispatches', ids.transfer)).toBe(1);
    expect(await count(accounts, 'dispatches', ids.transfer)).toBe(1);
    expect(await count(manager, 'dispatch_lines', ids.line)).toBe(1);
    expect(await count(manager, 'eway_bills', ids.bill)).toBe(1);
    // A Lead Converter reads orders, never stock: a transfer is not theirs to see.
    expect(await count(lc, 'dispatches', ids.transfer)).toBe(0);
    expect(await count(lc, 'eway_bills', ids.bill)).toBe(0);
    // The other company's manager sees their own company's transfer, not this one.
    expect(await count(managerOther, 'dispatches', ids.transfer)).toBe(0);
    expect(await count(managerOther, 'dispatches', ids.transferOther)).toBe(1);
  });
});

describe('writing a dispatch', () => {
  it('no request role inserts, updates or deletes a row, the Executive included', async () => {
    for (const who of [exec, manager]) {
      expect(
        (
          await failure(
            as(
              who,
              sql`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state, created_by)
                  values (${newId()}, ${E}, 999999, 'transfer', ${ids.hub}, ${ids.otherHub}, 'draft', ${who.id})`,
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await failure(
            as(who, sql`update dispatches set state = 'in_transit' where id = ${ids.transfer}`),
          )
        ).code,
      ).toBe('42501');
      expect(
        (await failure(as(who, sql`delete from eway_bills where id = ${ids.bill}`))).code,
      ).toBe('42501');
    }
  });

  it('an e-way bill is append-only, even for the table owner', async () => {
    const changed = await failure(
      asMigrator((m) => m`update eway_bills set ewb_no = '281234567899' where id = ${ids.bill}`),
    );
    expect(changed.message).toMatch(/eway_bills is append-only/);
    const removed = await failure(
      asMigrator((m) => m`delete from eway_bills where id = ${ids.bill}`),
    );
    expect(removed.message).toMatch(/eway_bills is append-only/);
  });

  it('refuses a number not of twelve digits, a validity ending before it starts, and a bad vehicle', async () => {
    const insert = (ewbNo: string, until: string, vehicle: string | null) =>
      failure(
        asMigrator(
          (
            m,
          ) => m`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until,
                                           vehicle_no, linked_ref_type, linked_ref, recorded_by)
            values (${newId()}, ${E}, ${ids.transfer}, ${ewbNo}, now(), now() + ${until}::interval,
                    ${vehicle}, 'invoice', 'INV-1', ${exec.id})`,
        ),
      );
    expect((await insert('28123456789', '1 day', null)).message).toMatch(/eway_bills_no_check/);
    expect((await insert('281234567890', '-1 hour', null)).message).toMatch(
      /eway_bills_validity_check/,
    );
    expect((await insert('281234567890', '1 day', 'mh 15')).message).toMatch(
      /eway_bills_vehicle_check/,
    );
  });
});

describe('the dispatch definers check their own grant and company', () => {
  const create = (who: Principal, entity: number) =>
    as(
      who,
      sql`select app.dispatch_create(${newId()}::uuid, ${entity}::smallint, 'transfer', null,
                 ${ids.hub}::uuid, ${ids.otherHub}::uuid,
                 ${JSON.stringify([{ item_id: ids.item, qty: '1' }])}::text::jsonb)`,
    );

  it('refuses a caller without inventory.dispatch.write, or a company outside the request', async () => {
    expect(await failure(create(lc, E))).toMatchObject({
      code: '42501',
      message: 'inventory.dispatch.write is required',
    });
    expect(await failure(create(accounts, E))).toMatchObject({ code: '42501' });
    expect(await failure(create(managerOther, E))).toMatchObject({
      code: '42501',
      message: `company ${E.toString()} is outside the request`,
    });
    // A transfer needs inventory.stock.move too, which the General Manager does not hold.
    expect(await failure(create(gm, E))).toMatchObject({
      code: '42501',
      message: 'inventory.stock.move is required for a transfer',
    });
  });

  it('refuses each step to a caller without its grant, and a dispatch of another company', async () => {
    const steps: [string, SQL][] = [
      ['pick', sql`select app.dispatch_pick(${ids.transfer}::uuid, ${ids.line}::uuid, 1, null)`],
      [
        'ready',
        sql`select app.dispatch_ready(${ids.transfer}::uuid, '2098-99', 1, 'X', '[]'::jsonb, null, null, null, '[]'::jsonb)`,
      ],
      ['consignment', sql`select app.dispatch_consignment(${ids.transfer}::uuid)`],
      ['depart', sql`select app.dispatch_depart(${ids.transfer}::uuid, null, null, null)`],
      ['deliver', sql`select app.dispatch_deliver(${ids.transfer}::uuid, ${newId()}::uuid)`],
      ['cancel', sql`select app.dispatch_cancel(${ids.transfer}::uuid, 'Refused cancel')`],
    ];
    for (const [step, query] of steps) {
      expect({ step, ...(await failure(as(lc, query))) }).toEqual({
        step,
        code: '42501',
        message: 'inventory.dispatch.write is required',
      });
      expect({ step, ...(await failure(as(managerOther, query))) }).toEqual({
        step,
        code: '23514',
        message: 'stock movement refused: dispatch_missing',
      });
    }
    const eway = sql`select app.dispatch_record_eway(${ids.transfer}::uuid, '281234567890', now(),
                            now() + interval '1 day', null, 'challan', 'DC-1')`;
    // The e-way bill is Accounts' or the Inventory Manager's, not the General Manager's.
    expect(await failure(as(gm, eway))).toMatchObject({
      code: '42501',
      message: 'inventory.eway.write is required',
    });
    expect(await failure(as(managerOther, eway))).toMatchObject({
      code: '23514',
      message: 'stock movement refused: dispatch_missing',
    });
  });

  it('keeps the posting definer and the gate to the definers alone', async () => {
    for (const query of [
      sql`select app.dispatch_post(${ids.transfer}::uuid, '[]'::jsonb)`,
      sql`select app.dispatch_for_change(${ids.transfer}::uuid)`,
      sql`select app.dispatch_gate(d) from dispatches d where d.id = ${ids.transfer}`,
    ]) {
      expect((await failure(as(exec, query))).code).toBe('42501');
    }
  });
});

describe('a transfer’s value, a cost (review finding 7)', () => {
  it('is read only with finance.cost.read, on both pools, never on the dispatch itself', async () => {
    await asMigrator(
      (m) => m`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
                values (${ids.transfer}, ${E}, 64000.00) on conflict do nothing`,
    );
    // A transfer keeps no value on its row.
    expect(
      (
        await failure(
          asMigrator(
            (m) => m`update dispatches set consignment_value = 1 where id = ${ids.transfer}`,
          ),
        )
      ).message,
    ).toMatch(/dispatches_value_check/);
    const sizing = principalFor('agent:sizing', [E]);
    const read = (principal: Principal, reader: boolean) =>
      withRequestContext(
        principal,
        {},
        async ({ tx }) =>
          (await tx.execute(
            sql`select consignment_value::text as v from dispatch_costs where dispatch_id = ${ids.transfer}`,
          )) as unknown as { v: string }[],
        { reader },
      );
    for (const reader of [false, true]) {
      // The stock reader and dispatcher, the General Manager (a dispatcher) and the sizing agent,
      // which reads stock: none reads it.
      for (const principal of [manager, gm, sizing]) {
        expect(await read(principal, reader)).toEqual([]);
      }
      // Accounts holds finance.cost.read for the company.
      expect(await read(accounts, reader)).toEqual([{ v: '64000.00' }]);
      expect(await read(managerOther, reader)).toEqual([]);
    }
    // No request role writes it, and it is append-only even for its owner.
    expect(
      (
        await failure(
          as(
            exec,
            sql`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
                  values (${ids.transferOther}, 2, 1.00)`,
          ),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await failure(
          asMigrator(
            (m) =>
              m`update dispatch_costs set consignment_value = 1 where dispatch_id = ${ids.transfer}`,
          ),
        )
      ).message,
    ).toMatch(/append-only/);
  });

  it('answers whether it needs an e-way bill without the value, and nothing to anyone else', async () => {
    const needs = (principal: Principal) =>
      as(
        principal,
        sql`select app.dispatch_needs_eway(${ids.transfer}::uuid) as n`,
      ) as unknown as Promise<{ n: boolean | null }[]>;
    // The fixture transfer is a draft: no answer yet.
    expect(await needs(manager)).toEqual([{ n: null }]);
    expect(await needs(lc)).toEqual([{ n: null }]);
  });
});

describe("the second lane's definers", () => {
  it('keep the watch to the platform, the print loader to the render worker, and the order facts to dispatchers', async () => {
    expect(
      await failure(as(manager, sql`select * from app.eway_watch(${E}::smallint, now(), 10)`)),
    ).toMatchObject({ code: '42501', message: 'inventory.eway.watch is required' });
    expect(
      await failure(as(exec, sql`select app.challan_for_print(${newId()}::uuid)`)),
    ).toMatchObject({ code: '42501', message: 'files.process is required' });
    expect(
      await failure(
        as(
          manager,
          sql`select app.attach_challan_pdf(${E}::smallint, ${newId()}::uuid, ${newId()}::uuid, 1)`,
        ),
      ),
    ).toMatchObject({ code: '42501', message: 'files.process is required' });
    expect(
      await failure(
        as(lc, sql`select * from app.dispatch_order_facts(array[${ids.transfer}]::uuid[])`),
      ),
    ).toMatchObject({ code: '42501' });
    // A transfer has no order: no facts, even for its dispatcher.
    const facts = (await as(
      manager,
      sql`select * from app.dispatch_order_facts(array[${ids.transfer}]::uuid[])`,
    )) as unknown as unknown[];
    expect(facts).toEqual([]);
  });

  it('let a second, marked challan in for a cancelled dispatch alone, once, by the worker of its company', async () => {
    const [ready, challan, first, marked, other, otherCompany] = Array.from({ length: 6 }, newId);
    const worker = (entity: number): Principal => ({
      ...principalFor('system:workers', [entity]),
      id: SYSTEM_WORKERS_PRINCIPAL_ID,
    });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id,
                                         to_warehouse_id, state, created_by)
          select ${ready ?? ''}, ${E}, coalesce(max(dispatch_no), 0) + 1, 'transfer', ${ids.hub},
                 ${ids.otherHub}, 'ready', ${exec.id}
            from dispatches where entity_id = ${E}`;
        await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
          values (${challan ?? ''}, ${E}, ${ready ?? ''}, ${`DS-${tag}`}, '2097-98',
                  ${1 + Math.floor(Math.random() * 2_000_000_000)}, ${exec.id})`;
        for (const [id, entity] of [
          [first, E],
          [marked, E],
          [other, E],
          [otherCompany, 2],
        ] as const) {
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                      sha256, status, created_by)
            values (${id ?? ''}, ${entity}, 'challan_pdf', 'test', ${`test/${id ?? ''}`}, 'challan.pdf',
                    'application/pdf', 1, ${'c'.repeat(64)}, 'ready', ${exec.id})`;
        }
      }),
    );
    const attach = async (who: Principal, file: string | undefined, version: number, entity = E) =>
      (
        (await as(
          who,
          sql`select app.attach_challan_pdf(${entity}::smallint, ${challan}::uuid, ${file}::uuid,
                                            ${version}) as ok`,
        )) as unknown as { ok: boolean }[]
      )[0]?.ok;
    expect(await attach(worker(E), first, 1)).toBe(true);
    expect(await attach(worker(E), marked, 2)).toBe(false);
    await asMigrator(
      (m) => m`update dispatches set state = 'cancelled', state_changed_at = now(),
                                     cancel_reason = 'Policy test' where id = ${ready ?? ''}`,
    );
    // Not by a person, another company's worker, or with another company's file.
    for (const who of [exec, manager]) {
      expect(await failure(attach(who, marked, 2))).toMatchObject({ code: '42501' });
    }
    expect(await failure(attach(worker(2), marked, 2))).toMatchObject({ code: '42501' });
    expect(await attach(worker(2), otherCompany, 2, 2)).toBe(false);
    expect(await attach(worker(E), otherCompany, 2)).toBe(false);
    // Not the first file over again, nor a version there is not.
    expect(await attach(worker(E), first, 2)).toBe(false);
    expect(await attach(worker(E), marked, 3)).toBe(false);
    expect(await attach(worker(E), marked, 2)).toBe(true);
    expect(await attach(worker(E), marked, 2)).toBe(true);
    expect(await attach(worker(E), other, 2)).toBe(false);
    expect(await attach(worker(E), other, 1)).toBe(false);
    const [kept] = await asMigrator(
      (m) => m`select pdf_file_id as first, cancelled_pdf_file_id as marked
                 from delivery_challans where id = ${challan ?? ''}`,
    );
    expect(kept).toEqual({ first, marked });
  });

  it('keep customers’ names, sites and the dispatch files from an agent that reads stock (review finding 1)', async () => {
    // agent:sizing holds inventory.stock.read (and, since AG1, crm.account.read): the dispatch's
    // order facts and files are a person's, whatever an agent reads (ADR 0020).
    const sizing = principalFor('agent:sizing', [E]);
    expect(
      await failure(
        as(sizing, sql`select * from app.dispatch_order_facts(array[${ids.transfer}]::uuid[])`),
      ),
    ).toMatchObject({ code: '42501' });
    const challan = newId();
    const photo = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_by)
        values (${challan}, ${E}, 'challan_pdf', 'test', ${`test/${challan}`}, 'challan.pdf',
                'application/pdf', 1, ${'c'.repeat(64)}, 'ready', ${exec.id}),
               (${photo}, ${E}, 'arrival_photo', 'test', ${`test/${photo}`}, 'site.png',
                'image/png', 1, ${'d'.repeat(64)}, 'ready', ${exec.id})`,
    );
    for (const id of [challan, photo]) {
      expect(await count(manager, 'files', id)).toBe(1);
      expect(await count(sizing, 'files', id)).toBe(0);
    }
  });
});
