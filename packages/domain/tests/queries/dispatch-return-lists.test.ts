import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listDispatches } from '../../src/queries/inventory/dispatch';
import { listReturns } from '../../src/queries/inventory/returns';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

// The dispatch and return lists reach their oldest row (inventory finding 3 of the audit of
// 23-12-2026): a section that is work to do reads oldest first and says how many it holds, and
// every row comes once however many pages it takes. The rows are stamped years before any other
// row of the company, a few in one instant, and removed afterwards.

afterAll(closeDb);

const ENTITY = 4;
const ROWS = 120;
let manager: Principal;
let f: StockFixture;
const work = { draft: rowIds(), ready: rowIds(), in_transit: rowIds() };
const open = rowIds();
const cancelled = rowIds();

function rowIds(): string[] {
  return Array.from({ length: ROWS }, () => newId());
}

/** The n-th row's time: three rows share each minute. */
const at = (n: number) => new Date(Date.UTC(2002, 0, 1, 0, Math.floor(n / 3))).toISOString();

/** The rows in the order a list reading oldest first gives them. */
const oldestFirst = (ids: readonly string[]) =>
  ids
    .map((id, n) => ({ id, at: at(n) }))
    .sort((a, b) => (a.at === b.at ? (a.id < b.id ? -1 : 1) : a.at < b.at ? -1 : 1))
    .map((r) => r.id);

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [ENTITY]);
  f = await stockFixture(exec.id);
  const base = 700_000_000 + Math.floor(Math.random() * 90_000_000);
  let no = base;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Rows with only what the lists read: their keys to orders and movements are not checked.
      await tx`set local session_replication_role = replica`;
      for (const [state, ids] of Object.entries(work)) {
        const rows = ids.map((id, n) => ({
          id,
          entity_id: ENTITY,
          dispatch_no: (no += 1),
          kind: 'transfer',
          from_warehouse_id: f.hub,
          to_warehouse_id: f.otherHub,
          state,
          departed_at: state === 'in_transit' ? at(n) : null,
          created_by: exec.id,
          created_at: at(n),
        }));
        await tx`insert into dispatches ${tx(rows)}`;
      }
      for (const [state, ids] of [
        ['draft', open],
        ['cancelled', cancelled],
      ] as const) {
        const rows = ids.map((id, n) => ({
          id,
          entity_id: ENTITY,
          return_no: (no += 1),
          kind: 'customer',
          dispatch_id: work.draft[0] ?? newId(),
          warehouse_id: f.hub,
          state,
          reason: 'Oldest first',
          cancelled_at: state === 'cancelled' ? at(n) : null,
          cancel_reason: state === 'cancelled' ? 'Oldest first' : null,
          created_by: exec.id,
          created_at: at(n),
        }));
        await tx`insert into stock_returns ${tx(rows)}`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from stock_returns where id = any(${`{${[...open, ...cancelled].join(',')}}`}::uuid[])`;
      await tx`delete from dispatches where id = any(${`{${Object.values(work).flat().join(',')}}`}::uuid[])`;
    }),
  );
});

interface Page {
  items: { id: string }[];
  next: { createdAt: string; id: string } | null;
  waiting: number | null;
}

/** Every row of a list, page by page, with what each page said is waiting. */
async function readAll(read: (after: Page['next']) => Promise<Page>) {
  const ids: string[] = [];
  const waiting: (number | null)[] = [];
  let after: Page['next'] = null;
  do {
    const page: Page = await read(after);
    ids.push(...page.items.map((r) => r.id));
    waiting.push(page.waiting);
    after = page.next;
  } while (after !== null);
  return { ids, waiting };
}

describe('the lists of work reach their oldest row', () => {
  it.each([
    ['to_pick', 'draft'],
    ['ready', 'ready'],
    ['in_transit', 'in_transit'],
  ] as const)('dispatches %s: oldest first, each once, with how many wait', async (view, state) => {
    const all = await readAll((after) =>
      asPrincipal(manager, (ctx) =>
        listDispatches(ctx, {
          entityId: ENTITY,
          view,
          limit: 50,
          ...(after === null ? {} : { after }),
        }),
      ),
    );
    expect(all.ids.slice(0, ROWS)).toEqual(oldestFirst(work[state]));
    expect(new Set(all.ids).size).toBe(all.ids.length);
    // The first page counts the section; the next ones do not count again.
    expect(all.waiting[0]).toBe(all.ids.length);
    expect(all.waiting.slice(1).every((n) => n === null)).toBe(true);
  });

  it('the day’s deliveries are no work: newest first, not counted', async () => {
    const page = await asPrincipal(manager, (ctx) =>
      listDispatches(ctx, { entityId: ENTITY, view: 'delivered_today', limit: 50 }),
    );
    expect(page.waiting).toBeNull();
  });

  it('open returns: oldest first, each once, with how many are open, of the kind asked for', async () => {
    const read = (kind?: 'customer' | 'supplier') =>
      readAll((after) =>
        asPrincipal(manager, (ctx) =>
          listReturns(ctx, {
            entityId: ENTITY,
            view: 'open',
            limit: 50,
            ...(kind === undefined ? {} : { kind }),
            ...(after === null ? {} : { after }),
          }),
        ),
      );
    const all = await read();
    expect(all.ids.slice(0, ROWS)).toEqual(oldestFirst(open));
    expect(new Set(all.ids).size).toBe(all.ids.length);
    expect(all.waiting[0]).toBe(all.ids.length);
    const customers = await read('customer');
    expect(customers.waiting[0]).toBe(customers.ids.length);
    const suppliers = await read('supplier');
    expect(suppliers.waiting[0]).toBe(suppliers.ids.length);
    expect(customers.ids.length + suppliers.ids.length).toBe(all.ids.length);
  });

  it('cancelled returns stay newest first and are not counted, and the oldest is still reached', async () => {
    const all = await readAll((after) =>
      asPrincipal(manager, (ctx) =>
        listReturns(ctx, {
          entityId: ENTITY,
          view: 'cancelled',
          limit: 50,
          ...(after === null ? {} : { after }),
        }),
      ),
    );
    expect(all.ids.slice(-ROWS)).toEqual(oldestFirst(cancelled).reverse());
    expect(all.waiting.every((n) => n === null)).toBe(true);
  });

  it('answers nothing of another company', async () => {
    await expect(
      asPrincipal(manager, (ctx) => listDispatches(ctx, { entityId: 1, view: 'to_pick' })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(manager, (ctx) => listReturns(ctx, { entityId: 1, view: 'open' })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
