import { INVENTORY_EXPORT_ROWS_MAX, newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import { exportInventoryReport } from '../../src/commands/inventory/report-export';
import { exportReport } from '../../src/commands/reports/export-report';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryLogger } from '../../src/ports/logger';
import {
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../src/queries/inventory/reports';
import {
  endInventoryHome,
  seedInventoryHome,
  type InventoryHomeData,
} from '../fixtures/inventory-home-data';

// `inventory.report.export` (H4, docs/runs/phase3/h4-inventory-home.md point 5, PRD RPT-02): a
// download answers the report as its screen reads it, under the caller's own grants (values only
// with their grant), and leaves one audit row with the report, its filters, whether values were
// included and its row count, never a value or a row. Refused without `reports.export` or
// `inventory.stock.read`, to an agent, for another company, and above 10,000 rows. The stock
// valuation's download is RP1a's `reports.report.export`, refused without `finance.cost.read`.

const E = 1;
let d: InventoryHomeData;
let exec: Principal;
let manager: Principal;

const thisMonth = () => {
  const ist = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return { from: `${ist.slice(0, 8)}01`, to: ist };
};

/**
 * A report's screen read whole, page after page to its end, as the one answer a download gives:
 * every row, no next page.
 */
async function screenWhole<T extends { rows: unknown[]; nextCursor?: string | null }>(
  read: (cursor: string | undefined) => Promise<T>,
): Promise<T> {
  const first = await read(undefined);
  const rows = [...first.rows];
  let next = first.nextCursor ?? null;
  while (next !== null) {
    const page = await read(next);
    rows.push(...page.rows);
    next = page.nextCursor ?? null;
  }
  return { ...first, rows, ...('nextCursor' in first ? { nextCursor: null } : {}) };
}

function run(who: Principal, input: unknown) {
  return asPrincipal(who, (context) =>
    runCommand(exportInventoryReport, { context, audit, outbox }, input),
  );
}

/** How `inventory.report.export` refuses `who`: its code, reason, permission and stage. */
async function failure(who: Principal, input: unknown) {
  const error: unknown = await asPrincipal(who, (context) =>
    runCommand(exportInventoryReport, { context, audit, outbox }, input),
  ).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown; permission?: unknown } };
  return {
    code: e.code,
    reason: e.details?.reason,
    permission: e.details?.permission,
    stage: failureOf(error)?.stage,
  };
}

async function lastExport(who: Principal) {
  const [row] = await asMigrator(
    (m) => m<
      { after: Record<string, unknown>; aggregate_type: string; entity_id: number }[]
    >`select after_json as after, aggregate_type, entity_id from audit_logs
       where actor_principal_id = ${who.id} and command = 'inventory.report.export' and outcome = 'ok'
       order by created_at desc limit 1`,
  );
  return row;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [E]);
  manager = await createTestPrincipal('inventory_manager', [E]);
  d = await seedInventoryHome(E, exec, manager);
});

afterAll(async () => {
  await endInventoryHome(d, manager);
  await closeDb();
});

