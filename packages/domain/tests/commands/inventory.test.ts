import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import {
  archiveBin,
  archiveHub,
  createBin,
  createHub,
  updateBin,
  updateHub,
} from '../../src/commands/inventory/hubs';
import { adjustStock, reverseStock, transferStock } from '../../src/commands/inventory/stock';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import { listStockBalances } from '../../src/queries/inventory/stock';
import { expectUntold, readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import {
  onHand,
  removeHubAtEnd,
  serialOf,
  stockFixture,
  type StockFixture,
} from '../stock/stock-fixture';
import { expectHeldToPage } from '../held-to-page';
import { readHub } from '../../src/queries/inventory/hubs';

afterAll(closeDb);

/**
 * H1's commands (docs/03-roadmap-appendix/phase3.md §6.2): hubs and bins for the Executive alone,
 * stock moved by hand with its grant in the caller's company, each audited and announced with
 * ids and quantities, never a cost.
 */

let exec: Principal;
let manager: Principal;
let f: StockFixture;
const tag = testTag(6).toUpperCase();
let seq = 0;
const code = (prefix: string) => `${prefix}${tag}${String((seq += 1))}`;

/**
 * Has a hub this file made removed at its end: about 130 a run, and a transit hub holds a bin for
 * every pair of them. Kept apart from `run()`, which would otherwise name `createHub` for every
 * case that calls it, and `refusal-coverage.test.ts` reads the commands a case names there.
 */
function removeIfHub(command: AnyCommand, answer: unknown): void {
  if (command === createHub) removeHubAtEnd((answer as { id: string }).id);
}

async function run<T = Record<string, unknown>>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  entityIds?: readonly number[],
): Promise<T> {
  const who = entityIds === undefined ? principal : { ...principal, entityIds: [...entityIds] };
  const answer: unknown = await asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
  removeIfHub(command, answer);
  return answer as T;
}

interface HubOut {
  id: string;
  code: string;
  kind: string;
  bins: { id: string; code: string; kind: string; pairHubIds: [string, string] | null }[];
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [1]);
  f = await stockFixture(exec.id);
});

/** A new godown, as the form sends it. */
const godown = () => ({
  code: code('G'),
  name: 'Jaipur godown',
  kind: 'godown',
  address: 'Plot 4, Sitapura',
  stateCode: '08',
  pinCode: '302022',
});

