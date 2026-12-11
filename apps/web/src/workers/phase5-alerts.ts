import {
  executeQuery,
  istCalendarDate,
  readFinanceAlertCounts,
  readTallyConnectorStretches,
  type FinanceAlertCounts,
  type KeyValue,
} from '@shakti/domain';
import { defaultAuthDeps } from '../auth/deps';
import { logger } from '../log';
import { sentryAlertSink, type AlertName, type AlertSink } from '../observability/alerts';
import { systemWorkersPrincipal } from './events/system-principal';
import { raiseOnce, rearm } from './phase2-alerts';

/**
 * The thresholds of the Phase 5 alerts (docs/runs/phase5/g5-phase5-exit.md point 8, question b),
 * in one place; each alert fires at or above its threshold and stays silent below it. Each is a
 * named default for the owner to confirm, changed here alone.
 */
export const PHASE5_ALERT_THRESHOLDS = {
  /**
   * `tally.connector.backlog`: a connector's outbox (its heartbeat's `queueDepth`, which
   * Integration health shows) at or above this many rows: about 50,000 vouchers waiting at 500 a
   * batch.
   */
  connectorBacklogRows: 100,
  /**
   * `finance.recon.queue_old`: a company's oldest voucher waiting in the review queue (unlinked, or
   * gone from Tally and not yet undone) has waited at least this many days.
   */
  reconQueueOldestDays: 3,
  /**
   * `finance.reminders.failing`: a company's reminders that failed in one run of the daily
   * reminders, at or above this many. Reminders the WhatsApp rules held back are not failures:
   * the run tries them again the next day by design.
   */
  remindersFailedPerRun: 1,
} as const;

/**
 * Every field a Phase 5 alert may carry: counts, ids and company codes, never a party's name, a
 * GSTIN, a phone or an amount. A test holds every alert to it.
 */
export const PHASE5_ALERT_FIELD_KEYS = [
  'subject',
  'company',
  'waiting',
  'oldestDays',
  'failed',
  'depth',
  'companies',
] as const;

/** The longest the Phase 5 alerts may take inside the jobs check (30 seconds in all). */
export const PHASE5_ALERTS_TIMEOUT_MS = 5_000;

/**
 * The period of an alert told once per stretch (`tally.connector.backlog`, `tally.connector.went_back`):
 * kept a week, as every no-repeat key is, and forgotten once the stretch ends (`rearm`).
 */
const STRETCH = 'stretch';

/** The name a failed run of these alerts is told under, as a job's problem (`job.problem`). */
export const PHASE5_ALERTS_JOB = 'phase5-alerts';

/** An alert the counts call for, before the no-repeat rule (`raiseOnce`). */
export interface Phase5DueAlert {
  name: AlertName;
  /** What it is about (a company's code): its Sentry fingerprint and its no-repeat key. */
  subject: string;
  /** The period it stands for: the day in India. */
  period: string;
  fields: Readonly<Partial<Record<(typeof PHASE5_ALERT_FIELD_KEYS)[number], number | string>>>;
}

const DAY_SECONDS = 24 * 60 * 60;

/** What the connector alerts read of each live connector (`readTallyConnectorStretches`). */
export interface ConnectorAlertFacts {
  connectorId: string;
  /** The outbox depth its last heartbeat reported; null before its first. */
  queueDepth: number | null;
  /** Its mapped companies' codes, each with whether Tally's counter went back (`tally_behind_bos`). */
  companies: readonly { code: string; wentBack: boolean }[];
}

/** A stretch alert's subject that cleared: its no-repeat key is forgotten (`rearm`). */
export interface ClearedStretch {
  name: AlertName;
  subject: string;
  period: string;
}

/**
 * `tally.connector.backlog` and `tally.connector.went_back`, each once per stretch: a connector's
 * outbox at or above its threshold (per connector), and a company whose Tally went back (per
 * connector and company code). Also answers the subjects that cleared, so each is told again the
 * next time it starts.
 */
