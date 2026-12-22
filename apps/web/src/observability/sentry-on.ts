/** Whether error reporting is on: Sentry is loaded at all only with a DSN. */
export function sentryDsnSet(env: NodeJS.ProcessEnv = process.env): boolean {
  const dsn = env.SENTRY_DSN;
  return dsn !== undefined && dsn.trim() !== '';
}

/**
 * How long a report waits for Sentry to take its events. A serverless function may be frozen as
 * soon as it answers, so an alert or an error line is sent and flushed before the work that
 * raised it is over, rather than left to a transport that may never run (audit 2026-10, OPS-8).
 */
export const SENTRY_FLUSH_MS = 2_000;

/**
 * The alerts the owner is notified of through Sentry (docs/runbooks/deploy.md §1 step 8): the
 * rule in Sentry matches the message, which is the alert's name. Kept here, beside nothing that
 * logs, so the logger and the alert sink can both read the list.
 * - `outbox.dead_lettered`, `outbox.publisher_failing`: the outbox (incidents §2);
 * - `job.failing`: a scheduled worker route failed three calls in a row (`job`, `runs`);
 * - `job.problem`: a database job failed its last run, or has not run for longer than its period
 *   (`job`, `problem`);
 * - the Phase 2 alerts of the hourly jobs check (docs/03-roadmap-appendix/phase2.md §8.1), each
 *   once per subject and period, its thresholds in `PHASE2_ALERT_THRESHOLDS`
 *   (`apps/web/src/workers/phase2-alerts.ts`):
 *   - `webhooks.failing`: a provider's inbox rows failed in the last hour at or above the threshold
 *     (`provider`, `failed`);
 *   - `webhooks.backlog`: a provider's oldest waiting row has waited past the threshold
 *     (`provider`, `waiting`, `oldestMinutes`);
 *   - `whatsapp.quality_low`: a company's number at Low quality (`company`);
 *   - `whatsapp.budget_high`: the portfolio's messaging used at or above 80 % of its limit
 *     (`used`, `limit`);
 *   - `ai.spend_high`: a spender's spend today at or above 80 % of a daily cap, per agent and
 *     company or the group (`agent`, `company`, `spentPaise`, `capPaise`);
 *   - `ai.provider_failing`: an agent's runs the AI provider did not answer in the last hour at
 *     or above the threshold (`agent`, `unavailable`);
 *   - `voice.spend_high`: a person's voice minutes or spend today at or above 80 % of a daily cap
 *     (`person`, an id; `minutes`, `spentPaise` and their caps).
 * - G6's agent alerts (docs/runs/phase6/g6-phase6-exit.md points 4 and 6):
 *   - `agents.demoted`: an action type went back from Automatic to Needs approval by itself in a
 *     company (`agent`, `actionType`, `cause`, `entityId`; `subject`
 *     `<agent>:<actionType>:<entityId>`), raised by the event worker once every Executive is told
 *     (`apps/web/src/workers/agent-alerts.ts`);
 *   - `agents.eval_failed`: an agent's live eval failed on a nightly or dispatched run of the
 *     `agent-evals` workflow (`agent`, or `setup` when the run failed before the evals; `run`, the
 *     run's id), sent by `apps/web/scripts/eval-alert.ts`.
 * - G5's Phase 5 alerts, their thresholds in `PHASE5_ALERT_THRESHOLDS`
 *   (`apps/web/src/workers/phase5-alerts.ts`):
 *   - `finance.recon.queue_old`: a company's oldest voucher in the review queue has waited past
 *     the threshold, once a day (`company`, `waiting`, `oldestDays`);
 *   - `finance.reminders.failing`: a company's reminders failed in a run of the daily reminders,
 *     once for the run (`company`, `failed`);
 *   - `tally.connector.backlog`: a connector's outbox at or past the threshold, once per stretch
 *     (`subject`, the connector's id; `depth`; `companies`, its company codes);
 *   - `tally.connector.went_back`: Tally's counter for a company went back below the cursor (a
 *     restored backup), once per stretch (`subject`, the connector's id; `company`).
 */
export const ALERT_NAMES = [
  'outbox.dead_lettered',
  'outbox.publisher_failing',
  'job.failing',
  'job.problem',
  // G2's Phase 2 alerts (g2-alerts).
  'webhooks.failing',
  'webhooks.backlog',
  'whatsapp.quality_low',
  'whatsapp.budget_high',
  'ai.spend_high',
  'ai.provider_failing',
  'voice.spend_high',
  // G3's Phase 3 alerts (g3-phase3-exit): dispatches in transit on a lapsed e-way bill, holds
  // ending in bulk, backorders waiting 14 days, and the nightly ledger check finding a difference.
  'stock.eway_lapsed',
  'stock.reservations_lapsing',
  'stock.backorder_old',
  'stock.ledger_mismatch',
  // TC2: a Tally connector silent for thirty minutes, or holding rows it could not send.
  'tally.connector.silent',
  'tally.connector.rows_held',
  // G4's Phase 4 alerts (g4-phase4-exit): a phone's sync failing, field photos not arriving, and
  // the daily reminders run leaving reminders unsent.
  'field.sync_failing',
  'field.uploads_pending',
  'projects.reminders_failing',
  // G6: an agent's action type demoted by itself; an agent's live eval failed.
  'agents.demoted',
  'agents.eval_failed',
  // G5's Phase 5 alerts: the review queue over its age, a run's failed payment reminders, a
  // connector's outbox past its threshold, and a Tally company whose records went back.
  'finance.recon.queue_old',
  'finance.reminders.failing',
  'tally.connector.backlog',
  'tally.connector.went_back',
] as const;
export type AlertName = (typeof ALERT_NAMES)[number];