describe('inventory.hub.* and inventory.bin.*', () => {
  it('are refused to every role without inventory.stock.adjust for every company', async () => {
    for (const roleKey of ['inventory_manager', 'general_manager', 'accounts'] as const) {
      const who = await createTestPrincipal(roleKey, [1]);
      await expect(run(who, createHub, godown()), roleKey).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(run(principalFor('agent:chief', [1]), createHub, godown())).rejects.toMatchObject({
      code: 'forbidden',
    });
    // Every hub and bin command, for the Inventory Manager, whose grant is for one company.
    const hubId = newId();
    const binId = newId();
    const inputs: [AnyCommand, unknown][] = [
      [updateHub, { hubId, code: code('U'), name: 'Hub', stateCode: '08', pinCode: '302022' }],
      [archiveHub, { hubId }],
      [createBin, { hubId, code: 'A-1', kind: 'storage' }],
      [updateBin, { binId, code: 'A-2' }],
      [archiveBin, { binId }],
    ];
    for (const [command, input] of inputs) {
      await expect(run(manager, command, input), command.name).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('are refused to an Executive acting for fewer than every company, who holds the grant everywhere', async () => {
    const hub = await run<HubOut>(exec, createHub, godown());
    const bin = await run<{ id: string }>(exec, createBin, {
      hubId: hub.id,
      code: 'N-01',
      kind: 'storage',
    });
    const site = { code: hub.code, name: 'Renamed', stateCode: '08', pinCode: '302022' };
    const inputs: [AnyCommand, unknown][] = [
      [createHub, godown()],
      [updateHub, { hubId: hub.id, ...site }],
      [archiveHub, { hubId: hub.id }],
      [createBin, { hubId: hub.id, code: 'N-02', kind: 'storage' }],
      [updateBin, { binId: bin.id, code: 'N-03' }],
      [archiveBin, { binId: bin.id }],
    ];
    for (const who of [
      { ...exec, entityIds: [2] },
      { ...exec, entityIds: [1, 2, 3] },
    ]) {
      for (const [command, input] of inputs) {
        await expect(run(who, command, input), command.name).rejects.toMatchObject({
          code: 'forbidden',
          details: { reason: 'hub_needs_all_companies' },
        });
      }
    }
    const [left] = await asMigrator(
      (m) => m<{ name: string; archived: boolean; bins: string[] }[]>`
        select w.name, w.archived_at is not null as archived,
               array(select b.code from bins b
                      where b.warehouse_id = w.id and b.archived_at is null order by b.code) as bins
          from warehouses w where w.id = ${hub.id}`,
    );
    expect(left).toEqual({
      name: 'Jaipur godown',
      archived: false,
      bins: ['DISPATCH', 'N-01', 'RECEIVING'],
    });
  });

  it('make a godown with its receiving and dispatch bins, audited for no one company', async () => {
    const recorded = memoryAuditSink();
    const input = godown();
    const hub = (await asPrincipal(exec, (context) =>
      runCommand(createHub, { context, audit: recorded, outbox: memoryOutboxSink() }, input),
    )) as HubOut;
    removeHubAtEnd(hub.id);
    expect(hub).toMatchObject({ code: input.code, kind: 'godown' });
    expect(hub.bins.map((b) => b.kind).sort()).toEqual(['dispatch', 'receiving']);
    expect(recorded.records.every((r) => r.entityId === null)).toBe(true);
    // A code is a hub's, in any case.
    await expect(
      run(exec, createHub, { ...godown(), code: input.code.toLowerCase() }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'hub_code_taken' } });
    // A godown has its state and PIN code.
    await expect(
      run(exec, createHub, { ...godown(), stateCode: null, pinCode: null }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('give the transit hub one bin per pair, and a later hub its pairs', async () => {
    const a = await run<HubOut>(exec, createHub, godown());
    const transit = await run<HubOut>(exec, createHub, {
      code: code('T'),
      name: 'Between the sites',
      kind: 'transit',
    });
    expect(transit.bins.length).toBeGreaterThan(0);
    expect(transit.bins.every((b) => b.kind === 'transit' && b.pairHubIds !== null)).toBe(true);
    expect(transit.bins.some((b) => b.pairHubIds?.includes(a.id))).toBe(true);
    const later = await run<HubOut>(exec, createHub, godown());
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from bins
         where warehouse_id = ${transit.id}
           and (pair_a_warehouse_id = ${later.id} or pair_b_warehouse_id = ${later.id})`,
    );
    expect(row?.n).toBeGreaterThan(0);
  });

  it('give a transit hub more bins than one statement can carry, each audited', async () => {
    // 140 godowns and factories in use make 9,730 pairs: past Postgres's 65,534 values in one
    // statement for the bins (7 values a row) and for their audit rows (16 values a row).
    const sites = 140;
    const live = async () => {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from warehouses
           where kind <> 'transit' and archived_at is null`,
      );
      return row?.n ?? 0;
    };
    for (let n = await live(); n < sites; n += 1) await run<HubOut>(exec, createHub, godown());
    const n = await live();
    const transit = await run<HubOut>(exec, createHub, {
      code: code('T'),
      name: 'Between the sites',
      kind: 'transit',
    });
    try {
      const pairs = (n * (n - 1)) / 2;
      expect(transit.bins).toHaveLength(pairs);
      expect(new Set(transit.bins.map((b) => b.pairHubIds?.join())).size).toBe(pairs);
      const [audited] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from audit_logs a
            join bins b on b.id::text = a.aggregate_id
           where b.warehouse_id = ${transit.id}
             and a.aggregate_type = 'bin'
             and a.command = 'inventory.hub.create'
             and a.outcome = 'ok'`,
      );
      expect(audited?.n).toBe(pairs);
    } finally {
      // Out of use, so the hubs later runs make do not each add a bin to it.
      await run(exec, archiveHub, { hubId: transit.id });
    }
  }, 300_000);

  it('give two pairs whose codes join to the same text two transit bin codes (review probe C)', async () => {
    const [live] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from warehouses where kind = 'transit' and archived_at is null limit 1`,
    );
    const transitId =
      live?.id ??
      (
        await run<HubOut>(exec, createHub, {
          code: code('T'),
          name: 'Between the sites',
          kind: 'transit',
        })
      ).id;
    // `P` with `Q-R` and `P-Q` with `R` both join to `P-Q-R`.
    const [p, q, r] = [`P${tag}`, `Q${tag}`, `R${tag}`];
    const site = (hubCode: string) => run<HubOut>(exec, createHub, { ...godown(), code: hubCode });
    const hubP = await site(p);
    const hubQR = await site(`${q}-${r}`);
    const hubPQ = await site(`${p}-${q}`);
    const hubR = await site(r);
    const codeOf = async (a: string, b: string) => {
      const [row] = await asMigrator(
        (m) => m<{ code: string }[]>`
          select code from bins where warehouse_id = ${transitId}
             and pair_a_warehouse_id = least(${a}::uuid, ${b}::uuid)
             and pair_b_warehouse_id = greatest(${a}::uuid, ${b}::uuid)`,
      );
      return row?.code;
    };
    expect(await codeOf(hubP.id, hubQR.id)).toBe(`${p}-${q}-${r}`);
    expect(await codeOf(hubPQ.id, hubR.id)).toBe(`${p}-${q}-${r}-2`);
  });

  it('update, add, rename, archive and keep the bins a hub needs', async () => {
    const hub = await run<HubOut>(exec, createHub, godown());
    const updated = await run<HubOut>(exec, updateHub, {
      hubId: hub.id,
      code: hub.code,
      name: 'Jaipur main godown',
      address: null,
      stateCode: '08',
      pinCode: '302022',
    });
    expect(updated).toMatchObject({ id: hub.id });
    const bin = await run<{ id: string; kind: string }>(exec, createBin, {
      hubId: hub.id,
      code: 'A-01',
      kind: 'storage',
    });
    await expect(
      run(exec, createBin, { hubId: hub.id, code: 'a-01', kind: 'storage' }),
    ).rejects.toMatchObject({ details: { reason: 'bin_code_taken' } });
    const quarantine = await run<{ kind: string }>(exec, updateBin, {
      binId: bin.id,
      code: 'Q-01',
      kind: 'quarantine',
    });
    expect(quarantine.kind).toBe('quarantine');
    const receiving = hub.bins.find((b) => b.kind === 'receiving');
    await expect(run(exec, archiveBin, { binId: receiving?.id })).rejects.toMatchObject({
      details: { reason: 'bin_required' },
    });
    await expect(
      run(exec, updateBin, { binId: receiving?.id, code: 'RECEIVING', kind: 'storage' }),
    ).rejects.toMatchObject({ details: { reason: 'bin_kind_fixed' } });
    await run(exec, archiveBin, { binId: bin.id });
    const archived = await run<{ archivedAt: string | null }>(exec, archiveHub, { hubId: hub.id });
    expect(archived.archivedAt).not.toBeNull();
    await expect(
      run(exec, createBin, { hubId: hub.id, code: 'B-01', kind: 'storage' }),
    ).rejects.toMatchObject({ details: { reason: 'bin_hub_unavailable' } });
  });

  it('never archive a hub or bin that holds stock of any company', async () => {
    const hub = await run<HubOut>(exec, createHub, godown());
    const bin = await run<{ id: string }>(exec, createBin, {
      hubId: hub.id,
      code: 'S-01',
      kind: 'storage',
    });
    await run(
      exec,
      adjustStock,
      {
        entityId: 3,
        itemId: f.cable,
        binId: bin.id,
        adjustment: 'gain',
        qty: '2',
        note: 'found on the shelf',
      },
      [3],
    );
    await expect(run(exec, archiveBin, { binId: bin.id })).rejects.toMatchObject({
      details: { reason: 'bin_holds_stock' },
    });
    await expect(run(exec, archiveHub, { hubId: hub.id })).rejects.toMatchObject({
      details: { reason: 'hub_holds_stock' },
    });
  });
});

describe('inventory.stock.adjust', () => {
  const gain = (qty: string) => ({
    entityId: 1,
    itemId: f.cable,
    binId: f.binA,
    adjustment: 'gain',
    qty,
    note: 'Found in the yard',
  });

  it('is refused without inventory.stock.adjust, and in another company', async () => {
    for (const roleKey of ['general_manager', 'store_manager', 'accounts'] as const) {
      await expect(run(principalFor(roleKey, [1]), adjustStock, gain('1'))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(
      run(principalFor('agent:sizing', [1]), adjustStock, gain('1')),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(manager, adjustStock, { ...gain('1'), entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('posts a gain and a loss with their reason, audited and announced without a cost', async () => {
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const before = Number(await onHand(1, f.binA, f.cable));
    const out = await asPrincipal(manager, (context) =>
      runCommand(adjustStock, { context, audit: recorded, outbox: emitted }, gain('5.5')),
    );
    expect(out.movementIds).toHaveLength(1);
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(before + 5.5);
    expect(recorded.records[0]).toMatchObject({
      command: 'inventory.stock.adjust',
      after: { stockReason: 'adjust_gain', quantity: 5.5, adjustNote: 'Found in the yard' },
    });
    const [event] = emitted.records;
    expect(event).toMatchObject({
      type: 'inventory.stock.moved',
      entityId: 1,
      payload: {
        count: 1,
        movements: [{ itemId: f.cable, toBinId: f.binA, qty: '5.500', reason: 'adjust_gain' }],
      },
    });
    expect(JSON.stringify(event)).not.toMatch(/cost/i);
    const [note] = await asMigrator(
      (m) =>
        m<
          { note: string }[]
        >`select note from stock_movements where id = ${out.movementIds[0] ?? ''}`,
    );
    expect(note?.note).toBe('Found in the yard');
    await run(manager, adjustStock, { ...gain('0.5'), adjustment: 'damage', note: 'Rat bite' });
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(before + 5);
  });

  it('takes no part of a piece, and a part of what is measured', async () => {
    const bolt = newId();
    await asMigrator(
      (m) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
        values (${bolt}, ${`AB-${f.tag}`}, ${`Bolt ${f.tag}`}, 'other', '7318', 'nos', false)`,
    );
    const cable = Number(await onHand(1, f.binA, f.cable));
    const found = { entityId: 1, binId: f.binA, adjustment: 'gain', note: 'Found in the bin' };
    const refused = {
      code: 'validation_failed',
      details: { reason: 'stock_qty_whole', field: 'qty' },
    };
    await expect(
      run(exec, adjustStock, { ...found, itemId: bolt, qty: '1.5' }),
    ).rejects.toMatchObject(refused);
    await run(exec, adjustStock, { ...found, itemId: bolt, qty: '3' });
    await expect(
      run(exec, transferStock, {
        entityId: 1,
        itemId: bolt,
        fromBinId: f.binA,
        toBinId: f.binB,
        qty: '0.5',
      }),
    ).rejects.toMatchObject(refused);
    await run(exec, adjustStock, { ...found, itemId: f.cable, qty: '1.5' });
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(cable + 1.5);
    expect(await onHand(1, f.binA, bolt)).toBe('3.000');
  });

  it('names serials for a tracked item, and fires each through the serial machine', async () => {
    const serialNos = [`AD-${tag}-1`, `AD-${tag}-2`];
    await expect(run(manager, adjustStock, { ...gain('1'), itemId: f.pump })).rejects.toMatchObject(
      { details: { reason: 'stock_serial_required' } },
    );
    await run(manager, adjustStock, { ...gain('1'), qty: undefined, itemId: f.pump, serialNos });
    expect(await serialOf(f.pump, serialNos[0] ?? '')).toMatchObject({ state: 'in_stock' });
    await expect(
      run(manager, adjustStock, { ...gain('1'), qty: undefined, itemId: f.pump, serialNos }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'stock_serial_exists' } });
    // Lost from a bin it is not in: the machine refuses before the ledger is asked.
    await expect(
      run(manager, adjustStock, {
        ...gain('1'),
        qty: undefined,
        itemId: f.pump,
        binId: f.binB,
        adjustment: 'loss',
        serialNos: [serialNos[0]],
      }),
    ).rejects.toMatchObject({ details: { reason: 'stock_serial_not_in_bin' } });
    await run(manager, adjustStock, {
      ...gain('1'),
      qty: undefined,
      itemId: f.pump,
      adjustment: 'loss',
      serialNos: [serialNos[0]],
    });
    expect(await serialOf(f.pump, serialNos[0] ?? '')).toMatchObject({ state: 'scrapped' });
  });

  it('a replay with the same key posts once', async () => {
    const key = newId();
    const before = await onHand(1, f.binB, f.cable);
    const input = { ...gain('1'), binId: f.binB };
    const first = await asPrincipal(manager, (context) =>
      runCommand(adjustStock, { context, audit, outbox, idempotencyKey: key }, input),
    );
    const again = await asPrincipal(manager, (context) =>
      runCommand(adjustStock, { context, audit, outbox, idempotencyKey: key }, input),
    );
    expect(again).toEqual(first);
    expect(Number(await onHand(1, f.binB, f.cable))).toBe(Number(before) + 1);
  });
});

describe('what the form of an adjustment showed (AGENTS.md §5)', () => {
  /** What the item's bin holds, as the form says it. */
  const held = (itemId: string) => async (ctx: Parameters<typeof listStockBalances>[0]) => {
    const { items } = await listStockBalances(ctx, { entityId: 1, binId: f.binA, itemId });
    return { onHand: items[0]?.onHand ?? '0.000' };
  };

  it('the same broken pieces, seen by two people, are written off once', async () => {
    const other = await createTestPrincipal('inventory_manager', [1]);
    const start = Number(await onHand(1, f.binA, f.cable));
    const loss = {
      entityId: 1,
      itemId: f.cable,
      binId: f.binA,
      adjustment: 'loss' as const,
      qty: '5',
      note: 'Five broken in unloading',
    };
    await run(manager, adjustStock, {
      ...loss,
      adjustment: 'gain',
      qty: '20',
      note: 'Stock for the test',
    });
    const seen = await readBefore(manager, held(f.cable), {
      by: other,
      command: adjustStock,
      input: loss,
    });
    expect(Number(seen.onHand)).toBe(start + 20);
    const press = (shown: unknown) =>
      executeCommand(manager, {}, adjustStock, { ...loss, seen: shown as typeof seen });

    const told = await toldOf(press(seen));
    expect(told).toMatchObject({
      changed: ['onHand'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { onHand: (start + 15).toFixed(3) },
    });
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(start + 15);
    // Five more, said on purpose of what the bin holds now, are taken off.
    expect((await press(told.now)).movementIds).toHaveLength(1);
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(start + 10);
  });

  it('a loss being saved is waited for, and then told', async () => {
    const other = await createTestPrincipal('inventory_manager', [1]);
    const line = { entityId: 1, itemId: f.cable, binId: f.binA, qty: '5' };
    await run(manager, adjustStock, { ...line, adjustment: 'gain', note: 'Stock for the test' });
    const seen = await executeQuery(manager, {}, held(f.cable));
    const loss = { ...line, adjustment: 'loss' as const, note: 'Five broken in unloading' };
    const met = await meets(await heldCommand(other, adjustStock, loss), () =>
      executeCommand(manager, {}, adjustStock, { ...loss, seen }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });

  it('who may not read stock is told nothing of it, and their press changes nothing', async () => {
    const unread: Principal = {
      ...manager,
      permissions: manager.permissions.filter((g) => g.key !== 'inventory.stock.read'),
    };
    const start = await onHand(1, f.binA, f.cable);
    const gain = {
      entityId: 1,
      itemId: f.cable,
      binId: f.binA,
      adjustment: 'gain' as const,
      qty: '1',
      note: 'Found behind the shelf',
      seen: { onHand: '1.000' },
    };
    await expectUntold(executeCommand(unread, {}, adjustStock, gain));
    expect(await onHand(1, f.binA, f.cable)).toBe(start);
  });

  it('serials count one each, in a gain as in a loss', async () => {
    const serialNos = [code('AS-'), code('AS-')];
    const input = (adjustment: 'gain' | 'loss', numbers: string[], holds: number) => ({
      entityId: 1,
      itemId: f.pump,
      binId: f.binA,
      adjustment,
      serialNos: numbers,
      note: 'Counted by the serial',
      seen: { onHand: holds.toFixed(3) },
    });
    const start = Number(await onHand(1, f.binA, f.pump));
    await executeCommand(manager, {}, adjustStock, input('gain', serialNos, start));
    await toldOf(
      executeCommand(manager, {}, adjustStock, input('loss', serialNos.slice(0, 1), start)),
    );
    await executeCommand(manager, {}, adjustStock, input('loss', serialNos.slice(0, 1), start + 2));
    expect(Number(await onHand(1, f.binA, f.pump))).toBe(start + 1);
  });
});

describe('inventory.stock.transfer', () => {
  it('is refused without inventory.stock.move for the company, and in another company', async () => {
    const input = {
      entityId: 1,
      itemId: f.cable,
      fromBinId: f.binA,
      toBinId: f.binB,
      qty: '1',
    };
    await expect(
      run(principalFor('field_engineer', [1]), transferStock, input),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      run(principalFor('general_manager', [1]), transferStock, input),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(manager, transferStock, { ...input, entityId: 3 })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('moves between two bins of one hub, never across hubs', async () => {
    await run(manager, adjustStock, {
      entityId: 1,
      itemId: f.cable,
      binId: f.binA,
      adjustment: 'gain',
      qty: '10',
      note: 'Opening shelf',
    });
    const a = Number(await onHand(1, f.binA, f.cable));
    const out = await run<{ movementIds: string[] }>(manager, transferStock, {
      entityId: 1,
      itemId: f.cable,
      fromBinId: f.binA,
      toBinId: f.dispatch,
      qty: '3',
    });
    expect(out.movementIds).toHaveLength(1);
    expect(Number(await onHand(1, f.binA, f.cable))).toBe(a - 3);
    await expect(
      run(manager, transferStock, {
        entityId: 1,
        itemId: f.cable,
        fromBinId: f.binA,
        toBinId: f.otherBin,
        qty: '1',
      }),
    ).rejects.toMatchObject({ details: { reason: 'stock_transfer_hubs_differ' } });
    await expect(
      run(manager, transferStock, {
        entityId: 1,
        itemId: f.cable,
        fromBinId: f.binA,
        toBinId: f.binB,
        qty: '99999',
      }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'stock_insufficient' } });
  });
});

describe('inventory.stock.reverse', () => {
  it('undoes a movement within the window, once, and never one too old', async () => {
    const posted = await run<{ movementIds: string[] }>(manager, adjustStock, {
      entityId: 1,
      itemId: f.cable,
      binId: f.binB,
      adjustment: 'gain',
      qty: '4',
      note: 'Counted twice',
    });
    const id = posted.movementIds[0] ?? '';
    const before = Number(await onHand(1, f.binB, f.cable));
    await expect(
      run(principalFor('general_manager', [1]), reverseStock, { entityId: 1, movementId: id }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(manager, reverseStock, { entityId: 2, movementId: id })).rejects.toMatchObject(
      { code: 'forbidden' },
    );
    await run(manager, reverseStock, { entityId: 1, movementId: id, note: 'Entered in error' });
    expect(Number(await onHand(1, f.binB, f.cable))).toBe(before - 4);
    await expect(run(manager, reverseStock, { entityId: 1, movementId: id })).rejects.toMatchObject(
      { code: 'conflict', details: { reason: 'stock_already_reversed' } },
    );
    // A movement of eight days ago (the window is seven).
    const old = await run<{ movementIds: string[] }>(manager, adjustStock, {
      entityId: 1,
      itemId: f.cable,
      binId: f.binB,
      adjustment: 'gain',
      qty: '1',
      note: 'An old gain',
    });
    const oldId = old.movementIds[0] ?? '';
    await asMigrator(async (m) => {
      await m`alter table stock_movements disable trigger stock_movements_append_only`;
      await m`update stock_movements set moved_at = now() - interval '8 days' where id = ${oldId}`;
      await m`alter table stock_movements enable trigger stock_movements_append_only`;
    });
    await expect(
      run(manager, reverseStock, { entityId: 1, movementId: oldId }),
    ).rejects.toMatchObject({ details: { reason: 'stock_reversal_too_old', days: 7 } });
  });
});

describe('events', () => {
  it('reach the outbox as inventory.stock.moved, never with a cost', async () => {
    const out = await run<{ movementIds: string[] }>(manager, adjustStock, {
      entityId: 1,
      itemId: f.cable,
      binId: f.binA,
      adjustment: 'gain',
      qty: '1',
      note: 'Event check',
    });
    const events = await asOutboxPublisher(
      (m) => m<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${out.movementIds[0] ?? ''}`,
    );
    expect(events.map((e) => e.type)).toEqual(['inventory.stock.moved']);
    expect(JSON.stringify(events[0]?.payload_json)).not.toMatch(/cost|Event check/i);
  });
});

describe('what the form of a hub or a bin showed (AGENTS.md §5)', () => {
  it('a field a colleague changed is not put back by the save of another', async () => {
    const other = await createTestPrincipal('executive');
    const hub = await run<HubOut>(exec, createHub, godown());
    const page = async (ctx: { tx: Parameters<typeof readHub>[0] }) => {
      const { code, name, address, stateCode, pinCode, pinCodes } = await readHub(ctx.tx, hub.id);
      return { code, name, address, stateCode, pinCode, pinCodes };
    };
    const shown = await executeQuery(exec, {}, page);
    const save = (change: object) => ({
      by: other,
      command: updateHub,
      input: { hubId: hub.id, ...shown, ...change },
    });
    const { told, answer } = await expectHeldToPage({
      reader: exec,
      page,
      first: save({ address: 'Plot 4, the new road' }),
      second: save({ address: 'Plot 5, the new road' }),
      press: (seen) =>
        executeCommand(exec, {}, updateHub, {
          hubId: hub.id,
          code: seen.code,
          name: 'Renamed godown',
          address: seen.address,
          stateCode: '08',
          pinCode: seen.pinCode,
          seen,
        }),
      record: () => asMigrator((m) => m`select * from warehouses where id = ${hub.id}`),
    });
    expect(told).toMatchObject({
      changed: ['address'],
      by: { kind: 'person' },
      now: { address: 'Plot 4, the new road' },
    });
    expect(answer).toMatchObject({ name: 'Renamed godown', address: 'Plot 5, the new road' });
  });

  it('a bin renamed or made another kind meanwhile is not changed unread', async () => {
    const other = await createTestPrincipal('executive');
    const hub = await run<HubOut>(exec, createHub, godown());
    const { id: binId } = await run<{ id: string }>(exec, createBin, {
      hubId: hub.id,
      code: 'K-01',
      kind: 'storage',
    });
    const save = (code: string, kind: string) => ({
      by: other,
      command: updateBin,
      input: { binId, code, kind },
    });
    const { told, answer } = await expectHeldToPage({
      reader: exec,
      page: async (ctx) => {
        const bin = (await readHub(ctx.tx, hub.id)).bins.find((b) => b.id === binId);
        if (bin === undefined) throw new Error('no bin');
        return { code: bin.code, kind: bin.kind };
      },
      first: save('K-01', 'quarantine'),
      second: save('K-02', 'quarantine'),
      press: (seen) => executeCommand(exec, {}, updateBin, { binId, code: 'K-09', seen }),
      record: () => asMigrator((m) => m`select * from bins where id = ${binId}`),
    });
    expect(told).toMatchObject({ changed: ['kind'], now: { code: 'K-01', kind: 'quarantine' } });
    expect(answer).toMatchObject({ code: 'K-09', kind: 'quarantine' });
  });
});
