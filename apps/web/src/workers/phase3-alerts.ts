import {
  executeQuery,
  istCalendarDate,
  checkStockLedger,
  readStockAlertCounts,
  WORKSHOP_DEFAULTS,
  type KeyValue,
  type StockAlertCounts,
  type StockLedgerMismatch,
} from '@shakti/domain';
import { logger } from '../log';
import type { AlertName, AlertSink } from '../observability/alerts';
import { systemWorkersPrincipal } from './events/system-principal';
import { raiseOnce } from './phase2-alerts';

/**
 * The thresholds of the Phase 3 alerts (docs/runs/phase3/g3-phase3-exit.md point 2), in one place;
 * each alert fires at or above its threshold and stays silent below it. Each is a technical
 * default for the owner to confirm with the Sentry rule (DEPLOY §1 step 8); a change moves only when the owner is
 * told.
 */
export const PHASE3_ALERT_THRESHOLDS = {
  /**
   * `stock.eway_lapsed`, per company: at or above this many dispatches in transit whose latest
   * e-way bill has passed its validity. One: goods on the road without a valid bill can be held.
   */
  ewayLapsed: 1,
  /**
   * `stock.reservations_lapsing`, per company: at or above this many active holds ending within
   * `lapsingDays`, so a batch about to free its stock is seen before it lapses.
   */
  reservationsLapsing: 10,
  /** How far ahead a hold counts as ending: the reminder's own days before a hold ends (2). */
  lapsingDays: WORKSHOP_DEFAULTS.stock.reservationReminderDays,
  /**
   * `stock.backorder_old`, per company: at or above this many backorders queued `backorderDays`
   * days ago or more.
   */
  backordersOld: 1,
  /** How long a backorder waits before it is old (the design's 14 days, phase3.md §9.2). */
  backorderDays: 14,
  /**
   * `stock.ledger_mismatch`, per company: at or above this many bins and items whose balance
   * differs from the sum of their movements. One: the ledger and the balances must agree exactly.
   */
  ledgerRows: 1,
  /** The ledger check runs once a day, at the first jobs check from this hour in India (02:00). */
  ledgerCheckFromHourIst: 2,
} as const;

/**
 * Every field a Phase 3 alert may carry: company codes, counts and ages, never an item's name, a
 * customer, a quantity of stock or a value. A test holds every alert to it.
 */
export const PHASE3_ALERT_FIELD_KEYS = [
  'subject',
  'company',
  'dispatches',
  'oldestHours',
  'holds',
  'days',
  'backorders',
  'oldestDays',
  'rows',
] as const;

/** The Phase 3 alerts' names in `ALERT_NAMES`, for the Sentry rule (DEPLOY §1 step 8). */
export const PHASE3_ALERT_NAMES = [
  'stock.eway_lapsed',
  'stock.reservations_lapsing',
  'stock.backorder_old',
  'stock.ledger_mismatch',
] as const satisfies readonly AlertName[];

/**
 * The longest the Phase 3 alerts may take inside the jobs check, whose route has 30 seconds: one
 * read of counts, the nightly ledger check once a day, and a few raises, after the Phase 2 alerts'
 * fifteen. The ledger check's statement stops a little before, so the database stops with it.
 */
export const PHASE3_ALERTS_TIMEOUT_MS = 5_000;
export const PHASE3_LEDGER_STATEMENT_MS = 4_500;

/** The name a failed run of these alerts is told under, as a job's problem (`job.problem`). */
export const PHASE3_ALERTS_JOB = 'phase3-alerts';

/** Where the day of the last finished ledger check is kept, for two days. */
export const LEDGER_CHECKED_KEY = 'stock:ledger_check:day';
const LEDGER_CHECKED_SECONDS = 2 * 24 * 60 * 60;

type FieldKey = (typeof PHASE3_ALERT_FIELD_KEYS)[number];

/** A Phase 3 alert the counts call for, before the no-repeat rule. */
export interface Phase3DueAlert {
  name: AlertName;
  /** The company's code: the alert's fingerprint beside its name. */
  subject: string;
  /** The day in India it stands for. */
  period: string;
  /** Only `PHASE3_ALERT_FIELD_KEYS`, each a count, an age or a company's code. */
  fields: Readonly<Partial<Record<FieldKey, number | string>>>;
}

const t = PHASE3_ALERT_THRESHOLDS;
type Company = StockAlertCounts['companies'][number];

/** `stock.eway_lapsed`, per company, once a day. */
export function ewayLapsedAlerts(companies: readonly Company[], day: string): Phase3DueAlert[] {
  return companies
    .filter((c) => c.ewayLapsed >= t.ewayLapsed)
    .map((c) => ({
      name: 'stock.eway_lapsed' as const,
      subject: c.code,
      period: day,
      fields: {
        subject: c.code,
        company: c.code,
        dispatches: c.ewayLapsed,
        ...(c.ewayOldestHours === null ? {} : { oldestHours: c.ewayOldestHours }),
      },
    }));
}

/** `stock.reservations_lapsing`, per company, once a day. */
export function reservationsLapsingAlerts(
  companies: readonly Company[],
  day: string,
): Phase3DueAlert[] {
  return companies
    .filter((c) => c.reservationsLapsing >= t.reservationsLapsing)
    .map((c) => ({
      name: 'stock.reservations_lapsing' as const,
      subject: c.code,
      period: day,
      fields: {
        subject: c.code,
        company: c.code,
        holds: c.reservationsLapsing,
        days: t.lapsingDays,
      },
    }));
}

