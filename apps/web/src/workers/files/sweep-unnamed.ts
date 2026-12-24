import {
  PRINTED_KEYS_MAX,
  RENDERED_FILE_PURPOSES,
  UNUSED_FILES_SWEEP_LIMIT,
  type RenderedFilePurpose,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  printedKeysResume,
  printedKeysUnnamed,
  recordPrintedKeys,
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
  RETIRED_REFUSALS_PER_COMPANY,
  sweepSource,
  type SweepCounts,
  type SweepSource,
  type Turn,
} from './sweep-retired';

const HOUR_MS = 60 * 60 * 1000;

/** How long after it came a photo or signature no record names is dropped. */
export const UNUSED_AFTER_MS = WORKSHOP_DEFAULTS.retention.unusedFileDays * 24 * HOUR_MS;

/**
 * How old a printed paper's key must be before it goes: a print still running, or tried again by
 * the queue, stores its bytes before it records them.
 */
export const PRINTED_KEY_MIN_AGE_MS = 24 * HOUR_MS;

/** The most pages of keys one run lists in one company; the next hour goes on after them. */
export const PRINTED_PAGES_PER_COMPANY = 20;

/** The folders of printed papers in the order a run goes through them, that of their keys. */
const PRINTED_FOLDERS: readonly RenderedFilePurpose[] = [...RENDERED_FILE_PURPOSES].sort();

export interface UnnamedSweepDeps {
  /** The environment's store, whose files the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /** How long the run keeps starting work, shared by its two parts; the next hour carries on. */
  budgetMs?: number;
  now?: () => Date;
}

/** The dropped files' counts, with how many this run refused. */
export interface UnusedSweepCounts extends SweepCounts {
  retired: number;
}

export interface PrintedKeysCounts {
  companies: number;
  /** Keys no file row named whose bytes are gone. */
  deleted: number;
  /** Keys the store refused, each logged and met again on the next pass. */
  failures: number;
  /** Companies whose list or record failed, each logged and tried again the next hour. */
  failed: number;
}

export interface UnnamedSweepResult {
  unusedFiles: UnusedSweepCounts;
  printedKeys: PrintedKeysCounts;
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

/** The company's folder a key is in, or the first one when a run starts from the beginning. */
function folderAt(resumeKey: string | null): number {
  if (resumeKey === null) return 0;
  const at = PRINTED_FOLDERS.findIndex((purpose) => purpose === resumeKey.split('/')[1]);
  return Math.max(at, 0);
}

/**
 * One company's run over the keys of its printed papers, a page at a time from where the last run
 * stopped: a key stored over a day ago that no file row names is asked for once more by itself and
 * then deleted. Records the run when it removed or was refused something, or stopped before the end.
 */
async function sweepPrintedKeys(
  turn: Turn,
  run: {
    store: FileStore;
    log: Logger;
    now: () => Date;
    spent: () => boolean;
    counts: PrintedKeysCounts;
  },
): Promise<void> {
  const { entityId, principal, scope } = turn;
  const { store, log, now, spent, counts } = run;
  const startedAt = now();
  const resumed = await executeQuery(principal, scope, (ctx) => printedKeysResume(ctx, entityId), {
    name: 'files.printed_keys.resume',
    pool: 'app_user',
  });
  const unnamed = (keys: readonly string[]) =>
    executeQuery(
      principal,
      scope,
      (ctx) => printedKeysUnnamed(ctx, entityId, store.bucket, keys),
      { name: 'files.printed_keys.unnamed', pool: 'app_user' },
    );
  const oldest = startedAt.getTime() - PRINTED_KEY_MIN_AGE_MS;
  let folder = folderAt(resumed);
  let last = resumed;
  let after = resumed ?? undefined;
  let removed = 0;
  let failed = 0;
  let pages = 0;
  try {
    pass: while (folder < PRINTED_FOLDERS.length) {
      if (spent() || pages >= PRINTED_PAGES_PER_COMPANY) break;
      pages += 1;
      const prefix = `${String(entityId)}/${String(PRINTED_FOLDERS[folder])}/`;
      const page = await store.list(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: PRINTED_KEYS_MAX,
      });
      const old = page.keys.filter(
        ({ key, storedAt }) => key.startsWith(prefix) && storedAt.getTime() < oldest,
      );
      const orphans = await unnamed(old.map(({ key }) => key));
      for (const { key } of page.keys) {
        if (orphans.has(key)) {
          if (spent() || failed >= RETIRED_REFUSALS_PER_COMPANY) break pass;
          // A print given up on and sent again records its file in between, so it is asked again.
          if ((await unnamed([key])).has(key)) {
            try {
              await store.delete(key);
              removed += 1;
            } catch (error) {
              failed += 1;
              log.log('error', 'files.printed_key_delete_failed', {
                requestId: scope.requestId,
                entityId,
                key,
                error,
              });
            }
          }
        }
        last = key;
      }
      after = page.next;
      if (page.next === undefined) folder += 1;
      else last = page.next;
    }
  } finally {
    counts.deleted += removed;
    counts.failures += failed;
    const resumeKey = folder >= PRINTED_FOLDERS.length ? null : last;
    if (removed > 0 || failed > 0 || resumeKey !== resumed) {
      await executeCommand(principal, scope, recordPrintedKeys, {
        entityId,
        startedAt: startedAt.toISOString(),
        removed,
        failed,
        resumeKey,
      });
    }
  }
}

