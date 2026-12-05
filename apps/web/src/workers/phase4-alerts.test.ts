import { memoryKeyValue, type FieldAlertCounts } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { ALERT_NAMES, memoryAlertSink } from '../observability/alerts';
import { scrubEvent } from '../observability/sentry-scrub';
import {
  PHASE4_ALERT_FIELD_KEYS,
  PHASE4_ALERT_NAMES,
  PHASE4_ALERT_THRESHOLDS as T,
  REMINDERS_FINISHED_KEY,
  remindersFailingAlerts,
  remindersLateAlerts,
  runPhase4Alerts,
  syncFailingAlerts,
  uploadsPendingAlerts,
  type Phase4DueAlert,
} from './phase4-alerts';

// G4's Phase 4 alerts (docs/runs/phase4/g4-phase4-exit.md point 3): each check is a pure function
// over the counts `app.field_alert_counts()` answers; each fires at its threshold, is silent below
// it, and is raised at most once a day per subject, carrying counts, ids and codes only.

const DAY = '2026-12-05';
const PHONE = '01990000-0000-7000-8000-00000000a001';
const OTHER_PHONE = '01990000-0000-7000-8000-00000000a002';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Phone = FieldAlertCounts['phones'][number];
const phone = (over: Partial<Phone> = {}): Phone => ({
  id: PHONE,
  failures: 0,
  failingSeconds: null,
  syncedSecondsAgo: 60,
  photosWaiting: null,
  oldestPhotoMinutes: null,
  commandsWaiting: null,
  ...over,
});
const counts = (over: Partial<FieldAlertCounts> = {}): FieldAlertCounts => ({
  phones: [],
  uploads: [],
  reminders: [],
  ...over,
});

describe('field.sync_failing, per phone', () => {
  const minutes = T.syncFailingMinutes * 60;

  it('fires at five failed calls in a row over thirty minutes, and is silent below either', () => {
    expect(
      syncFailingAlerts([phone({ failures: T.syncFailedCalls - 1, failingSeconds: minutes })], DAY),
    ).toEqual([]);
    expect(
      syncFailingAlerts([phone({ failures: T.syncFailedCalls, failingSeconds: minutes - 1 })], DAY),
    ).toEqual([]);
    expect(syncFailingAlerts([phone({ failures: 0, failingSeconds: null })], DAY)).toEqual([]);
    for (const failures of [T.syncFailedCalls, T.syncFailedCalls + 20]) {
      expect(syncFailingAlerts([phone({ failures, failingSeconds: minutes + 59 })], DAY)).toEqual([
        {
          name: 'field.sync_failing',
          subject: PHONE,
          period: DAY,
          fields: { subject: PHONE, failures, minutes: T.syncFailingMinutes },
        },
      ]);
    }
  });

  it('keeps each phone apart', () => {
    const due = syncFailingAlerts(
      [
        phone({ failures: 9, failingSeconds: 3_600 }),
        phone({ id: OTHER_PHONE, failures: 2, failingSeconds: 3_600 }),
      ],
      DAY,
    );
    expect(due.map((a) => a.subject)).toEqual([PHONE]);
  });
});

