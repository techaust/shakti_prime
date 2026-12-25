import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listStockCounts } from '../../src/queries/inventory/counts';
import { listDispatches } from '../../src/queries/inventory/dispatch';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listClaimWork } from '../../src/queries/inventory/claim-work';
import { listReturnWork } from '../../src/queries/inventory/return-work';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

// G3's follow-up on Phase 3's keyset lists (docs/runs/phase3/g3-phase3-exit.md point 7): each
// list's cursor keeps its time to the microsecond, so two rows written in one transaction (the
// same `now()`, to the microsecond) on either side of a page's edge are neither lost nor repeated.
// H1's stock card and U2's order and receipt lists were mended before (cursor-time.ts); these are
// H3's counts, D2's dispatches, R2's returns and leftover stock and R3's warranty claims. The rows are stamped with a time
// whose microseconds a millisecond cursor drops, newer (or, for the lists that read oldest first,
// older) than any other row of the company, and removed afterwards.

afterAll(closeDb);

const ENTITY = 3;
// Newer than any row of the company: the first page holds these two rows alone.
const NEWEST = '2098-06-01T10:00:00.123456Z';
// Older than any other: the dispatches to pick, the open returns and the leftover stock read oldest
// first.
const OLDEST = '2001-06-01T10:00:00.654321Z';

let exec: Principal;
let f: StockFixture;
const counts = [newId(), newId()];
const dispatches = [newId(), newId()];
const returns = [newId(), newId()];
const lots = [newId(), newId()];
const claims = [newId(), newId()];

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  f = await stockFixture(exec.id);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Rows with only what the lists read: their keys to orders and movements are not checked.
      await tx`set local session_replication_role = replica`;
      const hubs = [f.hub, f.otherHub];
      for (const [i, id] of counts.entries()) {
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_at,
                                           started_by)
                 values (${id}, ${ENTITY}, ${hubs[i] ?? f.hub}, 'hub', 'open', ${NEWEST},
                         ${exec.id})`;
      }
      for (const id of dispatches) {
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id,
                                         to_warehouse_id, state, created_by, created_at)
                 values (${id}, ${ENTITY}, ${900_000_000 + Math.floor(Math.random() * 99_999_999)},
                         'transfer', ${f.hub}, ${f.otherHub}, 'draft', ${exec.id}, ${OLDEST})`;
      }
      for (const id of returns) {
        await tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id,
                                            warehouse_id, state, reason, created_by, created_at)
                 values (${id}, ${ENTITY}, ${900_000_000 + Math.floor(Math.random() * 99_999_999)},
                         'customer', ${dispatches[0] ?? newId()}, ${f.hub}, 'draft', 'G3 cursor',
                         ${exec.id},
                         ${OLDEST})`;
      }
      for (const id of lots) {
        await tx`insert into surplus_pool (id, entity_id, item_id, warehouse_id, bin_id, qty,
                                           source_kind, state, created_by, created_at)
                 values (${id}, ${ENTITY}, ${f.cable}, ${f.hub}, ${f.binA}, 1, 'count',
                         'available', ${exec.id}, ${OLDEST})`;
      }
      for (const [i, id] of claims.entries()) {
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault,
                                              state, created_by, created_at)
                 values (${id}, ${ENTITY}, ${`CUR-${id.slice(-10)}/${String(i + 1)}`}, ${newId()},
                         'G3 cursor', 'raised', ${exec.id}, ${OLDEST})`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from warranty_claims where id = any(${`{${claims.join(',')}}`}::uuid[])`;
      await tx`delete from surplus_pool where id = any(${`{${lots.join(',')}}`}::uuid[])`;
      await tx`delete from stock_returns where id = any(${`{${returns.join(',')}}`}::uuid[])`;
      await tx`delete from dispatches where id = any(${`{${dispatches.join(',')}}`}::uuid[])`;
      await tx`delete from stock_counts where id = any(${`{${counts.join(',')}}`}::uuid[])`;
    }),
  );
});

const as = <T>(read: Parameters<typeof asPrincipal<T>>[1]) =>
  asPrincipal({ ...exec, entityIds: [ENTITY] }, read);

/** The two rows, in the list's own order (by id, as both share the time). */
const inOrder = (ids: string[], newestFirst: boolean) =>
  [...ids].sort((a, b) => (a < b ? -1 : 1) * (newestFirst ? -1 : 1));

describe('Phase 3 keyset lists keep their cursor’s time to the microsecond (G3)', () => {
  it('H3’s counts list', async () => {
    const first = await as((ctx) => listStockCounts(ctx, { entityId: ENTITY, limit: 1 }));
    expect(first.items.map((c) => c.id)).toEqual(inOrder(counts, true).slice(0, 1));
    expect(first.nextCursor).not.toBeNull();
    const second = await as((ctx) =>
      listStockCounts(ctx, { entityId: ENTITY, limit: 1, cursor: first.nextCursor ?? '' }),
    );
    expect(second.items.map((c) => c.id)).toEqual(inOrder(counts, true).slice(1, 2));
  });

  it('D2’s dispatch list, to pick, oldest first', async () => {
    const first = await as((ctx) =>
      listDispatches(ctx, { entityId: ENTITY, view: 'to_pick', limit: 1 }),
    );
    expect(first.items.map((d) => d.id)).toEqual(inOrder(dispatches, false).slice(0, 1));
    expect(first.next?.createdAt).toBe(OLDEST);
    const second = await as((ctx) =>
      listDispatches(ctx, {
        entityId: ENTITY,
        view: 'to_pick',
        limit: 1,
        ...(first.next === null ? {} : { after: first.next }),
      }),
    );
    expect(second.items.map((d) => d.id)).toEqual(inOrder(dispatches, false).slice(1, 2));
  });

  interface ListPage {
    items: { id: string }[];
    nextCursor: string | null;
  }
  const lists = {
    'R2’s returns to do': [returns, listReturnWork, { view: 'to_do' }],
    'R2’s leftover stock': [lots, listLeftovers, {}],
    'R3’s claims with us': [claims, listClaimWork, { view: 'with_us' }],
  } as const;
  it.each(Object.entries(lists))('%s, oldest first', async (_, [ids, list, filter]) => {
    const page = (cursor?: string) =>
      as<ListPage>((ctx) => list(ctx, { entityId: ENTITY, limit: 1, ...filter, cursor }));
    const first = await page();
    expect(first.items.map((r) => r.id)).toEqual(inOrder([...ids], false).slice(0, 1));
    expect(first.nextCursor).not.toBeNull();
    const second = await page(first.nextCursor ?? '');
    expect(second.items.map((r) => r.id)).toEqual(inOrder([...ids], false).slice(1, 2));
  });
});