export function connectorAlerts(connectors: readonly ConnectorAlertFacts[]): {
  due: Phase5DueAlert[];
  cleared: ClearedStretch[];
} {
  const due: Phase5DueAlert[] = [];
  const cleared: ClearedStretch[] = [];
  for (const c of connectors) {
    const codes = [...new Set(c.companies.map((m) => m.code))].sort();
    const depth = c.queueDepth ?? 0;
    if (depth >= PHASE5_ALERT_THRESHOLDS.connectorBacklogRows) {
      due.push({
        name: 'tally.connector.backlog',
        subject: c.connectorId,
        period: STRETCH,
        fields: { subject: c.connectorId, depth, companies: codes.join(',') },
      });
    } else {
      cleared.push({ name: 'tally.connector.backlog', subject: c.connectorId, period: STRETCH });
    }
    for (const code of codes) {
      const subject = `${c.connectorId}:${code}`;
      if (c.companies.some((m) => m.code === code && m.wentBack)) {
        due.push({
          name: 'tally.connector.went_back',
          subject,
          period: STRETCH,
          fields: { subject: c.connectorId, company: code },
        });
      } else {
        cleared.push({ name: 'tally.connector.went_back', subject, period: STRETCH });
      }
    }
  }
  return { due, cleared };
}

/** `finance.recon.queue_old`, per company, once a day: the review queue's oldest at its age. */
export function queueOldAlerts(
  companies: FinanceAlertCounts['companies'],
  day: string,
): Phase5DueAlert[] {
  const limit = PHASE5_ALERT_THRESHOLDS.reconQueueOldestDays * DAY_SECONDS;
  return companies
    .filter((c) => c.oldestWaitingSeconds !== null && c.oldestWaitingSeconds >= limit)
    .map((c) => ({
      name: 'finance.recon.queue_old' as const,
      subject: c.code,
      period: day,
      fields: {
        subject: c.code,
        company: c.code,
        waiting: c.waiting,
        oldestDays: Math.floor((c.oldestWaitingSeconds ?? 0) / DAY_SECONDS),
      },
    }));
}

/** `finance.reminders.failing`, per company of one run whose failed reminders reach the line. */
export function reminderFailureAlerts(
  failed: ReadonlyMap<number, number>,
  codes: ReadonlyMap<number, string>,
  runDate: string,
): Phase5DueAlert[] {
  return [...failed]
    .filter(([, n]) => n >= PHASE5_ALERT_THRESHOLDS.remindersFailedPerRun)
    .sort(([a], [b]) => a - b)
    .map(([entityId, n]) => {
      const code = codes.get(entityId) ?? String(entityId);
      return {
        name: 'finance.reminders.failing' as const,
        subject: code,
        period: runDate,
        fields: { subject: code, company: code, failed: n },
      };
    });
}

/** The review queue's counts as `system:workers`, through `app.finance_alert_counts()`. */
const readCountsAsWorkers = (requestId: string) => () =>
  executeQuery(systemWorkersPrincipal(null), { entityIds: [], requestId }, readFinanceAlertCounts, {
    name: 'financeAlertCounts',
  });

/** The live connectors' facts as `system:workers`, through `app.tally_connector_alerts()`. */
const readConnectorsAsWorkers = (requestId: string) => () =>
  executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId },
    readTallyConnectorStretches,
    { name: 'readTallyConnectorStretches' },
  );

export interface Phase5AlertOptions {
  requestId: string;
  keyValue: KeyValue;
  alerts: AlertSink;
  now: Date;
  /** The review queue's counts; by default `app.finance_alert_counts()` as `system:workers`. */
  readCounts?: () => Promise<FinanceAlertCounts>;
  /** The live connectors' facts; by default `app.tally_connector_alerts()` as `system:workers`. */
  readConnectors?: () => Promise<readonly ConnectorAlertFacts[]>;
}

