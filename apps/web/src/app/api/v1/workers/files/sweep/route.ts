import { fileStore } from '../../../../../../files/store';
import { logger } from '../../../../../../log';
import { readTextWithin, WORKER_BODY_MAX_BYTES } from '../../../../../../request-body';
import { incomingRequestId } from '../../../../../../request-id';
import { sweepCalls } from '../../../../../../workers/calls/sweep-calls';
import { expireSelfies } from '../../../../../../workers/files/expire-selfies';
import { purgeImports } from '../../../../../../workers/files/purge-imports';
import { tellRefusedFiles } from '../../../../../../workers/files/refused-notice';
import { roundIsLate, roundStep } from '../../../../../../workers/files/stored-round';
import { runSweepSteps } from '../../../../../../workers/files/sweep-hour';
import { sweepRetiredFiles } from '../../../../../../workers/files/sweep-retired';
import { sweepAbandonedUploads } from '../../../../../../workers/files/sweep-uploads';
// DP1 the removal of expired privacy exports.
import { sweepErasedFiles } from '../../../../../../workers/privacy/erased-files-event';
import { sweepPrivacyExports } from '../../../../../../workers/privacy/sweep-exports';
import { recordJobOutcome } from '../../../../../../workers/job-streak';
import {
  FILES_SWEEP_PATH,
  fromSchedule,
  qstashConfig,
  verifyQStashSignature,
  workerUrl,
} from '../../../../../../workers/qstash';
import { NO_RETRY, workerFailure } from '../../../../../../workers/route-answers';

export const dynamic = 'force-dynamic';
/** Seconds; a run refuses at most a few hundred uploads a company. */
export const maxDuration = 60;

/**
 * How long each step keeps starting deletions, whatever the store does, inside the one end they all
 * share (`SWEEPS_UNTIL_MS`). An import purge clears at most twenty jobs a call, and the next hour's
 * run takes the rest of every step.
 */
const RETIRED_BUDGET_MS = 5_000;
const IMPORT_PURGE_BUDGET_MS = 30_000;
const CALLS_SWEEP_BUDGET_MS = 10_000;
const ROUND_BUDGET_MS = 10_000;
const SHORT_BUDGET_MS = 5_000;

