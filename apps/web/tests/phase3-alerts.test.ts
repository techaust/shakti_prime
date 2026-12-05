import { newId } from '@shakti/contracts';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { memoryKeyValue } from '@shakti/domain';
import { afterAll, describe, expect, it } from 'vitest';
import { memoryAlertSink } from '../src/observability/alerts';
import { runPhase3Alerts } from '../src/workers/phase3-alerts';

// G3's Phase 3 alerts on Postgres (docs/runs/phase3/g3-phase3-exit.md point 2): the counts and the
// nightly ledger check are read as the workers principal on the pools the jobs check uses (the
// ledger check on app_user, which alone H1 grants it), and a balance that differs from its
// movements is told once, by its company's code. The thresholds and the no-repeat rule are tested
// on synthetic counts in src/workers/phase3-alerts.test.ts.

afterAll(async () => {
  await closeDb();
});

// 09:30 in India: past the ledger check's hour.
const NOW = new Date('2026-12-05T04:00:00Z');

describe('the Phase 3 alerts read the database as the workers principal', () => {
  it('read the counts and run the ledger check without a fault', async () => {
    const result = await runPhase3Alerts({
      requestId: 'phase3-alerts-1',
      keyValue: memoryKeyValue(),
      alerts: memoryAlertSink(),
      now: NOW,
    });
    expect(result.ledgerChecked).toBe(true);
  });

  it('tell a balance that differs from its movements, once, by the company’s code', async () => {
    const balance = newId();
    // A synthetic difference: a balance of its own in company 2, with no movement behind it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
                 values (${balance}, 2, ${newId()}, ${newId()}, ${newId()}, 3)`;
      }),
    );
    try {
      const keyValue = memoryKeyValue();
      const alerts = memoryAlertSink();
      await runPhase3Alerts({ requestId: 'phase3-alerts-2', keyValue, alerts, now: NOW });
      const [code] = await asMigrator(
        (m) => m<{ code: string }[]>`select code from entities where id = 2`,
      );
      const told = alerts.alerts.filter((a) => a.name === 'stock.ledger_mismatch');
      expect(told.map((a) => a.fields.company)).toContain(code?.code);
      for (const alert of told) {
        expect(Object.keys(alert.fields).sort()).toEqual(['company', 'rows', 'subject']);
      }
      // An hour later the check is not run again that day.
      const later = await runPhase3Alerts({
        requestId: 'phase3-alerts-3',
        keyValue,
        alerts,
        now: new Date(NOW.getTime() + 3_600_000),
      });
      expect(later.ledgerChecked).toBe(false);
      expect(alerts.alerts.filter((a) => a.name === 'stock.ledger_mismatch')).toHaveLength(
        told.length,
      );
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from stock_balances where id = ${balance}`;
        }),
      );
    }
  });
});
