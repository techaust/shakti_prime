import {
  CLAIM_FIGURE_STATES,
  CLAIM_VIEW_STATES,
  CLAIM_WORK_VIEWS,
  COUNT_FIGURE_STATES,
  INVENTORY_HOME_FIGURES,
  type InventoryHomeDto,
  type Principal,
  type PurchaseOrderReportView,
  type StockCountState,
  type WarrantyClaimState,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeQuery } from '../../src/command/execute';
import { memoryLogger } from '../../src/ports/logger';
import { listClaimWork } from '../../src/queries/inventory/claim-work';
import { listStockCounts } from '../../src/queries/inventory/counts';
import { listDispatches, listLapsingDispatches } from '../../src/queries/inventory/dispatch';
import { readInventoryHome } from '../../src/queries/inventory/home';
import {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../src/queries/inventory/reports';
import { searchSerials } from '../../src/queries/inventory/serial-search';
import { listRunningLow, listStockItems } from '../../src/queries/inventory/stock-lists';
import { listPurchaseOrders } from '../../src/queries/procurement/order-queries';
import { istCalendarDate } from '../../src/numbering/financial-year';
import {
  endInventoryHome,
  seedInventoryHome,
  serialNoOf,
  type InventoryHomeData,
} from '../fixtures/inventory-home-data';
import { everyPage } from '../stock/work-fixture';

// H4 (docs/runs/phase3/h4-inventory-home.md, the early check): each figure of the Inventory home
// equals the count of the list it opens, worked out by the list's own predicate under the
// viewer's own grants, for the Inventory Manager, the General Manager and the Executive, and for
// the Store Manager during a live count, whose figures and lists both leave the counted shelf
// out; no cost or supplier rate in any report for a role without its grant, on either pool; and
// serials found in ⌘K by their last characters, only where the serial page opens.

const E = 1;
let d: InventoryHomeData;
let exec: Principal;
let manager: Principal;
/** When the fixture's receipt was posted: the "today" and the days around it these tests read by. */
let receivedAt: Date;

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** A day far enough ahead that every item of the fixture has had no movement for 180 days. */
const LATER = new Date(Date.now() + 400 * 86_400_000);

/** Every key of a value, at any depth. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, v]) => [k, ...keysOf(v)]);
}

/** The tab of the claims list that holds a state, as `?state=` opens it. */
const claimViewOf = (state: WarrantyClaimState) =>
  CLAIM_WORK_VIEWS.find((view) =>
    (CLAIM_VIEW_STATES[view] as readonly WarrantyClaimState[]).includes(state),
  );

const VALUE_KEYS = ['value', 'valueIn', 'valueOut', 'ordered', 'received', 'unitCost', 'amount'];

/** Pages through a list to its end, counting its rows. */
async function countPages<T extends { nextCursor: string | null }>(
  read: (cursor: string | undefined) => Promise<T>,
  rowsOf: (page: T) => readonly unknown[],
): Promise<number> {
  let n = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await read(cursor);
    n += rowsOf(page).length;
    if (page.nextCursor === null) return n;
    cursor = page.nextCursor;
  }
}

/** Pages through a list to the row wanted; undefined when no page holds it. */
async function findRow<T extends { nextCursor: string | null }, R>(
  read: (cursor: string | undefined) => Promise<T>,
  rowsOf: (page: T) => readonly R[],
  wanted: (row: R) => boolean,
): Promise<R | undefined> {
  let cursor: string | undefined;
  for (;;) {
    const page = await read(cursor);
    const row = rowsOf(page).find(wanted);
    if (row !== undefined || page.nextCursor === null) return row;
    cursor = page.nextCursor;
  }
}

/**
 * The rows of the list each figure opens (`figureHref` in `apps/web/src/screens/inventory-home.ts`,
 * with the same filters), paged to its end and read as the viewer, in one transaction.
 */