/**
 * The hourly files sweep (docs/03-roadmap-appendix/phase1.md §6.3, docs/06-api.md §3.6): first the
 * bytes of replaced proof pages and guides, then of the package labels printed over 30 days ago
 * (`sweepRetiredFiles`, for both), then the abandoned uploads, the
 * import purge (audit SEC-1: import files deleted once their job ends or after a week, rows cleared
 * after the reconciliation period; `purgeImports`), the calls' upkeep, the privacy exports and
 * erased files (DP1), the selfies' retention (F4), and a step of the round that holds the store
 * against the rows (`runStoredRound`). Before any of it, what the store has refused to delete for two
 * days is told once (`tellRefusedFiles`, one read of the database), so a store that answers nothing is
 * told of too. The replaced files go first because a proof page prints a bank account in full; but a
 * step the last hour had no time for comes before them (`runSweepSteps`). A step that fails, or a
 * company whose list or record fails there, costs neither the other companies nor the later steps
 * their turn, and the run still answers a failure at its end; so it does when no whole round of the
 * store has ended for a week. Only the QStash schedule calls it,
 * every hour: every call must carry a valid signature for this route and body. The schedule asks
 * for no retries, so a run that fails answers 500 and is not tried again; that is harmless, as the
 * next hour's run carries on where it stopped; the third failed hour in a row
 * tells the owner (`recordJobOutcome`).
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const headers = { 'cache-control': 'no-store', 'x-request-id': requestId };
  const config = qstashConfig();
  if (config === undefined) return workerFailure('integration_unavailable', requestId, headers);

  const body = await readTextWithin(request, WORKER_BODY_MAX_BYTES);
  if (body === undefined) {
    logger.log('warn', 'files.sweep_too_large', { requestId });
    return workerFailure('validation_failed', requestId, { ...headers, ...NO_RETRY });
  }
  const signed = await verifyQStashSignature(
    config,
    request.headers.get('upstash-signature'),
    body,
    workerUrl(config, FILES_SWEEP_PATH),
  );
  if (!signed) {
    logger.log('warn', 'files.sweep_refused', { requestId });
    return workerFailure('unauthorized', requestId, headers);
  }

  const scheduled = fromSchedule(request.headers);
  const started = Date.now();
  try {
    const store = fileStore();
    // What the store has refused for two days: told once for each company and kind.
    let notDeleted: number | 'failed' = 'failed';
    try {
      notDeleted = await tellRefusedFiles({ store, requestId });
    } catch (error) {
      logger.log('error', 'files.refused_not_told', { requestId, error });
    }
    const call = { store, requestId };
    const done = await runSweepSteps(
      {
        retired: {
          budgetMs: RETIRED_BUDGET_MS,
          run: (budgetMs) => sweepRetiredFiles({ ...call, budgetMs }),
        },
        uploads: {
          budgetMs: SHORT_BUDGET_MS,
          run: (budgetMs) => sweepAbandonedUploads({ ...call, budgetMs }),
        },
        imports: {
          budgetMs: IMPORT_PURGE_BUDGET_MS,
          run: (budgetMs) => purgeImports({ ...call, budgetMs }),
        },
        // T3: unplaced dials closed and call recordings past retention removed (phase 2 design §6.3).
        calls: {
          budgetMs: CALLS_SWEEP_BUDGET_MS,
          run: (budgetMs) => sweepCalls({ ...call, budgetMs }),
        },
        // DP1: privacy exports past their expiry, or no longer named by their case.
        privacyExports: {
          budgetMs: SHORT_BUDGET_MS,
          run: (budgetMs) => sweepPrivacyExports({ ...call, budgetMs }),
        },
        // DP1: the files an erasure deleted whose bytes the store refused before.
        erasedFiles: {
          budgetMs: SHORT_BUDGET_MS,
          run: (budgetMs) => sweepErasedFiles({ ...call, budgetMs }),
        },
        // F4: check-in selfies past their days removed (phase 4 design §8.5).
        selfies: {
          budgetMs: SHORT_BUDGET_MS,
          run: (budgetMs) => expireSelfies({ ...call, budgetMs }),
        },
        // What lies in the store with no row, a few pages an hour.
        storedRound: {
          budgetMs: ROUND_BUDGET_MS,
          run: (budgetMs) => roundStep({ ...call, budgetMs }),
        },
      },
      { requestId, started },
    );
    const { uploads, retired: swept, ...rest } = done;
    const { packageLabels, ...retired } =
      typeof swept === 'string' ? { packageLabels: swept } : swept;
    const late = await roundIsLate(call);
    // Every step had its turn, but one failed, a company's files were not listed or recorded, or the
    // store has not been held against the rows for a week: the hour counts as failed, so one that keeps
    // failing reaches the owner.
    const failed =
      notDeleted === 'failed' ||
      late ||
      Object.values(done).includes('failed') ||
      (typeof swept !== 'string' && swept.failed + swept.packageLabels.failed > 0);
    if (failed) {
      logger.log('error', 'files.sweep_incomplete', { requestId, retired, packageLabels, late });
      await recordJobOutcome('files-sweep', 'failed', { requestId, scheduled });
      return workerFailure('internal', requestId, headers);
    }
    await recordJobOutcome('files-sweep', 'ok', { requestId, scheduled });
    return Response.json(
      {
        ...(typeof uploads === 'string' ? { uploads } : uploads),
        ...rest,
        ...(typeof swept === 'string' ? { retired: swept } : { retired }),
        packageLabels,
        notDeleted,
      },
      { headers },
    );
  } catch (error) {
    logger.log('error', 'files.sweep_failed', { requestId, error });
    await recordJobOutcome('files-sweep', 'failed', { requestId, scheduled });
    return workerFailure('internal', requestId, headers);
  }
}