describe('field.uploads_pending', () => {
  it('fires per company at one photo stuck in its checks or abandoned, and is silent at none', () => {
    const company = (stuck: number, abandoned: number) =>
      counts({ uploads: [{ entityId: 2, code: 'SMP', stuck, abandoned, oldestHours: 31 }] });
    expect(uploadsPendingAlerts(company(0, 0), DAY)).toEqual([]);
    for (const [stuck, abandoned] of [
      [1, 0],
      [0, 1],
      [4, 3],
    ] as const) {
      expect(uploadsPendingAlerts(company(stuck, abandoned), DAY)).toEqual([
        {
          name: 'field.uploads_pending',
          subject: 'SMP',
          period: DAY,
          fields: { subject: 'SMP', company: 'SMP', waiting: stuck + abandoned, oldestHours: 31 },
        },
      ]);
    }
  });

  it('fires per phone that synced within the hour holding a photo a day old', () => {
    const day = T.uploadHours * 60;
    const hour = T.phoneSyncedWithinMinutes * 60;
    const holding = (over: Partial<Phone>) =>
      uploadsPendingAlerts(
        counts({
          phones: [
            phone({ photosWaiting: 2, oldestPhotoMinutes: day, commandsWaiting: 5, ...over }),
          ],
        }),
        DAY,
      );
    expect(holding({ syncedSecondsAgo: hour })).toEqual([
      {
        name: 'field.uploads_pending',
        subject: PHONE,
        period: DAY,
        fields: { subject: PHONE, waiting: 2, oldestHours: T.uploadHours },
      },
    ]);
    // A younger photo, a phone that has not reached the office this hour (no network: its own
    // problem, not the upload's), one that never synced, or nothing waiting: silent.
    expect(holding({ oldestPhotoMinutes: day - 1 })).toEqual([]);
    expect(holding({ syncedSecondsAgo: hour + 1 })).toEqual([]);
    expect(holding({ syncedSecondsAgo: null })).toEqual([]);
    expect(holding({ photosWaiting: 0, oldestPhotoMinutes: null })).toEqual([]);
    expect(holding({ photosWaiting: null, oldestPhotoMinutes: null })).toEqual([]);
  });
});

describe('the reminders job', () => {
  it('projects.reminders_failing fires per company with a visit or a CMC year left unsent', () => {
    expect(remindersFailingAlerts([{ entityId: 1, code: 'SS', visits: 0, cmc: 0 }], DAY)).toEqual(
      [],
    );
    expect(
      remindersFailingAlerts(
        [
          { entityId: 1, code: 'SS', visits: 2, cmc: 0 },
          { entityId: 3, code: 'ASH', visits: 0, cmc: 1 },
        ],
        DAY,
      ),
    ).toEqual([
      {
        name: 'projects.reminders_failing',
        subject: 'SS',
        period: DAY,
        fields: { subject: 'SS', company: 'SS', visits: 2, cmc: 0 },
      },
      {
        name: 'projects.reminders_failing',
        subject: 'ASH',
        period: DAY,
        fields: { subject: 'ASH', company: 'ASH', visits: 0, cmc: 1 },
      },
    ]);
  });

  it('job.problem late fires past 26 hours since the last finished run, never for a run never seen', () => {
    const now = new Date('2026-12-05T13:00:00Z');
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
    expect(remindersLateAlerts(null, now, DAY)).toEqual([]);
    expect(remindersLateAlerts(hoursAgo(T.remindersLateHours), now, DAY)).toEqual([]);
    expect(remindersLateAlerts(hoursAgo(T.remindersLateHours + 0.01), now, DAY)).toEqual([
      {
        name: 'job.problem',
        subject: 'project-reminders',
        period: DAY,
        fields: { job: 'project-reminders', problem: 'late' },
      },
    ]);
  });
});

