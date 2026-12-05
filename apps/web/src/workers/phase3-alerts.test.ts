import {
  memoryKeyValue,
  WORKSHOP_DEFAULTS,
  type KeyValue,
  type StockAlertCounts,
} from '@shakti/domain';
import { describe, expect, it, vi } from 'vitest';
import { memoryAlertSink } from '../observability/alerts';
import { ALERT_NAMES } from '../observability/sentry-on';
import { scrubEvent } from '../observability/sentry-scrub';
import {
  backorderOldAlerts,
  ewayLapsedAlerts,
  LEDGER_CHECKED_KEY,
  ledgerCheckDue,
  ledgerMismatchAlerts,
  PHASE3_ALERT_FIELD_KEYS,
  PHASE3_ALERT_NAMES,
  PHASE3_ALERT_THRESHOLDS as T,
  reservationsLapsingAlerts,
  runPhase3Alerts,
  type Phase3DueAlert,
} from './phase3-alerts';

// G3's Phase 3 alerts on synthetic counts (docs/runs/phase3/g3-phase3-exit.md point 2): each fires
// at its threshold and is silent below it, is raised once a day per company, and carries only the
// allowed fields. The counts' definer and the ledger alert on a real difference are proven on
// Postgres (packages/db/tests/security/stock-alert-counts.test.ts and apps/web/tests/phase3-alerts.test.ts).

const DAY = '2026-12-05';
type Company = StockAlertCounts['companies'][number];
const company = (over: Partial<Company> = {}): Company => ({
  entityId: 1,
  code: 'SS',
  ewayLapsed: 0,
  ewayOldestHours: null,
  reservationsLapsing: 0,
  backordersOld: 0,
  backorderOldestDays: null,
  ...over,
});
const SS = company();
const SMP = company({ entityId: 2, code: 'SMP' });

describe('the thresholds', () => {
  it('reads the holds ending soon by the reservation reminder’s days, and backorders at 14 days', () => {
    expect(T.lapsingDays).toBe(WORKSHOP_DEFAULTS.stock.reservationReminderDays);
    expect(T.backorderDays).toBe(14);
  });

  it('names every Phase 3 alert in ALERT_NAMES, so the Sentry rule can match it', () => {
    for (const name of PHASE3_ALERT_NAMES) expect(ALERT_NAMES).toContain(name);
  });
});

describe('stock.eway_lapsed', () => {
  it('fires at and above its threshold, per company, and is silent below', () => {
    expect(ewayLapsedAlerts([company({ ewayLapsed: T.ewayLapsed - 1 })], DAY)).toEqual([]);
    expect(
      ewayLapsedAlerts([company({ ewayLapsed: T.ewayLapsed, ewayOldestHours: 3 }), SMP], DAY),
    ).toEqual([
      {
        name: 'stock.eway_lapsed',
        subject: 'SS',
        period: DAY,
        fields: { subject: 'SS', company: 'SS', dispatches: T.ewayLapsed, oldestHours: 3 },
      },
    ]);
  });
});

describe('stock.reservations_lapsing', () => {
  it('fires at and above its threshold, per company, and is silent below', () => {
    expect(
      reservationsLapsingAlerts([company({ reservationsLapsing: T.reservationsLapsing - 1 })], DAY),
    ).toEqual([]);
    expect(
      reservationsLapsingAlerts(
        [SS, company({ entityId: 2, code: 'SMP', reservationsLapsing: T.reservationsLapsing })],
        DAY,
      ),
    ).toEqual([
      {
        name: 'stock.reservations_lapsing',
        subject: 'SMP',
        period: DAY,
        fields: {
          subject: 'SMP',
          company: 'SMP',
          holds: T.reservationsLapsing,
          days: T.lapsingDays,
        },
      },
    ]);
  });
});

describe('stock.backorder_old', () => {
  it('fires at and above its threshold, per company, and is silent below', () => {
    expect(backorderOldAlerts([company({ backordersOld: T.backordersOld - 1 })], DAY)).toEqual([]);
    expect(
      backorderOldAlerts(
        [company({ backordersOld: T.backordersOld + 2, backorderOldestDays: 20 })],
        DAY,
      ),
    ).toEqual([
      {
        name: 'stock.backorder_old',
        subject: 'SS',
        period: DAY,
        fields: { subject: 'SS', company: 'SS', backorders: T.backordersOld + 2, oldestDays: 20 },
      },
    ]);
  });
});