/** `stock.backorder_old`, per company, once a day. */
export function backorderOldAlerts(companies: readonly Company[], day: string): Phase3DueAlert[] {
  return companies
    .filter((c) => c.backordersOld >= t.backordersOld)
    .map((c) => ({
      name: 'stock.backorder_old' as const,
      subject: c.code,
      period: day,
      fields: {
        subject: c.code,
        company: c.code,
        backorders: c.backordersOld,
        ...(c.backorderOldestDays === null ? {} : { oldestDays: c.backorderOldestDays }),
      },
    }));
}

/**
 * `stock.ledger_mismatch`, per company the ledger check found out of step, once a day: the number
 * of bins and items and the company's code. A company the counts do not name (none, as every
 * company is listed) goes under its id.
 */
export function ledgerMismatchAlerts(
  mismatches: readonly StockLedgerMismatch[],
  companies: readonly Company[],
  day: string,
): Phase3DueAlert[] {
  const codes = new Map(companies.map((c) => [c.entityId, c.code]));
  return mismatches
    .filter((m) => m.rows >= t.ledgerRows)
    .map((m) => {
      const code = codes.get(m.entityId) ?? String(m.entityId);
      return {
        name: 'stock.ledger_mismatch' as const,
        subject: code,
        period: day,
        fields: { subject: code, company: code, rows: m.rows },
      };
    });
}

/** The hour in India of `now` (0 to 23). */
function istHour(now: Date): number {
  return new Date(now.getTime() + 330 * 60 * 1000).getUTCHours();
}

/**
 * Whether the ledger check is due: from 02:00 in India, once that day. A store that cannot be read
 * counts as not yet checked, so a fault repeats the check rather than skips it.
 */
export async function ledgerCheckDue(keyValue: KeyValue, now: Date): Promise<boolean> {
  if (istHour(now) < t.ledgerCheckFromHourIst) return false;
  try {
    return (await keyValue.get(LEDGER_CHECKED_KEY)) !== istCalendarDate(now);
  } catch {
    return true;
  }
}

export interface Phase3AlertOptions {
  requestId: string;
  keyValue: KeyValue;
  alerts: AlertSink;
  now: Date;
  /** The database's counts; by default `app.stock_alert_counts()` as `system:workers` (tests). */
  readCounts?: () => Promise<StockAlertCounts>;
  /** The ledger check; by default `app.stock_balance_check()` as `system:workers` (tests). */
  readLedger?: () => Promise<StockLedgerMismatch[]>;
}

/**
 * The Phase 3 alerts of the hourly jobs check (docs/runs/phase3/g3-phase3-exit.md point 2): reads
 * the database's counts as `system:workers` through `app.stock_alert_counts()`
 * (`platform.jobs.check`, no company, no person's grant) and raises each count alert due, once per
 * company and day; then, at the first check from 02:00 in India, reads the ledger check through
 * H1's `app.stock_balance_check()` on its own and raises its alert. A failed read rejects, and the
 * jobs check tells it as a problem of its own (`job.problem`, `phase3-alerts`) and carries on: a
 * failed count read raises nothing; a failed ledger check rejects only after the count alerts were
 * raised, and the day is not kept, so the next hour's check runs it again. No schedule of its own.
 */
export async function runPhase3Alerts(
  options: Phase3AlertOptions,
): Promise<{ due: number; alerted: number; ledgerChecked: boolean }> {
  const { requestId, keyValue, now } = options;
  const day = istCalendarDate(now);
  // The workers principal acts in no company; each read is named for its timing line.
  const scope = { entityIds: [], requestId };
  const counts = await (
    options.readCounts ??
    (() =>
      executeQuery(
        systemWorkersPrincipal(null),
        scope,
        readStockAlertCounts({ lapsingDays: t.lapsingDays, backorderDays: t.backorderDays }),
        { name: 'stockAlertCounts' },
      ))
  )();
  // The count alerts first, so a slow or failed ledger check never holds them back.
  const countsDue = [
    ...ewayLapsedAlerts(counts.companies, day),
    ...reservationsLapsingAlerts(counts.companies, day),
    ...backorderOldAlerts(counts.companies, day),
  ];
  let alerted = await raiseOnce(countsDue, options);
  const ledgerChecked = await ledgerCheckDue(keyValue, now);
  let ledgerDue = 0;
  if (ledgerChecked) {
    let mismatches: StockLedgerMismatch[];
    try {
      mismatches = await (
        options.readLedger ??
        (() =>
          // H1 grants the check to app_user alone: never on the reader pool.
          executeQuery(
            systemWorkersPrincipal(null),
            scope,
            (context) => checkStockLedger(context, { statementMs: PHASE3_LEDGER_STATEMENT_MS }),
            { name: 'stockLedgerCheck', pool: 'app_user' },
          ))
      )();
    } catch (error) {
      // The day is not kept, so the next check runs it again; the jobs check tells the failure.
      logger.log('info', 'alerts.phase3_checked', {
        requestId,
        due: countsDue.length,
        alerted,
        ledgerChecked: false,
      });
      throw error;
    }
    const due = ledgerMismatchAlerts(mismatches, counts.companies, day);
    ledgerDue = due.length;
    alerted += await raiseOnce(due, options);
    try {
      await keyValue.set(LEDGER_CHECKED_KEY, day, LEDGER_CHECKED_SECONDS);
    } catch (storeError) {
      logger.log('warn', 'alerts.not_kept', {
        requestId,
        alert: 'stock.ledger_mismatch',
        error: storeError,
      });
    }
  }
  const due = countsDue.length + ledgerDue;
  logger.log('info', 'alerts.phase3_checked', { requestId, due, alerted, ledgerChecked });
  return { due, alerted, ledgerChecked };
}