async function listCounts(ctx: Ctx, now: Date): Promise<InventoryHomeDto['figures']> {
  const dispatchCount = async (view: 'to_pick' | 'ready') => {
    let n = 0;
    let after: { createdAt: string; id: string } | undefined;
    for (;;) {
      const page = await listDispatches(
        ctx,
        { entityId: E, view, limit: 100, ...(after === undefined ? {} : { after }) },
        now,
      );
      n += page.items.length;
      if (page.next === null) return n;
      after = page.next;
    }
  };
  const orders = (view: PurchaseOrderReportView) =>
    countPages(
      (c) =>
        readPurchaseOrderReport(
          ctx,
          { entityId: E, view, limit: 100, ...(c === undefined ? {} : { cursor: c }) },
          now,
        ),
      (p) => p.rows,
    );
  const counts = (state: StockCountState) =>
    countPages(
      (c) =>
        listStockCounts(ctx, {
          entityId: E,
          state,
          limit: 100,
          ...(c === undefined ? {} : { cursor: c }),
        }),
      (p) => p.items,
    );
  const claims = (state: WarrantyClaimState) =>
    countPages(
      (c) =>
        listClaimWork(ctx, {
          entityId: E,
          view: claimViewOf(state),
          state,
          limit: 100,
          ...(c === undefined ? {} : { cursor: c }),
        }),
      (p) => p.items,
    );
  // Stock health opens the Stock list: Running low, and All items narrowed.
  const stock = (only: 'to_put_away' | 'no_movement' | 'in_quarantine') =>
    countPages(
      (c) =>
        listStockItems(
          ctx,
          { entityId: E, only, limit: 50, ...(c === undefined ? {} : { cursor: c }) },
          now,
        ),
      (p) => p.items,
    );
  return {
    toPick: await dispatchCount('to_pick'),
    ready: await dispatchCount('ready'),
    ewayLapsing: (await listLapsingDispatches(ctx, { entityId: E }, now)).length,
    reorderAlerts: await orders('reorder_alerts'),
    awaitingApproval: await orders('awaiting_approval'),
    overdueOrders: await orders('overdue'),
    receiptsToday: await orders('received_today'),
    toPutAway: await stock('to_put_away'),
    countsOpen: await counts(COUNT_FIGURE_STATES.countsOpen),
    countsCounting: await counts(COUNT_FIGURE_STATES.countsCounting),
    countsInReview: await counts(COUNT_FIGURE_STATES.countsInReview),
    claimsRaised: await claims(CLAIM_FIGURE_STATES.claimsRaised),
    claimsSerialIdentified: await claims(CLAIM_FIGURE_STATES.claimsSerialIdentified),
    claimsReplacementIssued: await claims(CLAIM_FIGURE_STATES.claimsReplacementIssued),
    supplierClaims: await claims(CLAIM_FIGURE_STATES.supplierClaims),
    belowReorder: await countPages(
      (c) =>
        listRunningLow(ctx, { entityId: E, limit: 50, ...(c === undefined ? {} : { cursor: c }) }),
      (p) => p.items,
    ),
    noMovement: await stock('no_movement'),
    inQuarantine: await stock('in_quarantine'),
  };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  d = await seedInventoryHome(E, exec, manager);
  const [receipt] = await asMigrator(
    (m) => m<{ at: Date }[]>`
      select received_at as at from goods_receipts where grn_no = ${`H${d.tag}/GRN/1`}`,
  );
  if (receipt === undefined) throw new Error('the fixture posted no receipt');
  receivedAt = receipt.at;
});

afterAll(async () => {
  await endInventoryHome(d, manager);
  await closeDb();
});