describe('stock.ledger_mismatch', () => {
  it('fires for each company the ledger check names, at and above its rows, and is silent below', () => {
    expect(ledgerMismatchAlerts([], [SS, SMP], DAY)).toEqual([]);
    expect(ledgerMismatchAlerts([{ entityId: 2, rows: T.ledgerRows - 1 }], [SS, SMP], DAY)).toEqual(
      [],
    );
    expect(ledgerMismatchAlerts([{ entityId: 2, rows: 3 }], [SS, SMP], DAY)).toEqual([
      {
        name: 'stock.ledger_mismatch',
        subject: 'SMP',
        period: DAY,
        fields: { subject: 'SMP', company: 'SMP', rows: 3 },
      },
    ]);
  });

  it('runs once a day, from the first check at 02:00 in India', async () => {
    const keyValue = memoryKeyValue();
    // 01:59 in India is 20:29 UTC the day before.
    expect(await ledgerCheckDue(keyValue, new Date('2026-12-04T20:29:00Z'))).toBe(false);
    expect(await ledgerCheckDue(keyValue, new Date('2026-12-04T20:30:00Z'))).toBe(true);
    await keyValue.set(LEDGER_CHECKED_KEY, DAY, 3_600);
    expect(await ledgerCheckDue(keyValue, new Date('2026-12-05T10:00:00Z'))).toBe(false);
    // The next day in India, from 02:00 again.
    expect(await ledgerCheckDue(keyValue, new Date('2026-12-05T20:29:00Z'))).toBe(false);
    expect(await ledgerCheckDue(keyValue, new Date('2026-12-05T20:30:00Z'))).toBe(true);
  });

  it('checks again rather than skips when the store cannot be read', async () => {
    const broken = { ...memoryKeyValue(), get: () => Promise.reject(new Error('down')) };
    expect(await ledgerCheckDue(broken, new Date('2026-12-05T04:00:00Z'))).toBe(true);
  });
});

