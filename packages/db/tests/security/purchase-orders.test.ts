import { newId, ROLE_KEYS, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  inLetters,
  principalFor,
  testTag,
  withoutContext,
} from '../../src/testing/index';
import { STAFF_MATRIX } from '../../seeds/role-permissions';

/**
 * U2 purchase orders and goods receipt (docs/03-roadmap-appendix/phase3.md §7.2): rates only with
 * procurement.rate.read on both pools; orders and receipts read by stock readers without their
 * values; the order's guard (approval, self-approval, drafts only, the machine's moves); the receipt
 * and reorder definers refuse whoever lacks their grant. The role × company matrix covers each
 * table's rows by role and company.
 */

const tag = testTag(8).toUpperCase();
let drafter: Principal;
let approver: Principal;
let executive: Principal;
const ids = {
  hub: newId(),
  bin: newId(),
  item: newId(),
  vendor: newId(),
  order: newId(),
  line: newId(),
  draft: newId(),
  draftLine: newId(),
  receipt: newId(),
  receiptLine: newId(),
  dispatchBin: newId(),
  // A second hub of the group, with a receiving bin (review R8).
  otherHub: newId(),
  otherHubBin: newId(),
  otherItem: newId(),
};

type Pool = 'app_user' | 'app_reader';
const POOLS: Pool[] = ['app_user', 'app_reader'];