describe('runPhase4Alerts: one alert per subject per day', () => {
  const failing = counts({
    phones: [phone({ failures: 6, failingSeconds: 3_600 })],
    uploads: [{ entityId: 1, code: 'SS', stuck: 1, abandoned: 0, oldestHours: 30 }],
    reminders: [{ entityId: 1, code: 'SS', visits: 1, cmc: 0 }],
  });

  it('reads the counts with the last finished run and raises each due alert once a day', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const now = new Date('2026-12-05T13:30:00Z');
    const finished = new Date('2026-12-05T12:31:00Z');
    await keyValue.set(REMINDERS_FINISHED_KEY, finished.toISOString(), 3_600);
    const asked: (Date | null)[] = [];
    const readCounts = (at: Date | null) => {
      asked.push(at);
      return Promise.resolve(failing);
    };
    const options = { requestId: 'r', keyValue, alerts, now, readCounts };
    expect(await runPhase4Alerts(options)).toEqual({ due: 3, alerted: 3 });
    expect(asked).toEqual([finished]);
    expect(alerts.alerts.map((a) => a.name).sort()).toEqual([
      'field.sync_failing',
      'field.uploads_pending',
      'projects.reminders_failing',
    ]);
    // The check runs every hour: the same subjects are not told again that day...
    expect(await runPhase4Alerts({ ...options, now: new Date('2026-12-05T14:30:00Z') })).toEqual({
      due: 3,
      alerted: 0,
    });
    // ...and are told again the next day in India while they last (the run's failures belong to
    // its own day, so they stand until a later run).
    expect(await runPhase4Alerts({ ...options, now: new Date('2026-12-05T19:00:00Z') })).toEqual({
      due: 3,
      alerted: 2,
    });
  });

  it('reads no run once it is late, and tells the job as late instead', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const now = new Date('2026-12-05T13:30:00Z');
    await keyValue.set(REMINDERS_FINISHED_KEY, '2026-12-04T10:00:00.000Z', 3_600 * 48);
    const asked: (Date | null)[] = [];
    await runPhase4Alerts({
      requestId: 'r',
      keyValue,
      alerts,
      now,
      readCounts: (at) => {
        asked.push(at);
        return Promise.resolve(failing);
      },
    });
    expect(asked).toEqual([null]);
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'project-reminders', problem: 'late' },
    });
    expect(alerts.alerts.map((a) => a.name)).not.toContain('projects.reminders_failing');
  });

  it('reads no run and raises nothing of the reminders before any run finished here', async () => {
    const alerts = memoryAlertSink();
    const asked: (Date | null)[] = [];
    await runPhase4Alerts({
      requestId: 'r',
      keyValue: memoryKeyValue(),
      alerts,
      now: new Date('2026-12-05T13:30:00Z'),
      readCounts: (at) => {
        asked.push(at);
        return Promise.resolve(counts());
      },
    });
    expect(asked).toEqual([null]);
    expect(alerts.alerts).toEqual([]);
  });
});

describe('what a Phase 4 alert carries: counts, ids and codes only', () => {
  const everyAlert = (): Phase4DueAlert[] => [
    ...syncFailingAlerts([phone({ failures: 7, failingSeconds: 4_000 })], DAY),
    ...uploadsPendingAlerts(
      counts({
        uploads: [{ entityId: 1, code: 'SS', stuck: 2, abandoned: 1, oldestHours: 40 }],
        phones: [
          phone({
            id: OTHER_PHONE,
            photosWaiting: 3,
            oldestPhotoMinutes: 2_000,
            syncedSecondsAgo: 5,
          }),
        ],
      }),
      DAY,
    ),
    ...remindersFailingAlerts([{ entityId: 1, code: 'SS', visits: 1, cmc: 2 }], DAY),
    ...remindersLateAlerts(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-05T00:00:00Z'), DAY),
  ];

  it('covers every Phase 4 alert, each in ALERT_NAMES', () => {
    expect(new Set(everyAlert().map((a) => a.name))).toEqual(
      new Set([...PHASE4_ALERT_NAMES, 'job.problem']),
    );
    for (const name of PHASE4_ALERT_NAMES) expect(ALERT_NAMES).toContain(name);
  });

  it('holds only the allowed fields, each a count, an id or a code', () => {
    for (const alert of everyAlert()) {
      for (const [key, value] of Object.entries(alert.fields)) {
        expect(PHASE4_ALERT_FIELD_KEYS, `${alert.name}.${key}`).toContain(key);
        if (typeof value === 'number') {
          expect(Number.isInteger(value), `${alert.name}.${key}`).toBe(true);
        } else {
          expect(value, `${alert.name}.${key}`).toMatch(/^[a-z0-9_:.-]{1,80}$/i);
          if (!UUID.test(value)) expect(value, `${alert.name}.${key}`).not.toMatch(/\d{10,}/);
        }
      }
    }
  });

  it('reaches Sentry unchanged by the scrubber', () => {
    for (const alert of everyAlert()) {
      const event = { message: alert.name, level: 'error', extra: { ...alert.fields } };
      expect(scrubEvent(event), alert.name).toEqual(event);
    }
  });
});
