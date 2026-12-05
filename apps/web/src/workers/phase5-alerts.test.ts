import { memoryKeyValue, type FinanceAlertCounts } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { memoryAlertSink } from '../observability/alerts';
import { ALERT_NAMES } from '../observability/sentry-on';
import { scrubEvent } from '../observability/sentry-scrub';
import {
  checkPhase5Alerts,
  PHASE5_ALERT_FIELD_KEYS,
  PHASE5_ALERT_THRESHOLDS as T,
  PHASE5_ALERTS_JOB,
  queueOldAlerts,
  reminderFailureAlerts,
  reportReminderFailures,
  runPhase5Alerts,
  type Phase5DueAlert,
} from './phase5-alerts';

const DAY_SECONDS = 86_400;
const NOW = new Date('2098-03-02T06:00:00.000Z');
const DAY = '2098-03-02';
const company = (
  entityId: number,
  code: string,
  waiting: number,
  oldestWaitingSeconds: number | null,
): FinanceAlertCounts['companies'][number] => ({ entityId, code, waiting, oldestWaitingSeconds });

describe('finance.recon.queue_old', () => {
  const limit = T.reconQueueOldestDays * DAY_SECONDS;

  it('fires once the oldest has waited the threshold, and not a second before', () => {
    expect(queueOldAlerts([company(1, 'SS', 4, limit - 1)], DAY)).toEqual([]);
    expect(queueOldAlerts([company(1, 'SS', 0, null)], DAY)).toEqual([]);
    expect(queueOldAlerts([company(1, 'SS', 4, limit)], DAY)).toEqual([
      {
        name: 'finance.recon.queue_old',
        subject: 'SS',
        period: DAY,
        fields: { subject: 'SS', company: 'SS', waiting: 4, oldestDays: T.reconQueueOldestDays },
      },
    ]);
    expect(queueOldAlerts([company(1, 'SS', 9, limit + 2 * DAY_SECONDS)], DAY)[0]?.fields).toEqual({
      subject: 'SS',
      company: 'SS',
      waiting: 9,
      oldestDays: T.reconQueueOldestDays + 2,
    });
  });

  it('keeps each company apart', () => {
    const due = queueOldAlerts(
      [company(1, 'SS', 2, limit), company(2, 'SMP', 1, 60), company(3, 'ASH', 7, limit * 2)],
      DAY,
    );
    expect(due.map((a) => a.subject)).toEqual(['SS', 'ASH']);
  });

  it('is told once a day per company, however many hourly checks see it', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const counts: FinanceAlertCounts = { companies: [company(1, 'SS', 3, limit)] };
    for (let hour = 0; hour < 3; hour += 1) {
      await runPhase5Alerts({
        requestId: 'g5',
        keyValue,
        alerts,
        now: NOW,
        readCounts: () => Promise.resolve(counts),
      });
    }
    expect(alerts.alerts.map((a) => a.name)).toEqual(['finance.recon.queue_old']);
    await runPhase5Alerts({
      requestId: 'g5',
      keyValue,
      alerts,
      now: new Date(NOW.getTime() + DAY_SECONDS * 1000),
      readCounts: () => Promise.resolve(counts),
    });
    expect(alerts.alerts).toHaveLength(2);
  });
});