describe('the Inventory home', () => {
  it('counts each list by its own predicate, as the Inventory Manager, the GM and the Executive', async () => {
    for (const who of [
      manager,
      await createTestPrincipal('general_manager', [E]),
      { ...exec, entityIds: [E] },
    ]) {
      for (const now of [receivedAt, LATER]) {
        const { home, lists } = await asPrincipal(who, async (ctx) => ({
          home: await readInventoryHome(
            ctx,
            { entityId: E, figures: [...INVENTORY_HOME_FIGURES] },
            now,
          ),
          lists: await listCounts(ctx, now),
        }));
        expect(home.figures, `${who.roleKey} at ${now.toISOString()}`).toEqual(lists);
        // The fixture's own rows are among them.
        expect(home.figures.toPick).toBeGreaterThanOrEqual(1);
        expect(home.figures.ready).toBeGreaterThanOrEqual(1);
        expect(home.figures.ewayLapsing).toBeGreaterThanOrEqual(1);
        expect(home.figures.reorderAlerts).toBeGreaterThanOrEqual(1);
        expect(home.figures.awaitingApproval).toBeGreaterThanOrEqual(1);
        expect(home.figures.overdueOrders).toBeGreaterThanOrEqual(1);
        expect(home.figures.receiptsToday).toBeGreaterThanOrEqual(now === LATER ? 0 : 1);
        expect(home.figures.countsOpen).toBeGreaterThanOrEqual(1);
        expect(home.figures.claimsRaised).toBeGreaterThanOrEqual(1);
        expect(home.figures.supplierClaims).toBeGreaterThanOrEqual(1);
        expect(home.figures.belowReorder).toBeGreaterThanOrEqual(1);
        expect(home.figures.inQuarantine).toBeGreaterThanOrEqual(1);
        if (now === LATER) expect(home.figures.noMovement).toBeGreaterThanOrEqual(3);
        expect(home.hiddenByCount).toBe(false);
      }
    }
  });

  it('opens lists holding the fixture’s own rows, each in the one list its figure opens', async () => {
    const [reorderDraft, draft, overdue] = d.orders;
    // Pages to its end: the slot's database may hold more than a page of earlier runs' drafts.
    const allOf = async (v: PurchaseOrderReportView) => {
      const ids: string[] = [];
      let cursor: string | undefined;
      for (;;) {
        const page = await asPrincipal(manager, (ctx) =>
          readPurchaseOrderReport(ctx, {
            entityId: E,
            view: v,
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        );
        ids.push(...page.rows.map((row) => ('id' in row ? row.id : '')));
        if (page.nextCursor === null) return ids;
        cursor = page.nextCursor;
      }
    };
    const alerts = await allOf('reorder_alerts');
    const waiting = await allOf('awaiting_approval');
    expect(alerts).toContain(reorderDraft);
    expect(alerts).not.toContain(draft);
    expect(waiting).toContain(draft);
    expect(waiting).not.toContain(reorderDraft);
    expect(await allOf('overdue')).toContain(overdue);
    const today = await asPrincipal(manager, (ctx) =>
      readPurchaseOrderReport(ctx, { entityId: E, view: 'received_today', limit: 100 }, receivedAt),
    );
    expect(today.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          grnNo: `H${d.tag}/GRN/1`,
          purchaseOrderId: overdue,
          poNo: `H${d.tag}/PO/3`,
          state: 'posted',
          lines: 1,
        }),
      ]),
    );
    // U2's orders list puts the same reorder alerts on top, by the same fragment.
    const u2 = await asPrincipal(manager, (ctx) =>
      listPurchaseOrders(ctx, { entityId: E, state: 'draft', limit: 1 }),
    );
    expect(u2.reorderAlerts.map((o) => o.id)).toEqual(alerts.slice(0, 20));
    // Each claim and count in the one state list its figure opens.
    const claimIds = async (state: WarrantyClaimState) =>
      (
        await everyPage((cursor) =>
          asPrincipal(manager, (ctx) =>
            listClaimWork(ctx, {
              entityId: E,
              view: claimViewOf(state),
              state,
              limit: 100,
              cursor,
            }),
          ),
        )
      ).map((c) => c.id);
    expect(await claimIds(CLAIM_FIGURE_STATES.claimsRaised)).toContain(d.claims[0]);
    expect(await claimIds(CLAIM_FIGURE_STATES.supplierClaims)).toContain(d.claims[1]);
    const countIds = await asPrincipal(manager, (ctx) =>
      listStockCounts(ctx, { entityId: E, state: COUNT_FIGURE_STATES.countsOpen, limit: 100 }),
    );
    expect(countIds.items.map((c) => c.id)).toContain(d.count);
  });

  it('agrees with the lists for the Store Manager during a live count, counted shelf left out', async () => {
    const store = await createTestPrincipal('store_manager', [E]);
    const { home, lists } = await asPrincipal(store, async (ctx) => ({
      home: await readInventoryHome(
        ctx,
        { entityId: E, figures: [...INVENTORY_HOME_FIGURES] },
        LATER,
      ),
      lists: await listCounts(ctx, LATER),
    }));
    expect(home.figures).toEqual(lists);
    expect(home.hiddenByCount).toBe(true);
    // The cable's stock at the hub: 15 in storage for the manager, 5 for the counter (bin A is
    // counted); the pump's serial in bin A is not the counter's to see.
    const cableAt = (who: Principal) =>
      asPrincipal(who, (ctx) => readStockOnHand(ctx, { entityId: E, hubId: d.hub })).then((r) =>
        r.rows.filter((row) => row.itemId === d.cable).map((row) => [row.onHand, row.free]),
      );
    expect(await cableAt(manager)).toEqual([['17.000', '15.000']]);
    expect(await cableAt(store)).toEqual([['7.000', '5.000']]);
  });

  it('answers only the figures asked for, never a value, and refuses without the grant', async () => {
    const home = await asPrincipal(manager, (ctx) =>
      readInventoryHome(ctx, { entityId: E, figures: ['toPick', 'belowReorder'] }),
    );
    expect(Object.keys(home.figures).sort()).toEqual(['belowReorder', 'toPick']);
    expect(keysOf(home).filter((k) => VALUE_KEYS.includes(k))).toEqual([]);
    for (const who of [principalFor('field_engineer', [E]), principalFor('tele_caller_cc', [E])]) {
      await expect(
        asPrincipal(who, (ctx) => readInventoryHome(ctx, { entityId: E, figures: ['toPick'] })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      asPrincipal(manager, (ctx) => readInventoryHome(ctx, { entityId: 2, figures: ['toPick'] })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the stock reports', () => {
  /** The day before the fixture was made to the day after, wherever the month ends. */
  const aroundIt = () => ({
    from: istCalendarDate(new Date(receivedAt.getTime() - 86_400_000)),
    to: istCalendarDate(new Date(receivedAt.getTime() + 86_400_000)),
  });

  /** Each report as `who` reads it, on one pool, every shape the report has. */
  async function everyReport(who: Principal, pool: 'reader' | 'app_user') {
    const logger = memoryLogger();
    const read = <T>(name: string, fn: (ctx: Ctx) => Promise<T>) =>
      executeQuery({ ...who, entityIds: [E] }, {}, fn, { name, pool, logger });
    const answers = [
      await read('onHand', (c) => readStockOnHand(c, { entityId: E, hubId: d.hub })),
      await read('below', (c) => readStockOnHand(c, { entityId: E, belowReorder: true })),
      await read('reasons', (c) => readMovements(c, { entityId: E, ...aroundIt() })),
      await read('opening', (c) =>
        readMovements(c, { entityId: E, ...aroundIt(), reason: 'opening' }),
      ),
      await read('ageing', (c) => readStockAgeing(c, { entityId: E })),
      await read('backorders', (c) => readBackorders(c, { entityId: E })),
      await read('vendors', (c) =>
        readPurchaseOrderReport(c, { entityId: E, from: '2020-01-01', to: '2020-12-31' }),
      ),
      await read('vendorsNow', (c) => readPurchaseOrderReport(c, { entityId: E, ...aroundIt() })),
      await read('overdue', (c) => readPurchaseOrderReport(c, { entityId: E, view: 'overdue' })),
    ];
    return { answers, logger };
  }

  it('answers no cost and no supplier rate to a role without the grant, on either pool', async () => {
    for (const pool of ['reader', 'app_user'] as const) {
      for (const role of ['general_manager', 'store_manager', 'project_manager'] as const) {
        const { answers, logger } = await everyReport(principalFor(role, [E]), pool);
        expect(
          keysOf(answers).filter((k) => VALUE_KEYS.includes(k)),
          `${role} on ${pool}`,
        ).toEqual([]);
        expect(answers.every((a) => !('withValues' in a) || !a.withValues)).toBe(true);
        expect(keysOf(logger.entries).filter((k) => VALUE_KEYS.includes(k))).toEqual([]);
      }
      // The Inventory Manager reads supplier rates, never costs.
      const im = await everyReport(manager, pool);
      const imKeys = keysOf(im.answers);
      expect(imKeys).toEqual(expect.arrayContaining(['ordered', 'received']));
      expect(imKeys.filter((k) => ['value', 'valueIn', 'valueOut'].includes(k))).toEqual([]);
      // The Executive reads both.
      const ex = await everyReport(exec, pool);
      expect(keysOf(ex.answers)).toEqual(
        expect.arrayContaining(['value', 'valueIn', 'valueOut', 'ordered', 'received']),
      );
    }
  });

  it('values the fixture at its own costs and rates for a holder of both grants', async () => {
    const reasons = await asPrincipal({ ...exec, entityIds: [E] }, (c) =>
      readMovements(c, { entityId: E, ...aroundIt() }),
    );
    expect(reasons.withValues).toBe(true);
    // Both lists are read on to the fixture's own row: the longest without movement comes first and
    // the suppliers are by name, so other suites' and earlier runs' rows may fill the first page.
    const pump = await findRow(
      (cursor) =>
        asPrincipal({ ...exec, entityIds: [E] }, (c) =>
          readStockAgeing(c, {
            entityId: E,
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        ),
      (page) => page.rows,
      (r) => r.itemId === d.pump,
    );
    expect(pump).toMatchObject({ onHand: '2.000', hubCodes: [`IH${d.tag}`], noMovement: false });
    expect(pump !== undefined && 'value' in pump ? pump.value : undefined).toBe('36000.00');
    const row = await findRow(
      (cursor) =>
        asPrincipal(manager, (c) =>
          readPurchaseOrderReport(c, {
            entityId: E,
            ...aroundIt(),
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        ),
      (page) => [...page.rows],
      (r) => 'vendorId' in r && r.vendorId === d.vendor,
    );
    expect(row).toMatchObject({
      orders: 1,
      lines: 1,
      linesReceived: 0,
      linesPart: 1,
      linesOpen: 0,
      overdue: 1,
      ordered: '2075.00',
      received: '830.00',
    });
  });

  it('refuses a period longer than a year, and a reader without the stock grant', async () => {
    await expect(
      asPrincipal(manager, (c) =>
        readMovements(c, { entityId: E, from: '2025-01-01', to: '2026-01-02' }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'report_period_too_long' } });
    await expect(
      asPrincipal(principalFor('field_engineer', [E]), (c) => readStockOnHand(c, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('serials in ⌘K', () => {
  const tail = (n: 1 | 2) => serialNoOf(d.tag, n).slice(-6);

  it('finds a serial by its last characters, the exact number first, with no customer', async () => {
    const hits = await asPrincipal(manager, (c) => searchSerials(c, { q: tail(2) }));
    expect(hits.map((h) => h.id)).toContain(d.serials[1]);
    const hit = hits.find((h) => h.id === d.serials[1]);
    expect(hit).toEqual({
      id: d.serials[1],
      entityId: E,
      serialNo: serialNoOf(d.tag, 2),
      sku: `HP-${d.tag}`,
      itemName: `Home pump ${d.tag}`,
      state: 'in_stock',
    });
    const exact = await asPrincipal(manager, (c) =>
      searchSerials(c, { q: serialNoOf(d.tag, 1).toLowerCase() }),
    );
    expect(exact[0]?.id).toBe(d.serials[0]);
    // `%` and `_` match themselves, not everything.
    expect(await asPrincipal(manager, (c) => searchSerials(c, { q: '%%' }))).toEqual([]);
  });

  it('searches only the caller’s companies and only for whoever opens the serial page', async () => {
    const elsewhere = { ...exec, entityIds: [2] };
    expect(await asPrincipal(elsewhere, (c) => searchSerials(c, { q: tail(2) }))).toEqual([]);
    for (const role of ['field_engineer', 'tele_caller_lc', 'sales_team_lead'] as const) {
      await expect(
        asPrincipal(principalFor(role, [E]), (c) => searchSerials(c, { q: tail(2) })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('finds nothing a live count hides from a counter', async () => {
    const store = principalFor('store_manager', [E]);
    const ids = async (n: 1 | 2) =>
      (await asPrincipal(store, (c) => searchSerials(c, { q: tail(n) }))).map((h) => h.id);
    expect(await ids(1)).not.toContain(d.serials[0]);
    expect(await ids(2)).toContain(d.serials[1]);
  });
});
