import { newId } from '@shakti/contracts';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { memoryKeyValue } from '@shakti/domain';
import { afterAll, describe, expect, it } from 'vitest';
import { memoryAlertSink } from '../src/observability/alerts';
import { runJobsCheck } from '../src/workers/jobs-check';
import { runPhase3Alerts } from '../src/workers/phase3-alerts';

// G3's Phase 3 alerts on Postgres (docs/runs/phase3/g3-phase3-exit.md point 2): the counts and the
// nightly ledger check are read as the workers principal on the pools the jobs check uses (the
// ledger check on app_user, which alone H1 grants it), and a balance that differs from its
// movements is told once, by its company's code. The thresholds and the no-repeat rule are tested
// on synthetic counts in src/workers/phase3-alerts.test.ts. In the hourly jobs check, a fault of
// theirs is told once a day as a problem of its own and silences nothing before it.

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

describe('a fault in the Phase 3 alerts never silences the jobs’ own or Phase 2’s (G3)', () => {
  it('raises the others first, tells the fault once a day, and still answers', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    // A year on, so the jobs have problems to tell.
    const now = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    // A read that fails, as a broken grant on `app.stock_alert_counts()` would.
    const broken = () => Promise.reject(new Error('the counts could not be read'));
    const options = { keyValue, alerts, now, backups: null, readStockAlertCounts: broken };
    const first = await runJobsCheck({ requestId: 'phase3-fault-1', ...options });
    const others = alerts.alerts.filter((a) => a.fields.job !== 'phase3-alerts');
    expect(others.filter((a) => a.name === 'job.problem').length).toBeGreaterThan(0);
    expect(others.map((a) => a.fields.job)).not.toContain('phase2-alerts');
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'phase3-alerts', problem: 'failed' },
    });
    // No Phase 3 alert is raised after the fault: the failed read stopped them.
    expect(alerts.alerts.filter((a) => a.name.startsWith('stock.'))).toEqual([]);
    expect(first.problems).toBe(others.filter((a) => a.name === 'job.problem').length + 1);
    expect(first.alerted).toBe(alerts.alerts.length);
    const again = await runJobsCheck({ requestId: 'phase3-fault-2', ...options });
    expect(again).toEqual({ ...first, alerted: 0 });
    expect(alerts.alerts.filter((a) => a.fields.job === 'phase3-alerts')).toHaveLength(1);
  });

  it('tells Phase 3 alerts that run past their time as failed, and still answers in time', async () => {
    const alerts = memoryAlertSink();
    // A read that never answers, as a database or store that hangs would.
    const hanging = () => new Promise<never>(() => undefined);
    const started = Date.now();
    const answer = await runJobsCheck({
      requestId: 'phase3-timeout',
      keyValue: memoryKeyValue(),
      alerts,
      backups: null,
      readStockAlertCounts: hanging,
      phase3TimeoutMs: 200,
    });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'phase3-alerts', problem: 'failed' },
    });
    expect(alerts.alerts.map((a) => a.fields.job)).not.toContain('phase2-alerts');
    expect(answer.alerted).toBe(alerts.alerts.length);
  });
});