/**
 * The Phase 5 alerts of the hourly jobs check: reads the review queue's counts and the live
 * connectors' facts as `system:workers` (`platform.jobs.check`, no company, no person's grant),
 * forgets each stretch that ended, and raises each alert due once per subject and period (a day,
 * or a stretch). A failed read rejects; `checkPhase5Alerts` tells it.
 */
export async function runPhase5Alerts(
  options: Phase5AlertOptions,
): Promise<{ due: number; alerted: number }> {
  const day = istCalendarDate(options.now);
  const counts = await (options.readCounts ?? readCountsAsWorkers(options.requestId))();
  const connectors = await (options.readConnectors ?? readConnectorsAsWorkers(options.requestId))();
  const stretches = connectorAlerts(connectors);
  await rearm(stretches.cleared, options);
  const due = [...queueOldAlerts(counts.companies, day), ...stretches.due];
  const alerted = await raiseOnce(due, options);
  logger.log('info', 'alerts.phase5_checked', {
    requestId: options.requestId,
    due: due.length,
    alerted,
  });
  return { due: due.length, alerted };
}

/**
 * The jobs check's one call (`runJobsCheck`): the Phase 5 alerts within `PHASE5_ALERTS_TIMEOUT_MS`.
 * A fault or a run past its time never fails the check: it is logged and told once a day as a
 * problem of its own (`phase5-alerts`, `failed`) through the check's own `tell`.
 */
export async function checkPhase5Alerts(
  options: Phase5AlertOptions & {
    tell: (job: string, state: string, since: string) => Promise<void>;
    timeoutMs?: number;
  },
): Promise<{ alerted: number; failed: boolean }> {
  const timeoutMs = options.timeoutMs ?? PHASE5_ALERTS_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const run = await Promise.race([
      runPhase5Alerts(options),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`the Phase 5 alerts took longer than ${String(timeoutMs)} ms`));
        }, timeoutMs);
      }),
    ]);
    return { alerted: run.alerted, failed: false };
  } catch (error) {
    logger.log('warn', 'jobs.problem', {
      requestId: options.requestId,
      job: PHASE5_ALERTS_JOB,
      state: 'failed',
      error,
    });
    await options.tell(PHASE5_ALERTS_JOB, 'failed', istCalendarDate(options.now));
    return { alerted: 0, failed: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The daily reminders' one report line (`runPaymentReminders`): each company whose reminders
 * failed in this run, by its company code (read as `system:workers` through
 * `app.finance_alert_counts()`; its id when that read fails), told once for the run's day
 * (`finance.reminders.failing` through `raiseOnce`), however many hand-overs or retries of the run
 * report failures. Answers how many it raised; it never rejects, so the run's own answer stands.
 */
export async function reportReminderFailures(
  failed: ReadonlyMap<number, number>,
  options: {
    requestId?: string | undefined;
    runDate: string;
    alerts?: AlertSink | undefined;
    keyValue?: KeyValue | undefined;
    readCounts?: () => Promise<FinanceAlertCounts>;
  },
): Promise<number> {
  if (![...failed.values()].some((n) => n >= PHASE5_ALERT_THRESHOLDS.remindersFailedPerRun)) {
    return 0;
  }
  const codes = new Map<number, string>();
  try {
    const counts = await (options.readCounts ?? readCountsAsWorkers(options.requestId ?? ''))();
    for (const c of counts.companies) codes.set(c.entityId, c.code);
  } catch (error) {
    logger.log('warn', 'finance.reminders_codes_unread', { requestId: options.requestId, error });
  }
  const due = reminderFailureAlerts(failed, codes, options.runDate);
  try {
    return await raiseOnce(due, {
      requestId: options.requestId ?? '',
      keyValue: options.keyValue ?? defaultAuthDeps().keyValue,
      alerts: options.alerts ?? sentryAlertSink,
    });
  } catch (error) {
    logger.log('warn', 'finance.reminders_alert_failed', { requestId: options.requestId, error });
    return 0;
  }
}
