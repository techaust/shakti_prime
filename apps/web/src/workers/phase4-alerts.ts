import {
  executeQuery,
  istCalendarDate,
  readFieldAlertCounts,
  type FieldAlertCounts,
  type KeyValue,
} from '@shakti/domain';
import { logger } from '../log';
import type { AlertName, AlertSink } from '../observability/alerts';
import { systemWorkersPrincipal } from './events/system-principal';
import { raiseOnce } from './phase2-alerts';

/**
 * The thresholds of the Phase 4 alerts (docs/runs/phase4/g4-phase4-exit.md point 3), in one place;
 * each alert fires at or above its threshold and stays silent below it. Each is a technical
 * default flagged for the owner to confirm (exit-gate-actions §2); a change moves only when the
 * owner is told.
 */
export const PHASE4_ALERT_THRESHOLDS = {
  /**
   * `field.sync_failing`: a phone's sync calls failed in a row (a server failure, or a push whose
   * first command was refused for now) at or above this many: five, by when the app's back-off
   * (30 seconds doubling to 5 minutes) has tried for about twelve minutes...
   */
  syncFailedCalls: 5,
  /** ...and for at least this many minutes, so a short outage the phone rides out is not told. */
  syncFailingMinutes: 30,
  /**
   * `field.uploads_pending`, per company: at or above this many field photos stuck in their checks
   * or abandoned (begun, never completed) in the server's count. One: a photo that never arrives is
   * a job's evidence lost.
   */
  uploadsWaiting: 1,
  /**
   * How old a waiting photo is before it counts: a day. The server's own count uses the same
   * 24 hours inside `app.field_alert_counts()`; a change moves both.
   */
  uploadHours: 24,
  /**
   * `field.uploads_pending`, per phone: the phone's own report counts only when it synced within
   * this many minutes (it is reaching the office, yet its photo is not going).
   */
  phoneSyncedWithinMinutes: 60,
  /**
   * `job.problem` `late` for `project-reminders`: its last finished run is older than this many
   * hours, a day and two hours past its daily time.
   */
  remindersLateHours: 26,
  /**
   * `projects.reminders_failing`: a finished run left at or above this many visits or CMC years in
   * a company without their reminder (a held template or an opt-out aside).
   */
  remindersUnsent: 1,
} as const;

/**
 * Every field a Phase 4 alert may carry: counts, ids, company codes and a job's name, never a
 * person's name, a phone number, a place or a file's name (a phone is its row id). A test holds
 * every alert to it.
 */
export const PHASE4_ALERT_FIELD_KEYS = [
  'subject',
  'failures',
  'minutes',
  'company',
  'waiting',
  'oldestHours',
  'visits',
  'cmc',
  'job',
  'problem',
] as const;

/** The Phase 4 alerts' names in `ALERT_NAMES`, for the Sentry rule (DEPLOY §1 step 8). */
export const PHASE4_ALERT_NAMES = [
  'field.sync_failing',
  'field.uploads_pending',
  'projects.reminders_failing',
] as const satisfies readonly AlertName[];

/**
 * The longest the Phase 4 alerts may take inside the jobs check, whose route has 30 seconds: one
 * read and a few raises, after the Phase 2 alerts' fifteen.
 */
export const PHASE4_ALERTS_TIMEOUT_MS = 5_000;

/** The name a failed run of these alerts is told under, as a job's problem (`job.problem`). */
export const PHASE4_ALERTS_JOB = 'phase4-alerts';

/** The job the reminders' `late` problem names (`JOB_SCHEDULES`). */
export const REMINDERS_JOB = 'project-reminders';

/**
 * Where the daily reminders run keeps the time it last finished (`runProjectReminders`), for the
 * `late` check and `projects.reminders_failing`; kept for a month, well past the 26 hours.
 */
export const REMINDERS_FINISHED_KEY = 'projects:reminders:finished_at';
export const REMINDERS_FINISHED_SECONDS = 30 * 24 * 60 * 60;

type FieldKey = (typeof PHASE4_ALERT_FIELD_KEYS)[number];

/** A Phase 4 alert the counts call for, before the no-repeat rule. */
export interface Phase4DueAlert {
  name: AlertName;
  /** What the alert is about (a phone's row id, a company's code, the job): its fingerprint. */
  subject: string;
  /** The day in India it stands for (the reminders run's own day for its failures). */
  period: string;
  /** Only `PHASE4_ALERT_FIELD_KEYS`, each a count, an id or a code. */
  fields: Readonly<Partial<Record<FieldKey, number | string>>>;
}

const t = PHASE4_ALERT_THRESHOLDS;

/** `field.sync_failing`, per phone, once a day. */
export function syncFailingAlerts(
  phones: FieldAlertCounts['phones'],
  day: string,
): Phase4DueAlert[] {
  return phones
    .filter(
      (p) =>
        p.failures >= t.syncFailedCalls &&
        p.failingSeconds !== null &&
        p.failingSeconds >= t.syncFailingMinutes * 60,
    )
    .map((p) => ({
      name: 'field.sync_failing' as const,
      subject: p.id,
      period: day,
      fields: {
        subject: p.id,
        failures: p.failures,
        minutes: Math.floor((p.failingSeconds ?? 0) / 60),
      },
    }));
}

