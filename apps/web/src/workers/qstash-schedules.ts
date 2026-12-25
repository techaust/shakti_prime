import {
  DUPLICATE_SCAN_PATH,
  FILES_SWEEP_PATH,
  JOBS_CHECK_PATH,
  LEAD_ANONYMISE_PATH,
  LEAD_RESCORE_PATH,
  NOTIFICATION_SCAN_PATH,
  OUTBOX_PUBLISH_PATH,
  QUOTE_EXPIRE_PATH,
  AGENT_DEMOTION_PATH,
  ORCHESTRATOR_SCAN_PATH,
  RESERVATION_SCAN_PATH,
  PAYMENT_REMINDERS_PATH,
  PAYMENTS_DUE_PATH,
  WEBHOOK_SWEEP_PATH,
  PROCUREMENT_REORDER_PATH,
  PROJECT_REMINDERS_PATH,
  EWAY_WATCH_PATH,
  CHIEF_BRIEFING_PATH,
  INCENTIVE_CLOSE_PATH,
} from './qstash';
import { JOB_SCHEDULES, type ScheduledRoute } from './schedules';

/** The hosted environments, each with its own schedules on the one QStash account. */
export const HOSTED_ENVIRONMENTS = ['dev', 'staging', 'production'] as const;
export type HostedEnvironment = (typeof HOSTED_ENVIRONMENTS)[number];

export function hostedEnvironment(value: string | undefined): HostedEnvironment | undefined {
  return HOSTED_ENVIRONMENTS.find((name) => name === value);
}

/**
 * Removes a blank `QSTASH_URL` from `env`, as if it were unset (a `.env` line `QSTASH_URL=`). Given
 * no address, the QStash client reads `QSTASH_URL` from the environment itself and takes an empty
 * value as its address, so every call fails with "Invalid URL"; unset, it uses its own default
 * address. Returns whether it removed one.
 */
export function unsetBlankQStashUrl(env: NodeJS.ProcessEnv): boolean {
  if (env.QSTASH_URL?.trim() !== '') return false;
  delete env.QSTASH_URL;
  return true;
}

/** One QStash schedule, as `apps/web/scripts/qstash-schedule.ts` creates or updates it. */
export interface QStashSchedule {
  /** `<route>-<environment>`, so one environment's run never overwrites another's. */
  scheduleId: string;
  route: ScheduledRoute;
  destination: string;
  cron: string;
  retries: number;
  timeout: number;
}

/**
 * Each timed worker route: its path, how often QStash retries a failed call and how long a call
 * may take, in seconds. A job that runs every minute, five minutes or hour is not retried, since
 * the next call covers a missed one; a nightly or daily job is retried three times.
 */
const ROUTES: Record<ScheduledRoute, { path: string; retries: number; timeout: number }> = {
  'outbox-publish': { path: OUTBOX_PUBLISH_PATH, retries: 0, timeout: 30 },
  'files-sweep': { path: FILES_SWEEP_PATH, retries: 0, timeout: 60 },
  'lead-rescore': { path: LEAD_RESCORE_PATH, retries: 3, timeout: 60 },
  'duplicate-scan': { path: DUPLICATE_SCAN_PATH, retries: 3, timeout: 60 },
  'lead-anonymise': { path: LEAD_ANONYMISE_PATH, retries: 3, timeout: 60 },
  'quote-expire': { path: QUOTE_EXPIRE_PATH, retries: 3, timeout: 60 },
  'reservation-scan': { path: RESERVATION_SCAN_PATH, retries: 3, timeout: 60 },
  'payments-due': { path: PAYMENTS_DUE_PATH, retries: 3, timeout: 60 },
  'payment-reminders': { path: PAYMENT_REMINDERS_PATH, retries: 3, timeout: 60 },
  'notification-scan': { path: NOTIFICATION_SCAN_PATH, retries: 0, timeout: 60 },
  'jobs-check': { path: JOBS_CHECK_PATH, retries: 0, timeout: 30 },
  'webhook-sweep': { path: WEBHOOK_SWEEP_PATH, retries: 0, timeout: 30 },
  // U2 reorder drafts.
  'procurement-reorder': { path: PROCUREMENT_REORDER_PATH, retries: 3, timeout: 60 },
  // J9 visit reminders.
  'project-reminders': { path: PROJECT_REMINDERS_PATH, retries: 3, timeout: 60 },
  // AU1 the nightly demotion check.
  'agent-demotion': { path: AGENT_DEMOTION_PATH, retries: 3, timeout: 60 },
  // AG2
  'orchestrator-scan': { path: ORCHESTRATOR_SCAN_PATH, retries: 3, timeout: 60 },
  // D2: the hourly e-way bill watch; the next hour's call covers a missed one.
  'eway-watch': { path: EWAY_WATCH_PATH, retries: 0, timeout: 60 },
  // AG3: the morning briefing; a retry records nothing twice (keyed by the company and the day).
  'chief-briefing': { path: CHIEF_BRIEFING_PATH, retries: 3, timeout: 60 },
  // HR3 the daily incentive close.
  'incentive-close': { path: INCENTIVE_CLOSE_PATH, retries: 3, timeout: 60 },
};

/**
 * Every schedule an environment needs, on its site (`siteUrl` is any address there, such as the
 * publisher's), on the crons of `JOB_SCHEDULES` that the routes' Sentry check-ins also read.
 */
export function qstashSchedules(environment: HostedEnvironment, siteUrl: string): QStashSchedule[] {
  return (Object.keys(JOB_SCHEDULES) as ScheduledRoute[]).map((route) => ({
    scheduleId: `${route}-${environment}`,
    route,
    destination: new URL(ROUTES[route].path, siteUrl).toString(),
    cron: JOB_SCHEDULES[route],
    retries: ROUTES[route].retries,
    timeout: ROUTES[route].timeout,
  }));
}
