/**
 * The worker routes QStash calls on a timer, by the id of their schedule without its environment,
 * with the cron each runs on (UTC). `apps/web/scripts/qstash-schedule.ts` makes the schedules from
 * these crons, and each route's Sentry check-in names the same schedule, so a monitor expects a
 * call exactly when QStash makes one.
 */
export const JOB_SCHEDULES = {
  'outbox-publish': '* * * * *',
  // Seventeen minutes past each hour, away from the top of the hour other jobs favour.
  'files-sweep': '17 * * * *',
  // 21:30 UTC, three in the morning in India, when no one is calling.
  'lead-rescore': '30 21 * * *',
  // Half an hour after the rescoring.
  'duplicate-scan': '0 22 * * *',
  // Half an hour after the duplicate search, so the night's merges are in before old leads go.
  'lead-anonymise': '30 22 * * *',
  // Five minutes after midnight in India, when the day's last valid quotes have lapsed.
  'quote-expire': '35 18 * * *',
  // H2: a quarter of an hour after the quote expiry, still before the working day in India.
  'reservation-scan': '50 18 * * *',
  // 03:00 UTC, half past eight in the morning in India: the payments whose day it is are due before
  // the reminders look for them an hour later.
  'payments-due': '0 3 * * *',
  // FN3: 04:00 UTC, half past nine in the morning in India, so a customer reads it in working
  // hours (docs/03-roadmap-appendix/phase5.md §7.2).
  'payment-reminders': '0 4 * * *',
  'notification-scan': '*/5 * * * *',
  // Away from the top of the hour and from the sweep.
  'jobs-check': '41 * * * *',
  // Every minute: a delivery whose publish failed waits at most a minute or two (phase 2 §5.1).
  'webhook-sweep': '* * * * *',
  // U2: half past midnight UTC, six in the morning in India, before the stores open: the night's
  // receipts and issues are in when the reorder check drafts the day's purchase orders.
  'procurement-reorder': '30 0 * * *',
  // J9: half past noon UTC, six in the evening in India, the day before each visit: the day's
  // confirmations are in, and the customer has the evening to make ready.
  'project-reminders': '30 12 * * *',
  // AU1: 22:15 UTC, a quarter to four in the morning in India, after the night's other CRM jobs,
  // so an action type that fell under the rule asks for approval before the working day.
  'agent-demotion': '15 22 * * *',
  // D2: a quarter past each hour, away from the sweep and the check, for the e-way bills on the
  // road.
  'eway-watch': '15 * * * *',
  // AG3: 02:30 UTC, eight in the morning in India, the Chief of Staff's briefing, ready when the
  // working day starts.
  'chief-briefing': '30 2 * * *',
  // AG2: 02:00 UTC, half past seven in the morning in India, before the working day, so the
  // Project Orchestrator's suggestions are waiting when the project managers start.
  'orchestrator-scan': '0 2 * * *',
  // HR3: 19:00 UTC, half past midnight in India, so the month that has just ended is closed on its
  // next day; a missed day catches up (docs/03-roadmap-appendix/phase5.md §8.3).
  'incentive-close': '0 19 * * *',
} as const;

export type ScheduledRoute = keyof typeof JOB_SCHEDULES;

/**
 * Minutes after its expected time before a monitor counts a call as missed: three for the minute
 * schedule, ten for the five-minute scan, twenty for an hourly one and an hour for a daily one,
 * since QStash may retry a daily call and a run may hand on the rest.
 */
export function checkInMarginMinutes(job: ScheduledRoute): number {
  const [minute = '*', hour = '*'] = JOB_SCHEDULES[job].split(' ');
  if (minute === '*') return 3;
  if (minute.startsWith('*/')) return 10;
  if (hour === '*') return 20;
  return 60;
}