/** How many of this file's rows of `table` (by `key`) `principal` reads on the pool. */
async function visible(
  principal: Principal,
  table: string,
  key: string,
  pool: Pool,
): Promise<number> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select count(*)::int as n from ${sql.identifier(table)}
             where ${sql.identifier(key)} in (${ids.line}, ${ids.draftLine}, ${ids.receiptLine},
                                              ${ids.order}, ${ids.draft}, ${ids.receipt})`,
      )) as unknown as { n: number }[];
      return rows[0]?.n ?? 0;
    },
    { reader: pool === 'app_reader' },
  );
}

/** The database's own failure of a statement run as `principal`, or the rows it touched. */
async function attempt(
  principal: Principal,
  statement: SQL,
): Promise<number | { code?: string; constraint?: string }> {
  try {
    return await withRequestContext(principal, {}, async ({ tx }) => {
      const rows = (await tx.execute(statement)) as unknown as unknown[];
      return rows.length;
    });
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const c = cause as { code?: unknown; constraint_name?: unknown };
    return {
      ...(typeof c.code === 'string' ? { code: c.code } : {}),
      ...(typeof c.constraint_name === 'string' ? { constraint: c.constraint_name } : {}),
    };
  }
}

beforeAll(async () => {
  drafter = await createTestPrincipal('inventory_manager', [1]);
  approver = await createTestPrincipal('inventory_manager', [1]);
  executive = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${ids.hub}, ${`PO${tag}`}, ${`po test hub ${tag}`}, 'godown', '08', '302001', ${drafter.id})`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${ids.otherHub}, ${`PQ${tag}`}, ${`po test hub two ${tag}`}, 'godown', '08', '302001', ${drafter.id})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${ids.bin}, ${ids.hub}, 'RCV', 'receiving', ${drafter.id}),
               (${ids.dispatchBin}, ${ids.hub}, 'DSP', 'dispatch', ${drafter.id}),
               (${ids.otherHubBin}, ${ids.otherHub}, 'RCV', 'receiving', ${drafter.id})`;
      await tx`insert into items (id, sku, name, category, hsn, unit)
        values (${ids.item}, ${`PO-${tag}`}, ${`po test item ${tag}`}, 'cable', '8544', 'metre'),
               (${ids.otherItem}, ${`PO2-${tag}`}, ${`po test item two ${tag}`}, 'cable', '8544', 'metre')`;
      await tx`insert into vendors (id, name, created_by) values (${ids.vendor}, ${`po test vendor ${tag}`}, ${drafter.id})`;
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, drafted_by,
                                            approved_by, approved_at, sent_at, sent_via, place_of_supply_state_code, created_by)
        values (${ids.order}, 1, ${`T${tag}/PO/1`}, ${ids.vendor}, ${ids.hub}, 'sent', ${drafter.id},
                ${approver.id}, now(), now(), 'by_hand', '08', ${drafter.id}),
               (${ids.draft}, 1, ${`T${tag}/PO/2`}, ${ids.vendor}, ${ids.hub}, 'draft', ${drafter.id},
                null, null, null, null, '08', ${drafter.id})`;
      await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn, tax_rate_id, tax_rate_pct, created_by)
        values (${ids.line}, ${ids.order}, 1, 1, ${ids.item}, 10, 'metre', 1, '8544', null, null, ${drafter.id}),
               (${ids.draftLine}, ${ids.draft}, 1, 1, ${ids.item}, 10, 'metre', 1, '8544', null, null, ${drafter.id})`;
      await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
        values (${ids.line}, 1, 12.5, 125.00, ${drafter.id}), (${ids.draftLine}, 1, 12.5, 125.00, ${drafter.id})`;
      await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
        values (${ids.receipt}, 1, ${`T${tag}/GRN/1`}, ${ids.order}, ${ids.hub}, now(), ${drafter.id}, ${drafter.id})`;
      await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty, stock_qty, is_serial_tracked, created_by)
        values (${ids.receiptLine}, ${ids.receipt}, 1, ${ids.line}, ${ids.item}, ${ids.bin}, 1, 1, false, ${drafter.id})`;
      await tx`insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
        values (${ids.receiptLine}, 1, 12.5)`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table goods_receipt_line_rates disable trigger goods_receipt_line_rates_append_only`;
      await tx`delete from goods_receipt_line_rates where receipt_line_id = ${ids.receiptLine}`;
      await tx`alter table goods_receipt_line_rates enable trigger goods_receipt_line_rates_append_only`;
      await tx`delete from goods_receipt_lines where id = ${ids.receiptLine}`;
      await tx`delete from goods_receipts where id = ${ids.receipt}`;
      await tx`delete from po_lines where po_id in (${ids.order}, ${ids.draft})`;
      await tx`delete from purchase_orders where id in (${ids.order}, ${ids.draft})`;
      await tx`update items set archived_at = now(), is_active = false
                 where id in (${ids.item}, ${ids.otherItem})`;
    }),
  );
  await closeDb();
});

const holdsRates = (role: RoleKey): boolean =>
  !role.startsWith('agent:') &&
  !role.startsWith('system:') &&
  STAFF_MATRIX['procurement.rate.read'][
    role as keyof (typeof STAFF_MATRIX)['procurement.rate.read']
  ] !== undefined;

describe('rates per role on every table and pool (INV-04)', () => {
  it.each(POOLS)('only a holder of procurement.rate.read reads a rate, on %s', async (pool) => {
    for (const role of ROLE_KEYS) {
      const who = principalFor(role, [1]);
      const rates = holdsRates(role);
      expect(await visible(who, 'po_line_rates', 'po_line_id', pool), `${role} po_line_rates`).toBe(
        rates ? 2 : 0,
      );
      expect(
        await visible(who, 'goods_receipt_line_rates', 'receipt_line_id', pool),
        `${role} goods_receipt_line_rates`,
      ).toBe(rates ? 1 : 0);
    }
  });

  it.each(POOLS)(
    'the General Manager and the Store Manager read orders and receipts without values, on %s',
    async (pool) => {
      for (const role of ['general_manager', 'store_manager'] as const) {
        const who = principalFor(role, [1]);
        expect(await visible(who, 'purchase_orders', 'id', pool)).toBe(2);
        expect(await visible(who, 'po_lines', 'id', pool)).toBe(2);
        expect(await visible(who, 'goods_receipts', 'id', pool)).toBe(1);
        expect(await visible(who, 'goods_receipt_lines', 'id', pool)).toBe(1);
        expect(await visible(who, 'po_line_rates', 'po_line_id', pool)).toBe(0);
        expect(await visible(who, 'goods_receipt_line_rates', 'receipt_line_id', pool)).toBe(0);
      }
      // Another company's people read nothing of company 1's.
      const elsewhere = principalFor('inventory_manager', [2]);
      expect(await visible(elsewhere, 'purchase_orders', 'id', pool)).toBe(0);
      expect(await visible(elsewhere, 'po_line_rates', 'po_line_id', pool)).toBe(0);
    },
  );

  it('carries no rate on the order or receipt rows, and the reporting role reads none of them', async () => {
    const [cols] = await withoutContext<{ n: number }>(sql`
      select count(*)::int as n from information_schema.columns
       where table_name in ('purchase_orders', 'po_lines', 'goods_receipts', 'goods_receipt_lines')
         and (column_name like '%rate' or column_name like '%amount%' or column_name like '%cost%')
         and column_name not like 'tax_rate%'`);
    expect(cols?.n).toBe(0);
    const [granted] = await withoutContext<{ n: number }>(sql`
      select count(*)::int as n from information_schema.role_table_grants
       where grantee = 'readonly_reporter'
         and table_name in ('reorder_rules', 'purchase_orders', 'po_lines', 'po_line_rates',
                            'goods_receipts', 'goods_receipt_lines', 'goods_receipt_line_rates')`);
    expect(granted?.n).toBe(0);
  });

  it('fails closed with no request context', async () => {
    for (const table of ['purchase_orders', 'po_line_rates', 'goods_receipt_line_rates']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect(rows[0]?.n, table).toBe(0);
    }
  });
});

describe('the order’s guard', () => {
  const approve = (who: Principal) =>
    sql`update purchase_orders set state = 'approved', approved_by = ${who.id}, approved_at = now(),
               updated_by = ${who.id}
         where id = ${ids.draft} returning id`;

  it('refuses a rate written by a person without procurement.rate.read', async () => {
    const writerOnly = principalFor('inventory_manager', [1], {
      id: drafter.id,
      permissions: [{ key: 'procurement.po.write', scope: 'entity' }],
    });
    expect(
      await attempt(
        writerOnly,
        sql`update po_line_rates set unit_rate = 1, amount = 10, updated_by = ${drafter.id}
             where po_line_id = ${ids.draftLine} returning po_line_id`,
      ),
    ).toBe(0);
  });

  it('refuses the drafter their own approval, and a line without its GST rate', async () => {
    expect(await attempt(drafter, approve(drafter))).toMatchObject({
      constraint: 'po_self_approval',
    });
    expect(await attempt(approver, approve(approver))).toMatchObject({
      constraint: 'po_lines_incomplete',
    });
    expect(await attempt(principalFor('general_manager', [1]), approve(approver))).toBe(0);
  });

  it('refuses a change of a sent order’s terms and lines, and a move the machine lacks', async () => {
    expect(
      await attempt(
        drafter,
        sql`update purchase_orders set notes = 'later', updated_by = ${drafter.id}
                                  where id = ${ids.order} returning id`,
      ),
    ).toMatchObject({ constraint: 'purchase_order_not_draft' });
    expect(
      await attempt(
        drafter,
        sql`update po_lines set qty = 20, updated_by = ${drafter.id}
                                  where id = ${ids.line} returning id`,
      ),
    ).toMatchObject({ constraint: 'purchase_order_not_draft' });
    expect(
      await attempt(
        drafter,
        sql`update purchase_orders set state = 'draft', updated_by = ${drafter.id}
                                  where id = ${ids.order} returning id`,
      ),
    ).toMatchObject({ constraint: 'purchase_order_transition_not_allowed' });
    expect(
      await attempt(
        drafter,
        sql`delete from po_line_rates where po_line_id = ${ids.line} returning po_line_id`,
      ),
    ).toBe(0);
  });

  it('keeps a receipt line’s rate as written, for every role', async () => {
    expect(
      await attempt(
        executive,
        sql`update goods_receipt_line_rates set unit_rate = 1
                                    where receipt_line_id = ${ids.receiptLine} returning receipt_line_id`,
      ),
    ).toMatchObject({ code: '42501' });
    expect(
      await attempt(
        executive,
        sql`insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
                                    values (${ids.receiptLine}, 1, 1) returning receipt_line_id`,
      ),
    ).toMatchObject({ code: '42501' });
  });
});

describe('the receipt and reorder definers', () => {
  it('refuse whoever lacks procurement.grn.write, and a receipt of another company', async () => {
    for (const role of ['general_manager', 'store_manager', 'accounts', 'agent:chief'] as const) {
      for (const call of [
        sql`select app.goods_receipt_post(${ids.receipt}::uuid, '{}'::jsonb)`,
        sql`select app.goods_receipt_unpost(${ids.receipt}::uuid)`,
      ]) {
        expect(await attempt(principalFor(role, [1]), call), role).toMatchObject({ code: '42501' });
      }
    }
    expect(
      await attempt(
        principalFor('inventory_manager', [2]),
        sql`select app.goods_receipt_post(${ids.receipt}::uuid, '{}'::jsonb)`,
      ),
    ).toMatchObject({ code: '42501' });
    // A receipt already in stock is not posted again.
    expect(
      await attempt(drafter, sql`select app.goods_receipt_post(${ids.receipt}::uuid, '{}'::jsonb)`),
    ).toMatchObject({ constraint: 'goods_receipt_posted' });
  });

  it('post only rows that match the order, whoever wrote them (review finding 2)', async () => {
    /**
     * A receipt of `order` with one line written by hand under row security (as a path other than
     * the command might), posted at once by the drafter; rolled back by its refusal.
     */
    async function post(
      order: string,
      line: Partial<Record<'poLine' | 'item' | 'bin' | 'qty' | 'stockQty' | 'hub', string>>,
    ): Promise<number | { code?: string; constraint?: string }> {
      const row = {
        hub: ids.hub,
        poLine: ids.line,
        item: ids.item,
        bin: ids.bin,
        qty: '1',
        stockQty: '1',
        ...line,
      };
      const receipt = newId();
      try {
        return await withRequestContext(drafter, {}, async ({ tx }) => {
          await tx.execute(sql`
            insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at,
                                        received_by, created_by)
            values (${receipt}, 1, ${`T${tag}/GRN/${inLetters(receipt.slice(-6))}`}, ${order}, ${row.hub}, now(),
                    ${drafter.id}, ${drafter.id})`);
          await tx.execute(sql`
            insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id,
                                             qty, stock_qty, is_serial_tracked, created_by)
            values (${newId()}, ${receipt}, 1, ${row.poLine}, ${row.item}, ${row.bin}, ${row.qty},
                    ${row.stockQty}, false, ${drafter.id})`);
          await tx.execute(sql`select app.goods_receipt_post(${receipt}::uuid, '{}'::jsonb)`);
          throw new Error('the receipt was posted');
        });
      } catch (e) {
        const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
        const c = cause as { code?: unknown; constraint_name?: unknown; message?: unknown };
        if (typeof c.code !== 'string') throw e;
        return {
          code: c.code,
          ...(typeof c.constraint_name === 'string' ? { constraint: c.constraint_name } : {}),
        };
      }
    }
    const refused = (constraint: string) => ({ code: '23514', constraint });
    // Another order's line; a line for another item; a stock quantity that is not qty × factor.
    expect(await post(ids.order, { poLine: ids.draftLine })).toEqual(
      refused('goods_receipt_line_unknown'),
    );
    expect(await post(ids.order, { item: ids.otherItem })).toEqual(
      refused('goods_receipt_line_unknown'),
    );
    expect(await post(ids.order, { stockQty: '5' })).toEqual(refused('goods_receipt_line_unknown'));
    // More than the order line still expects (10 ordered, none received).
    expect(await post(ids.order, { qty: '11', stockQty: '11' })).toEqual(
      refused('goods_receipt_over_order'),
    );
    // A bin goods are not received into.
    expect(await post(ids.order, { bin: ids.dispatchBin })).toEqual(
      refused('goods_receipt_bin_unusable'),
    );
    // A receiving bin of another hub (review R8).
    expect(await post(ids.order, { bin: ids.otherHubBin })).toEqual(
      refused('goods_receipt_bin_unusable'),
    );
    // A receipt at a hub the order does not deliver to, into that hub's own bin (review R8).
    expect(await post(ids.order, { hub: ids.otherHub, bin: ids.otherHubBin })).toEqual(
      refused('purchase_order_not_open'),
    );
    // An order not yet sent.
    expect(await post(ids.draft, { poLine: ids.draftLine })).toEqual(
      refused('purchase_order_not_open'),
    );
  });

  it('refuse the reorder job’s reads and drafts, and the PDF’s and the mail’s reads, to every person, an Executive included', async () => {
    for (const who of [executive, drafter, principalFor('agent:sizing', [1])]) {
      expect(
        await attempt(who, sql`select app.purchase_order_for_print(${ids.order}::uuid, 1)`),
      ).toMatchObject({ code: '42501' });
      expect(
        await attempt(
          who,
          sql`select app.purchase_order_mail_to(${ids.order}::uuid, ${newId()}::uuid, ${who.id}::uuid)`,
        ),
      ).toMatchObject({ code: '42501' });
      expect(
        await attempt(who, sql`select * from app.reorder_shortfalls(1::smallint)`),
      ).toMatchObject({
        code: '42501',
      });
      expect(
        await attempt(
          who,
          sql`select app.reorder_draft_po(1::smallint, ${newId()}::uuid, 'X', ${ids.vendor}::uuid,
                                          ${ids.hub}::uuid, '[]'::jsonb)`,
        ),
      ).toMatchObject({ code: '42501' });
    }
  });

  it('draft a reorder in the pack its quantity was worked out in, whatever the catalogue says by then', async () => {
    const drafted = newId();
    const line = { item_id: ids.item, qty: '3', purchase_unit: 'nos', unit_factor: '100' };
    const workers = principalFor('system:workers', [1], { id: drafter.id });
    await withRequestContext(workers, {}, ({ tx }) =>
      tx.execute(sql`select app.reorder_draft_po(1::smallint, ${drafted}::uuid, ${`T${tag}/PO/R`},
        ${ids.vendor}::uuid, ${ids.hub}::uuid, ${JSON.stringify([line])}::jsonb)`),
    );
    const lines = await asMigrator(
      (m) => m`select qty::text, purchase_unit, unit_factor::text from po_lines
                where po_id = ${drafted}`,
    );
    // The catalogue has it by the metre.
    expect(lines).toEqual([{ qty: '3.000', purchase_unit: 'nos', unit_factor: '100.000' }]);
    await asMigrator(async (m) => {
      await m`delete from po_lines where po_id = ${drafted}`;
      await m`delete from purchase_orders where id = ${drafted}`;
    });
  });

  it('keep the rates of a draft its writer may not read, and answer nothing of them', async () => {
    const writes = (id: string, grants: Principal['permissions'], entities = [1]) =>
      principalFor('inventory_manager', entities, { id, permissions: grants });
    const writer = writes(drafter.id, [{ key: 'procurement.po.write', scope: 'entity' }]);
    const replace = (order: string, lines: object[]) =>
      sql`select app.po_lines_replace(${order}::uuid, ${JSON.stringify(lines)}::jsonb)`;
    const line = (item: string, qty: string, factor = '1') => ({
      item_id: item,
      qty,
      purchase_unit: 'metre',
      unit_factor: factor,
    });

    // Nobody without the grant, no agent, nobody of another company, and no order that was sent.
    for (const who of [
      principalFor('general_manager', [1]),
      principalFor('store_manager', [1]),
      principalFor('agent:chief', [1]),
      principalFor('inventory_manager', [2]),
      writes(drafter.id, []),
    ]) {
      expect(await attempt(who, replace(ids.draft, [line(ids.item, '7')]))).toMatchObject({
        code: '42501',
      });
    }
    expect(await attempt(writer, replace(ids.order, [line(ids.item, '7')]))).toMatchObject({
      constraint: 'purchase_order_not_draft',
    });
    // An order of no lines, and an item that is not in the catalogue: nothing is written.
    expect(await attempt(writer, replace(ids.draft, []))).toMatchObject({ code: '23514' });
    expect(await attempt(writer, replace(ids.draft, [line(newId(), '7')]))).toMatchObject({
      constraint: 'purchase_order_item_unusable',
    });

    const read = async () => {
      const [row] = await asMigrator(
        (m) => m<{ lines: { item: string; qty: string; rate: string; amount: string }[] }[]>`
          select json_agg(json_build_object('item', l.item_id, 'qty', l.qty::text,
                   'rate', r.unit_rate::text, 'amount', r.amount::text) order by l.line_no) as lines
            from po_lines l left join po_line_rates r on r.po_line_id = l.id
           where l.po_id = ${ids.draft}`,
      );
      return row?.lines;
    };
    const both = [line(ids.otherItem, '3'), line(ids.item, '7')];
    // A pack that is not the catalogue's by now: whoever typed the quantity read another one.
    for (const lines of [[line(ids.item, '7', '6')], [{ item_id: ids.item, qty: '7' }]]) {
      expect(await attempt(writer, replace(ids.draft, lines))).toMatchObject({
        constraint: 'purchase_order_pack_moved',
      });
    }
    await withRequestContext(writer, {}, ({ tx }) => tx.execute(replace(ids.draft, both)));
    expect(await read()).toEqual([
      { item: ids.otherItem, qty: '3.000', rate: null, amount: null },
      { item: ids.item, qty: '7.000', rate: '12.5000', amount: '87.50' },
    ]);
    // The draft as this file made it, for the tests that count its rows.
    await asMigrator(async (m) => {
      await m`delete from po_lines where po_id = ${ids.draft}`;
      await m`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn, created_by)
        values (${ids.draftLine}, ${ids.draft}, 1, 1, ${ids.item}, 10, 'metre', 1, '8544', ${drafter.id})`;
      await m`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
        values (${ids.draftLine}, 1, 12.5, 125.00, ${drafter.id})`;
    });
  });

  it('are executable by no reporting or reading role', async () => {
    const rows = await withoutContext<{ fn: string; reporter: boolean; reader: boolean }>(sql`
      select p.proname as fn,
             has_function_privilege('readonly_reporter', p.oid, 'EXECUTE') as reporter,
             has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app'
         and p.proname in ('goods_receipt_post', 'goods_receipt_unpost', 'reorder_shortfalls',
                           'reorder_draft_po', 'purchase_order_for_print',
                           'purchase_order_mail_to', 'po_lines_replace')`);
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row, row.fn).toMatchObject({ reporter: false, reader: false });
  });
});