describe('inventory.report.export', () => {
  it('answers the screen’s rows and records the report, its filters and its row count', async () => {
    const filters = { hubId: d.hub, category: 'cable', binKind: 'storage' } as const;
    const screen = await asPrincipal(manager, (c) =>
      readStockOnHand(c, { entityId: E, ...filters, limit: 100 }),
    );
    const answer = await run(manager, { report: 'stock_on_hand', entityId: E, filters });
    expect(answer).toEqual(screen);
    const row = await lastExport(manager);
    expect(row?.aggregate_type).toBe('inventory_report_export');
    expect(row?.entity_id).toBe(E);
    expect(row?.after).toEqual({
      inventoryReport: 'stock_on_hand',
      hubId: d.hub,
      category: 'cable',
      binKind: 'storage',
      withValues: false,
      rowCount: screen.rows.length,
    });
  });

  it('carries values only with their grant, and never a value in the audit row or the log', async () => {
    const period = thisMonth();
    // The Executive's movements come with values; the audit row says so and holds none.
    const valued = await run(exec, {
      report: 'movements',
      entityId: E,
      filters: { ...period, reason: 'opening' },
    });
    expect('withValues' in valued && valued.withValues).toBe(true);
    const screen = await screenWhole((cursor) =>
      asPrincipal(exec, (c) =>
        readMovements(c, {
          entityId: E,
          ...period,
          reason: 'opening',
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      ),
    );
    expect(valued).toEqual(screen);
    const row = await lastExport(exec);
    expect(row?.after).toEqual({
      inventoryReport: 'movements',
      from: period.from,
      to: period.to,
      movementReason: 'opening',
      withValues: true,
      rowCount: valued.rows.length,
    });
    expect(withoutIds(row)).not.toContain('18000');

    // The General Manager's ageing and the Inventory Manager's (no cost grant) carry no value;
    // the Inventory Manager's purchase orders carry the supplier rates they read.
    const gm = await createTestPrincipal('general_manager', [E]);
    const logger = memoryLogger();
    const ageing = await executeCommand(
      gm,
      { entityIds: [E] },
      exportInventoryReport,
      { report: 'ageing', entityId: E, filters: {} },
      { drawnFor: undefined, logger },
    );
    expect('withValues' in ageing && ageing.withValues).toBe(false);
    expect(JSON.stringify(ageing)).not.toContain('"value"');
    expect(withoutIds(logger.entries)).not.toMatch(/value|18000|36000/);
    expect((await lastExport(gm))?.after).toEqual({
      inventoryReport: 'ageing',
      withValues: false,
      rowCount: ageing.rows.length,
    });
    const imAgeing = await run(manager, { report: 'ageing', entityId: E, filters: {} });
    expect(JSON.stringify(imAgeing)).not.toContain('"value"');
    const orders = await run(manager, {
      report: 'purchase_orders',
      entityId: E,
      filters: { ...period },
    });
    const screenOrders = await screenWhole((cursor) =>
      asPrincipal(manager, (c) =>
        readPurchaseOrderReport(c, {
          entityId: E,
          ...period,
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      ),
    );
    expect(orders).toEqual(screenOrders);
    expect('withValues' in orders && orders.withValues).toBe(true);
    expect((await lastExport(manager))?.after).toEqual({
      inventoryReport: 'purchase_orders',
      from: period.from,
      to: period.to,
      ordersView: 'vendors',
      withValues: true,
      rowCount: orders.rows.length,
    });
    // A list the home opens downloads as its screen reads it, with no period and no value.
    const waiting = await run(manager, {
      report: 'purchase_orders',
      entityId: E,
      filters: { view: 'awaiting_approval' },
    });
    expect(waiting).toEqual(
      await screenWhole((cursor) =>
        asPrincipal(manager, (c) =>
          readPurchaseOrderReport(c, {
            entityId: E,
            view: 'awaiting_approval',
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        ),
      ),
    );
    expect(waiting.rows.map((r) => ('id' in r ? r.id : ''))).toContain(d.orders[1]);
    expect((await lastExport(manager))?.after).toEqual({
      inventoryReport: 'purchase_orders',
      ordersView: 'awaiting_approval',
      withValues: false,
      rowCount: waiting.rows.length,
    });
    expect(
      await asPrincipal(gm, (c) => readStockAgeing(c, { entityId: E, limit: 1 })),
    ).toMatchObject({ withValues: false });
  });

  it('refuses a caller without reports.export or the stock grant, and an agent, at the guard', async () => {
    const input = { report: 'backorders', entityId: E, filters: {} };
    for (const who of [
      principalFor('store_manager', [E]),
      principalFor('field_engineer', [E]),
      principalFor('tele_caller_cc', [E]),
      // Reads reports and exports them, but reads no stock.
      principalFor('sales_team_lead', [E]),
      principalFor('agent:chief', [E]),
    ]) {
      expect(await failure(who, input), who.roleKey).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
  });

  it('refuses another company', async () => {
    expect(
      await failure(manager, { report: 'backorders', entityId: 2, filters: {} }),
    ).toMatchObject({ code: 'forbidden' });
    const elsewhere = principalFor('inventory_manager', [2], { id: manager.id });
    expect(
      await failure(elsewhere, { report: 'backorders', entityId: E, filters: {} }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('refuses a report of more than 10,000 rows rather than cut it short', async () => {
    // A year no other run uses, filled straight into the ledger as its owner and taken away after.
    const ids: string[] = [];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const rows = await tx<{ id: string }[]>`
          insert into stock_movements (id, entity_id, item_id, to_bin_id, qty, reason, batch_id, moved_at, moved_by)
          select app.uuid_v7(), ${E}, ${d.pipe}, ${d.otherBin}, 1, 'adjust_gain', ${newId()},
                 '2001-03-01T06:00:00Z'::timestamptz + g * interval '1 second', ${exec.id}
            from generate_series(1, ${INVENTORY_EXPORT_ROWS_MAX + 1}) g
          returning id`;
        ids.push(...rows.map((r) => r.id));
      }),
    );
    try {
      const input = {
        report: 'movements',
        entityId: E,
        filters: { from: '2001-03-01', to: '2001-03-31', reason: 'adjust_gain' },
      };
      expect(await failure(manager, input)).toMatchObject({
        code: 'validation_failed',
        reason: 'inventory_report_too_large',
      });
      // Per reason, the same month is one row.
      const reasons = await run(manager, {
        ...input,
        filters: { from: '2001-03-01', to: '2001-03-31' },
      });
      expect(reasons.rows).toEqual([
        { reason: 'adjust_gain', movements: INVENTORY_EXPORT_ROWS_MAX + 1, items: 1 },
      ]);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from stock_movements where id = any(${ids}::uuid[])`;
        }),
      );
    }
  });

  it('leaves the stock valuation to the report library, refused there without finance.cost.read', async () => {
    const input = { report: 'stock_valuation', entityId: E, filters: { asOf: '2031-01-31' } };
    const error: unknown = await asPrincipal(manager, (context) =>
      runCommand(exportReport, { context, audit, outbox }, input),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({
      code: 'forbidden',
      details: { permission: 'finance.cost.read' },
    });
    expect(failureOf(error)?.stage).toBe('guard');
    // This command has no valuation to give.
    expect(
      (await failure(exec, { report: 'stock_valuation', entityId: E, filters: {} })).code,
    ).toBe('validation_failed');
  });
});