/**
 * What no record or file row names, deleted by the hourly files sweep (docs/05-database.md §7), for
 * each company in turn in a request for that company alone:
 *
 * 1. The photos and signatures a person took for a record that never came, refused
 *    `WORKSHOP_DEFAULTS.retention.unusedFileDays` after they came (`files.unused.retire`) and
 *    deleted an hour or more later as the replaced files are (`sweepSource`): a record that comes in
 *    between is refused, never left with a photo that is going.
 * 2. The bytes of printed papers whose file was never recorded, a day after they were stored: the
 *    keys under the company's folders of printed papers, and no other, are listed a page at a time.
 *
 * Every limit is held by the definers too, and a legal hold (`files.legal_hold`) stops both. A run
 * that ends early goes on where it stopped. A company that fails is logged and counted in `failed`,
 * the others have their turn, and the caller must not call the run a success. Without a store
 * nothing is refused or deleted.
 */
export async function sweepUnnamed(deps: UnnamedSweepDeps): Promise<UnnamedSweepResult> {
  const now = deps.now ?? (() => new Date());
  const log = deps.logger ?? appLogger;
  const { store, requestId } = deps;
  const printedKeys: PrintedKeysCounts = { companies: 0, deleted: 0, failures: 0, failed: 0 };
  if (store === undefined) return { unusedFiles: { ...noCounts(), retired: 0 }, printedKeys };
  const started = now().getTime();
  const until = started + (deps.budgetMs ?? Number.POSITIVE_INFINITY);
  const spent = () => now().getTime() >= until;
  // The dropped files' deletions leave the printed papers a third of the time.
  const filesUntil = started + ((deps.budgetMs ?? Number.POSITIVE_INFINITY) * 2) / 3;
  const filesSpent = () => now().getTime() >= filesUntil;

  const ids = await companyIds(requestId);
  const first = Math.floor(started / HOUR_MS) % Math.max(ids.length, 1);
  const companies = [...ids.slice(first), ...ids.slice(0, first)];
  const turnOf = (entityId: number): Turn => ({
    entityId,
    principal: systemWorkersPrincipal(entityId),
    scope: { entityIds: [entityId], requestId },
  });

  const deleted = await sweepSource(unusedFiles(new Date(started - RETIRED_AFTER_MS)), {
    store,
    companies,
    requestId,
    log,
    spent: filesSpent,
  });
  let retired = 0;
  for (const entityId of companies) {
    const { principal, scope } = turnOf(entityId);
    const before = new Date(started - UNUSED_AFTER_MS).toISOString();
    try {
      for (let more = true; more && !filesSpent(); ) {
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

  for (const entityId of companies) {
    if (spent()) break;
    printedKeys.companies += 1;
    try {
      await sweepPrintedKeys(turnOf(entityId), { store, log, now, spent, counts: printedKeys });
    } catch (error) {
      printedKeys.failed += 1;
      log.log('error', 'files.printed_keys_company_failed', { requestId, entityId, error });
    }
  }
  log.log('info', 'files.unnamed_run', { requestId, retired, printedKeys });
  return { unusedFiles: { ...deleted, retired }, printedKeys };
}