describe('finance.reminders.failing', () => {
  const codes = new Map([
    [1, 'SS'],
    [2, 'SMP'],
  ]);

  it('fires for a company with a failed reminder in the run, and is silent with none', () => {
    expect(T.remindersFailedPerRun).toBe(1);
    expect(reminderFailureAlerts(new Map(), codes, DAY)).toEqual([]);
    expect(reminderFailureAlerts(new Map([[2, 0]]), codes, DAY)).toEqual([]);
    expect(
      reminderFailureAlerts(
        new Map([
          [2, 3],
          [1, 1],
        ]),
        codes,
        DAY,
      ),
    ).toEqual([
      {
        name: 'finance.reminders.failing',
        subject: 'SS',
        period: DAY,
        fields: { subject: 'SS', company: 'SS', failed: 1 },
      },
      {
        name: 'finance.reminders.failing',
        subject: 'SMP',
        period: DAY,
        fields: { subject: 'SMP', company: 'SMP', failed: 3 },
      },
    ]);
  });

  it('is told once for the run, by code, without reading anything when nothing failed', async () => {
    const alerts = memoryAlertSink();
    let reads = 0;
    const readCounts = () => {
      reads += 1;
      return Promise.resolve({ companies: [company(1, 'SS', 0, null)] });
    };
    expect(await reportReminderFailures(new Map(), { runDate: DAY, alerts, readCounts })).toBe(0);
    expect(reads).toBe(0);
    expect(
      await reportReminderFailures(new Map([[1, 2]]), { runDate: DAY, alerts, readCounts }),
    ).toBe(1);
    expect(alerts.alerts).toEqual([
      { name: 'finance.reminders.failing', fields: { subject: 'SS', company: 'SS', failed: 2 } },
    ]);
  });

  it('names the company by its id when the codes cannot be read, and never rejects', async () => {
    const alerts = memoryAlertSink();
    const told = await reportReminderFailures(new Map([[4, 1]]), {
      runDate: DAY,
      alerts,
      readCounts: () => Promise.reject(new Error('no database')),
    });
    expect(told).toBe(1);
    expect(alerts.alerts[0]?.fields).toEqual({ subject: '4', company: '4', failed: 1 });
  });
});

describe('the jobs check’s call', () => {
  it('tells a failed read once as its own problem, and answers failed without throwing', async () => {
    const told: string[] = [];
    const result = await checkPhase5Alerts({
      requestId: 'g5',
      keyValue: memoryKeyValue(),
      alerts: memoryAlertSink(),
      now: NOW,
      readCounts: () => Promise.reject(new Error('refused')),
      tell: (job, state, since) => {
        told.push(`${job}:${state}:${since}`);
        return Promise.resolve();
      },
    });
    expect(result).toEqual({ alerted: 0, failed: true });
    expect(told).toEqual([`${PHASE5_ALERTS_JOB}:failed:${DAY}`]);
  });

  it('counts a run past its time as failed', async () => {
    const told: string[] = [];
    const result = await checkPhase5Alerts({
      requestId: 'g5',
      keyValue: memoryKeyValue(),
      alerts: memoryAlertSink(),
      now: NOW,
      timeoutMs: 10,
      readCounts: () => new Promise(() => undefined),
      tell: (job) => {
        told.push(job);
        return Promise.resolve();
      },
    });
    expect(result.failed).toBe(true);
    expect(told).toEqual([PHASE5_ALERTS_JOB]);
  });
});

describe('every Phase 5 alert', () => {
  const limit = T.reconQueueOldestDays * DAY_SECONDS;
  const everyAlert = (): Phase5DueAlert[] => [
    ...queueOldAlerts([company(1, 'SS', 12, limit)], DAY),
    ...reminderFailureAlerts(new Map([[2, 1]]), new Map([[2, 'SMP']]), DAY),
  ];

  it('is a named alert, carrying only counts and company codes', () => {
    for (const alert of everyAlert()) {
      expect(ALERT_NAMES).toContain(alert.name);
      for (const [key, value] of Object.entries(alert.fields)) {
        expect(PHASE5_ALERT_FIELD_KEYS as readonly string[]).toContain(key);
        if (typeof value === 'string') expect(value).toMatch(/^[A-Z0-9]{1,8}$/);
        else expect(Number.isInteger(value)).toBe(true);
      }
    }
  });

  it('reaches Sentry unchanged by the scrubber, which would still mask a number slipped in', () => {
    for (const alert of everyAlert()) {
      const event = { message: alert.name, level: 'error', extra: { ...alert.fields } };
      expect(scrubEvent(event), alert.name).toEqual(event);
    }
    const slipped = scrubEvent({
      message: 'finance.recon.queue_old',
      extra: { company: '+919812345678' },
    });
    expect(JSON.stringify(slipped)).not.toContain('9812345678');
  });
});
