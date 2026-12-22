import type { Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  REHEARSAL_CODE,
  REHEARSAL_MARK,
  RehearsalRefused,
  removeRehearsal,
  runRehearsal,
  type RehearsalResult,
} from '../scripts/stock-audit-rehearsal-loader';

// G3's stock audit rehearsal on the test database (docs/runs/phase3/g3-phase3-exit.md point 3):
// its core runs as an Executive of both companies, through the domain commands, so the script
// cannot rot unnoticed. Each count's sums are the script's own: a gain of 2, a loss of 1 and a
// serial missing are its differences, while a serial found in another bin, a line counted again
// and a transfer into a counted bin during the count leave none; the ledger after posting equals
// what was counted, and H1's ledger check answers nothing for the rehearsal's bins. Then `remove`
// leaves its hubs empty and archived.

const COMPANIES = [1, 2] as const;
let operator: Principal;
let result: RehearsalResult;
const log: string[] = [];

beforeAll(async () => {
  // The catalogue changes need every company in scope, as the first Executive holds them.
  operator = await createTestPrincipal('executive');
  // A rehearsal an earlier run of the suite left behind is taken off first.
  try {
    await removeRehearsal({ operator, entityIds: COMPANIES, log: () => undefined });
  } catch (error) {
    if (!(error instanceof RehearsalRefused)) throw error;
  }
  result = await runRehearsal({
    operator,
    entityIds: COMPANIES,
    log: (line) => {
      log.push(line);
    },
  });
}, 600_000);

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

describe('the stock audit rehearsal (G3)', () => {
  it('counts each company in each hub once and reconciles every count with the ledger', () => {
    expect(result.passed).toBe(true);
    expect(result.counts).toHaveLength(4);
    expect(result.counts.map((c) => c.entityId)).toEqual([1, 1, 2, 2]);
    for (const c of result.counts) {
      expect(c.postedAt, c.hubCode).not.toBeNull();
      expect(c.ledgerDiffers, c.hubCode).toEqual([]);
      expect(c.ledgerCheckRows, c.hubCode).toBe(0);
    }
  });

  it('holds the script’s differences and no other', () => {
    for (const c of result.counts) {
      // Ten untracked lines and the moved unit's second bin, and the serials: three of the first
      // tracked item and four lines of the second (its three in their bin, and the one found).
      expect(c.linesCounted, c.hubCode).toBeGreaterThanOrEqual(11);
      const diffs = Object.values(c.differenceByItem).sort();
      // The gain, the loss and the serial missing; the serial found nets to nothing.
      expect(diffs, c.hubCode).toEqual(['+2.000', '-1.000', '-1.000']);
      const net = c.lines.reduce((sum, l) => sum + Math.round(Number(l.difference) * 1000), 0);
      expect(net, c.hubCode).toBe(0);
      // Each line's difference is what was counted less what the ledger held when it was counted.
      for (const l of c.lines) {
        expect(Number(l.counted) - Number(l.ledgerWhenCounted), `${l.bin} ${l.sku}`).toBeCloseTo(
          Number(l.difference),
          3,
        );
      }
    }
  });

  it('prints quantities only, with each check’s answer', () => {
    expect(result.markdown).toContain('The ledger after posting equals the count: yes');
    expect(result.markdown).toContain('The ledger check answers nothing for these bins: yes');
    expect(result.markdown).not.toMatch(/₹|cost|value|rate/i);
    expect(result.markdown).toContain(REHEARSAL_MARK);
  });

  it('refuses a second rehearsal while one is in place', async () => {
    await expect(
      runRehearsal({ operator, entityIds: COMPANIES, log: () => undefined }),
    ).rejects.toBeInstanceOf(RehearsalRefused);
  });

  it('removes what it left: its hubs empty and archived, its items archived, its rows kept', async () => {
    const removed = await removeRehearsal({
      operator,
      entityIds: COMPANIES,
      log: () => undefined,
    });
    expect(removed.writtenOff).toBeGreaterThan(0);
    expect(removed.hubs).toHaveLength(2);
    expect(removed.items).toBe(40);
    const prefix = `${REHEARSAL_CODE}${result.tag}-`;
    const [left] = await asMigrator(
      (m) => m<{ stock: string; live: number; movements: number }[]>`
        select (select coalesce(sum(b.qty_on_hand), 0)::text from stock_balances b
                  join bins n on n.id = b.bin_id join warehouses w on w.id = n.warehouse_id
                 where w.code like ${`${prefix}%`}) as stock,
               (select count(*)::int from warehouses
                 where code like ${`${prefix}%`} and archived_at is null) as live,
               (select count(*)::int from stock_movements m join items i on i.id = m.item_id
                 where i.sku like ${`${prefix}%`}) as movements`,
    );
    expect(Number(left?.stock)).toBe(0);
    expect(left?.live).toBe(0);
    expect(left?.movements).toBeGreaterThan(0);
    await expect(
      removeRehearsal({ operator, entityIds: COMPANIES, log: () => undefined }),
    ).rejects.toBeInstanceOf(RehearsalRefused);
  });
});