describe('runPhase3Alerts', () => {
  const counts: StockAlertCounts = {
    companies: [
      company({ ewayLapsed: 2, ewayOldestHours: 5, reservationsLapsing: 12 }),
      company({ entityId: 2, code: 'SMP', backordersOld: 1, backorderOldestDays: 15 }),
    ],
  };
  // 09:30 in India.
  const NOW = new Date('2026-12-05T04:00:00Z');

  it('raises each alert once a day per company, though the check runs every hour', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const readLedger = vi.fn(() => Promise.resolve([{ entityId: 1, rows: 2 }]));
    const run = (now: Date) =>
      runPhase3Alerts({
        requestId: 'r',
        keyValue,
        alerts,
        now,
        readCounts: () => Promise.resolve(counts),
        readLedger,
      });
    expect(await run(NOW)).toEqual({ due: 4, alerted: 4, ledgerChecked: true });
    expect(alerts.alerts.map((a) => `${a.name} ${String(a.fields.company)}`).sort()).toEqual([
      'stock.backorder_old SMP',
      'stock.eway_lapsed SS',
      'stock.ledger_mismatch SS',
      'stock.reservations_lapsing SS',
    ]);
    // An hour later: the counts still call for three, none raised again, the ledger not read.
    expect(await run(new Date(NOW.getTime() + 3_600_000))).toEqual({
      due: 3,
      alerted: 0,
      ledgerChecked: false,
    });
    expect(readLedger).toHaveBeenCalledTimes(1);
    // The next day in India, each is told again.
    expect((await run(new Date(NOW.getTime() + 24 * 3_600_000))).alerted).toBe(4);
  });

  it('keeps companies apart: one company’s alert does not silence another’s', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const options = (c: StockAlertCounts) => ({
      requestId: 'r',
      keyValue,
      alerts,
      now: NOW,
      readCounts: () => Promise.resolve(c),
      readLedger: () => Promise.resolve([]),
    });
    await runPhase3Alerts(options({ companies: [company({ ewayLapsed: 1 })] }));
    const next = await runPhase3Alerts(
      options({ companies: [company({ ewayLapsed: 1 }), company({ ...SMP, ewayLapsed: 1 })] }),
    );
    expect(next.alerted).toBe(1);
    expect(alerts.alerts.map((a) => a.fields.company)).toEqual(['SS', 'SMP']);
  });

  it('rejects when the counts cannot be read, for the jobs check to tell', async () => {
    await expect(
      runPhase3Alerts({
        requestId: 'r',
        keyValue: memoryKeyValue(),
        alerts: memoryAlertSink(),
        now: NOW,
        readCounts: () => Promise.reject(new Error('the database is down')),
        readLedger: () => Promise.resolve([]),
      }),
    ).rejects.toThrow('the database is down');
  });

  it('raises the count alerts though the ledger check fails, and keeps the check due', async () => {
    const keyValue: KeyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    await expect(
      runPhase3Alerts({
        requestId: 'r',
        keyValue,
        alerts,
        now: NOW,
        readCounts: () => Promise.resolve(counts),
        readLedger: () => Promise.reject(new Error('canceling statement due to statement timeout')),
      }),
    ).rejects.toThrow('statement timeout');
    // The three count alerts are raised before the ledger is read; the failure only rejects after.
    expect(alerts.alerts.map((a) => `${a.name} ${String(a.fields.company)}`).sort()).toEqual([
      'stock.backorder_old SMP',
      'stock.eway_lapsed SS',
      'stock.reservations_lapsing SS',
    ]);
    // The day is not kept, so the next hour's check reads the ledger again.
    expect(await ledgerCheckDue(keyValue, NOW)).toBe(true);
    const readLedger = vi.fn(() => Promise.resolve([{ entityId: 1, rows: 1 }]));
    expect(
      await runPhase3Alerts({
        requestId: 'r',
        keyValue,
        alerts,
        now: new Date(NOW.getTime() + 3_600_000),
        readCounts: () => Promise.resolve(counts),
        readLedger,
      }),
    ).toEqual({ due: 4, alerted: 1, ledgerChecked: true });
    expect(readLedger).toHaveBeenCalledTimes(1);
    expect(alerts.alerts.map((a) => a.name)).toContain('stock.ledger_mismatch');
    expect(await ledgerCheckDue(keyValue, new Date(NOW.getTime() + 7_200_000))).toBe(false);
  });
});

describe('what an alert carries: company codes, counts and ages only', () => {
  const everyAlert = (): Phase3DueAlert[] => [
    ...ewayLapsedAlerts([company({ ewayLapsed: 4, ewayOldestHours: 30 })], DAY),
    ...reservationsLapsingAlerts([company({ reservationsLapsing: 40 })], DAY),
    ...backorderOldAlerts([company({ backordersOld: 2, backorderOldestDays: 16 })], DAY),
    ...ledgerMismatchAlerts([{ entityId: 1, rows: 1 }], [SS], DAY),
  ];

  it('covers every Phase 3 alert', () => {
    expect(new Set(everyAlert().map((a) => a.name))).toEqual(new Set(PHASE3_ALERT_NAMES));
  });

  it('holds only the allowed fields, each a count, an age or a company’s code', () => {
    for (const alert of everyAlert()) {
      for (const [key, value] of Object.entries(alert.fields)) {
        expect(PHASE3_ALERT_FIELD_KEYS, `${alert.name}.${key}`).toContain(key);
        if (typeof value === 'number') {
          expect(Number.isInteger(value) && value >= 0, `${alert.name}.${key}`).toBe(true);
        } else {
          // A company's code: letters and digits, no spaces, so never a name, an item or a value.
          expect(value, `${alert.name}.${key}`).toMatch(/^[A-Z0-9]{1,12}$/);
        }
      }
    }
  });

  it('carries no item, customer, stock quantity or value field', () => {
    for (const key of PHASE3_ALERT_FIELD_KEYS) {
      expect(key).not.toMatch(
        /item|sku|name|customer|account|qty|quantity|value|cost|rate|amount/i,
      );
    }
  });

  it('reaches Sentry unchanged by the scrubber', () => {
    for (const alert of everyAlert()) {
      const event = { message: alert.name, level: 'error', extra: { ...alert.fields } };
      expect(scrubEvent(event), alert.name).toEqual(event);
    }
  });
});