/**
 * `field.uploads_pending`, once a day per subject: per company from the server's count (photos
 * stuck in their checks or abandoned), and per phone from its own report, when it synced within
 * the hour while holding a photo a day old (an upload that never began is invisible to the server).
 */
export function uploadsPendingAlerts(counts: FieldAlertCounts, day: string): Phase4DueAlert[] {
  const due: Phase4DueAlert[] = [];
  for (const u of counts.uploads) {
    const waiting = u.stuck + u.abandoned;
    if (waiting < t.uploadsWaiting) continue;
    due.push({
      name: 'field.uploads_pending',
      subject: u.code,
      period: day,
      fields: { subject: u.code, company: u.code, waiting, oldestHours: u.oldestHours },
    });
  }
  for (const p of counts.phones) {
    if (
      p.photosWaiting === null ||
      p.photosWaiting < 1 ||
      p.oldestPhotoMinutes === null ||
      p.oldestPhotoMinutes < t.uploadHours * 60 ||
      p.syncedSecondsAgo === null ||
      p.syncedSecondsAgo > t.phoneSyncedWithinMinutes * 60
    ) {
      continue;
    }
    due.push({
      name: 'field.uploads_pending',
      subject: p.id,
      period: day,
      fields: {
        subject: p.id,
        waiting: p.photosWaiting,
        oldestHours: Math.floor(p.oldestPhotoMinutes / 60),
      },
    });
  }
  return due;
}

/** `projects.reminders_failing`, per company, once for the run's day. */
export function remindersFailingAlerts(
  reminders: FieldAlertCounts['reminders'],
  runDay: string,
): Phase4DueAlert[] {
  return reminders
    .filter((r) => r.visits >= t.remindersUnsent || r.cmc >= t.remindersUnsent)
    .map((r) => ({
      name: 'projects.reminders_failing' as const,
      subject: r.code,
      period: runDay,
      fields: { subject: r.code, company: r.code, visits: r.visits, cmc: r.cmc },
    }));
}

/**
 * `job.problem` `late` for the reminders, once a day while it lasts: the run last finished more
 * than `remindersLateHours` ago. A run that never finished here is not late: its schedule may not
 * exist yet in this environment (as a Tally connector that never checked in is not silent).
 */
export function remindersLateAlerts(
  finishedAt: Date | null,
  now: Date,
  day: string,
): Phase4DueAlert[] {
  if (finishedAt === null) return [];
  if (now.getTime() - finishedAt.getTime() <= t.remindersLateHours * 60 * 60 * 1000) return [];
  return [
    {
      name: 'job.problem',
      subject: REMINDERS_JOB,
      period: day,
      fields: { job: REMINDERS_JOB, problem: 'late' },
    },
  ];
}

/** When the reminders run last finished, from the store; none when absent or unreadable. */
export async function remindersFinishedAt(keyValue: KeyValue): Promise<Date | null> {
  const raw = await keyValue.get(REMINDERS_FINISHED_KEY);
  if (raw === null) return null;
  const at = new Date(raw);
  return Number.isNaN(at.getTime()) ? null : at;
}

export interface Phase4AlertOptions {
  requestId: string;
  keyValue: KeyValue;
  alerts: AlertSink;
  now: Date;
  /** The database's counts; by default `app.field_alert_counts()` as `system:workers`. */
  readCounts?: (remindersRunAt: Date | null) => Promise<FieldAlertCounts>;
}

/**
 * The Phase 4 alerts of the hourly jobs check (docs/runs/phase4/g4-phase4-exit.md point 3): reads
 * when the reminders run last finished from the key-value store, and the database's counts as
 * `system:workers` through `app.field_alert_counts()` (`platform.jobs.check`, no company, no
 * person's grant), with that run's time while it is not late; raises each alert due once per
 * subject and day. A failed read rejects; the jobs check tells it as a problem of its own
 * (`job.problem`, `phase4-alerts`) and carries on.
 */
export async function runPhase4Alerts(
  options: Phase4AlertOptions,
): Promise<{ due: number; alerted: number }> {
  const { requestId, keyValue, now } = options;
  const day = istCalendarDate(now);
  const finishedAt = await remindersFinishedAt(keyValue);
  const late = remindersLateAlerts(finishedAt, now, day);
  // A late run's failures were told on its own day; only a run within the hours is read.
  const runAt = late.length === 0 ? finishedAt : null;
  const counts = await (
    options.readCounts ??
    ((at: Date | null) =>
      executeQuery(
        systemWorkersPrincipal(null),
        { entityIds: [], requestId },
        readFieldAlertCounts(at),
        { name: 'fieldAlertCounts' },
      ))
  )(runAt);
  const due = [
    ...syncFailingAlerts(counts.phones, day),
    ...uploadsPendingAlerts(counts, day),
    ...(runAt === null ? [] : remindersFailingAlerts(counts.reminders, istCalendarDate(runAt))),
    ...late,
  ];
  const alerted = await raiseOnce(due, options);
  logger.log('info', 'alerts.phase4_checked', { requestId, due: due.length, alerted });
  return { due: due.length, alerted };
}
