import { UNUSED_FILES_SWEEP_LIMIT } from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  recordUnusedFilesDeleted,
  retireUnusedFiles,
  unusedFilesDue,
  WORKSHOP_DEFAULTS,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import {
  companyIds,
  noCounts,
  RETIRED_AFTER_MS,
  sweepSource,
  type SweepCounts,
  type SweepSource,
} from './sweep-retired';

const HOUR_MS = 60 * 60 * 1000;

/** How long after it came a photo or signature no record names is dropped. */
export const UNUSED_AFTER_MS = WORKSHOP_DEFAULTS.retention.unusedFileDays * 24 * HOUR_MS;

export interface UnnamedSweepDeps {
  /** The environment's store, whose files the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /** How long the run keeps starting work; the next hour carries on. */
  budgetMs?: number;
  now?: () => Date;
}

/** The dropped files' counts, with how many this run refused. */
export interface UnusedSweepCounts extends SweepCounts {
  retired: number;
}

/** The photos and signatures no record names that the pass refused before `before`. */
function unusedFiles(before: Date): SweepSource {
  return {
    name: 'files.unused',
    limit: UNUSED_FILES_SWEEP_LIMIT,
    due: ({ principal, scope }, bucket) =>
      executeQuery(
        principal,
        scope,
        (ctx) => unusedFilesDue(ctx, bucket, before, UNUSED_FILES_SWEEP_LIMIT),
        { name: 'files.unused.due', pool: 'app_user' },
      ),
    record: ({ entityId, principal, scope }, fileIds) =>
      executeCommand(principal, scope, recordUnusedFilesDeleted, {
        entityId,
        fileIds,
        before: before.toISOString(),
      }),
  };
}

/**
 * The photos and signatures a person took for a record that never came, dropped by the hourly files
 * sweep (docs/05-database.md §7), for each company in turn in a request for that company alone. They
 * are refused `WORKSHOP_DEFAULTS.retention.unusedFileDays` after they came (`files.unused.retire`)
 * and deleted an hour or more later as the replaced files are (`sweepSource`): a record that comes
 * in between is refused, never left with a photo that is going.
 *
 * Every limit is held by the definers too, and a legal hold (`files.legal_hold`) stops it. A run
 * that ends early goes on where it stopped. A company that fails is logged and counted in `failed`,
 * the others have their turn, and the caller must not call the run a success. Without a store
 * nothing is refused or deleted.
 */
export async function sweepUnnamed(deps: UnnamedSweepDeps): Promise<UnusedSweepCounts> {
  const now = deps.now ?? (() => new Date());
  const log = deps.logger ?? appLogger;
  const { store, requestId } = deps;
  if (store === undefined) return { ...noCounts(), retired: 0 };
  const started = now().getTime();
  const until = started + (deps.budgetMs ?? Number.POSITIVE_INFINITY);
  const spent = () => now().getTime() >= until;

  const ids = await companyIds(requestId);
  const first = Math.floor(started / HOUR_MS) % Math.max(ids.length, 1);
  const companies = [...ids.slice(first), ...ids.slice(0, first)];

  const deleted = await sweepSource(unusedFiles(new Date(started - RETIRED_AFTER_MS)), {
    store,
    companies,
    requestId,
    log,
    spent,
  });
  let retired = 0;
  const before = new Date(started - UNUSED_AFTER_MS).toISOString();
  for (const entityId of companies) {
    const principal = systemWorkersPrincipal(entityId);
    const scope = { entityIds: [entityId], requestId };
    try {
      for (let more = true; more && !spent();) {
        const step = await executeCommand(principal, scope, retireUnusedFiles, {
          entityId,
          before,
        });
        retired += step.retired;
        more = step.more;
      }
    } catch (error) {
      deleted.failed += 1;
      log.log('error', 'files.unused_company_failed', {
        requestId,
        entityId,
        step: 'retire',
        error,
      });
    }
  }
  log.log('info', 'files.unnamed_run', { requestId, retired });
  return { ...deleted, retired };
}
