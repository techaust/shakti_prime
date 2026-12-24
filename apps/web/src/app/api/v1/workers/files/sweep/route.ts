import { fileStore } from '../../../../../../files/store';
import { logger } from '../../../../../../log';
import { readTextWithin, WORKER_BODY_MAX_BYTES } from '../../../../../../request-body';
import { incomingRequestId } from '../../../../../../request-id';
import { sweepCalls } from '../../../../../../workers/calls/sweep-calls';
import { expireSelfies } from '../../../../../../workers/files/expire-selfies';
import { purgeImports } from '../../../../../../workers/files/purge-imports';
import { sweepRetiredFiles } from '../../../../../../workers/files/sweep-retired';
import { sweepUnnamed } from '../../../../../../workers/files/sweep-unnamed';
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
 * How long the sweep of the replaced files, then of the package labels past their days, keeps
 * starting deletions, before anything else.
 */
const RETIRED_BUDGET_MS = 5_000;

/**
 * How long a run keeps starting import purges after the sweep, well inside `maxDuration`: a call
 * clears at most twenty jobs, and the next hour's run takes the rest.
 */
const IMPORT_PURGE_BUDGET_MS = 30_000;

/** How long the calls' upkeep keeps starting companies after the purge (`sweepCalls`). */
const CALLS_SWEEP_BUDGET_MS = 10_000;

/** How long the selfies' retention keeps starting companies after the calls (`expireSelfies`). */
const SELFIES_BUDGET_MS = 5_000;

/**
 * How long the sweep of what no record or file row names keeps starting work, last of all: this
 * much, or what is left of `RUN_WORK_MS` when the steps before it took long. An hour it is passed by
 * costs nothing, since it goes on where it stopped.
 */
const UNNAMED_BUDGET_MS = 6_000;
/** The part of `maxDuration` after which a run starts nothing more. */
const RUN_WORK_MS = 52_000;

/**
 * The hourly files sweep (docs/03-roadmap-appendix/phase1.md §6.3, docs/06-api.md §3.6): first the
 * bytes of replaced proof pages and guides, then of the package labels printed over 30 days ago
 * (`sweepRetiredFiles`, for both), then the abandoned uploads, the
 * import purge (audit SEC-1: import files deleted once their job ends or after a week, rows cleared
 * after the reconciliation period; `purgeImports`), the calls' upkeep, the privacy exports and
 * erased files (DP1), the selfies' retention (F4), and last what nothing names (`sweepUnnamed`): the
 * photos and signatures taken for a record that never came, 60 days on, and the bytes of printed
 * papers whose file was never recorded. The replaced files go first because a proof
 * page prints a bank account in full and their time is short and fixed: a later step that fails or
 * runs to the route's limit then never costs them their hour. A company whose list or record fails
 * there costs neither the other companies nor the later steps theirs, and the run still answers a
 * failure at its end. Only the QStash schedule calls it,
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
    const { packageLabels, ...retired } = await sweepRetiredFiles({
      store,
      requestId,
      budgetMs: RETIRED_BUDGET_MS,
    });
    const swept = await sweepAbandonedUploads({ store, requestId });
    const imports = await purgeImports({ store, requestId, budgetMs: IMPORT_PURGE_BUDGET_MS });
    // T3: unplaced dials closed and call recordings past retention removed (phase 2 design §6.3).
    const calls = await sweepCalls({ store, requestId, budgetMs: CALLS_SWEEP_BUDGET_MS });
    // DP1: privacy exports past their expiry, or no longer named by their case.
    const privacyExports = await sweepPrivacyExports({ store, requestId });
    // DP1: the files an erasure deleted whose bytes the store refused before.
    const erasedFiles = await sweepErasedFiles({ store, requestId });
    // F4: check-in selfies past their days removed (phase 4 design §8.5).
    const selfies = await expireSelfies({ store, requestId, budgetMs: SELFIES_BUDGET_MS });
    const unnamed = await sweepUnnamed({
      store,
      requestId,
      budgetMs: Math.min(UNNAMED_BUDGET_MS, RUN_WORK_MS - (Date.now() - started)),
    });
    // Every step had its turn, but a company's files were not listed or recorded: the hour counts as
    // failed, so one that keeps failing reaches the owner.
    if (
      retired.failed +
        packageLabels.failed +
        unnamed.unusedFiles.failed +
        unnamed.printedKeys.failed >
      0
    ) {
      logger.log('error', 'files.sweep_incomplete', {
        requestId,
        retired,
        packageLabels,
        ...unnamed,
      });
      await recordJobOutcome('files-sweep', 'failed', { requestId, scheduled });
      return workerFailure('internal', requestId, headers);
    }
    await recordJobOutcome('files-sweep', 'ok', { requestId, scheduled });
    return Response.json(
      {
        ...swept,
        imports,
        calls,
        privacyExports,
        erasedFiles,
        selfies,
        retired,
        packageLabels,
        ...unnamed,
      },
      { headers },
    );
  } catch (error) {
    logger.log('error', 'files.sweep_failed', { requestId, error });
    await recordJobOutcome('files-sweep', 'failed', { requestId, scheduled });
    return workerFailure('internal', requestId, headers);
  }
}
