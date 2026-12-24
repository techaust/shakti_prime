import {
  PACKAGE_LABELS_SWEEP_LIMIT,
  RETIRED_FILES_SWEEP_LIMIT,
  type Principal,
  type RetiredFileDueDto,
} from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  expirePackageLabels,
  packageLabelsDue,
  recordRetiredFilesDeleted,
  retiredFilesDue,
  WORKSHOP_DEFAULTS,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

const HOUR_MS = 60 * 60 * 1000;

/**
 * How long after a file was replaced the sweep deletes its key again and records it deleted: far
 * past a render still running when the file was retired, whose late bytes would otherwise stay
 * under a key already recorded as gone.
 */
export const RETIRED_AFTER_MS = HOUR_MS;

/** How long after it was stored a package label's file is deleted. */
export const PACKAGE_LABELS_AFTER_MS = WORKSHOP_DEFAULTS.retention.packageLabelDays * 24 * HOUR_MS;

/**
 * How many files of one kind the store may refuse in one company before the run leaves that kind of
 * the company for the next hour, so what it keeps refusing never uses up the others' time.
 */
export const RETIRED_REFUSALS_PER_COMPANY = 3;

/**
 * The part of the run's time kept for the package labels: the replaced files stop starting
 * deletions before it, and the labels have at least this much from the moment they start, so
 * replaced files a store keeps refusing slowly never cost the labels every hour.
 */
export const PACKAGE_LABELS_SHARE = 0.4;

export interface RetiredSweepDeps {
  /** The environment's store, whose files the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /**
   * How long the run keeps starting companies and deletions, over both kinds of file; the next
   * hour's run carries on.
   */
  budgetMs?: number;
  now?: () => Date;
}

/** What the run did to one kind of file. */
export interface SweepCounts {
  companies: number;
  /** Files whose bytes are gone and which are recorded deleted. */
  deleted: number;
  /** Files the store refused, each logged by its ids and left for the next hour. */
  failures: number;
  /**
   * Companies whose list or record failed, each logged by its id and tried again the next hour. The
   * run goes on without them, and its caller must not call it a success.
   */
  failed: number;
  /**
   * Of the companies the run came to, those it left with files still due: more than one run lists,
   * refused, not recorded, or out of time. A backlog shows here hour after hour.
   */
  waiting: number;
}

/** The replaced files' counts, with the package labels' beside them. */
export interface RetiredSweepResult extends SweepCounts {
  packageLabels: SweepCounts;
}

export const noCounts = (): SweepCounts => ({
  companies: 0,
  deleted: 0,
  failures: 0,
  failed: 0,
  waiting: 0,
});

/** The one company a turn acts for, as the worker. */
export interface Turn {
  entityId: number;
  principal: Principal;
  scope: { entityIds: number[]; requestId: string };
}

/** One kind of file the sweep deletes: how a company's due files are read and recorded deleted. */
export interface SweepSource {
  /** The start of its log lines' names: `<name>_delete_failed`, `<name>_run`. */
  name: 'files.retired' | 'files.package_labels' | 'files.unused';
  /** The most files one list answers: a full one means there may be more. */
  limit: number;
  /** The files due, each with a second key where the checks kept a changed copy beside the upload. */
  due: (
    turn: Turn,
    bucket: string,
  ) => Promise<(RetiredFileDueDto & { originalKey?: string | null })[]>;
  record: (turn: Turn, fileIds: string[]) => Promise<{ deleted: number }>;
}

/** The files a newer one replaced (`files.document.retire`) before `before`. */
function replacedFiles(before: Date): SweepSource {
  return {
    name: 'files.retired',
    limit: RETIRED_FILES_SWEEP_LIMIT,
    due: ({ principal, scope }, bucket) =>
      executeQuery(
        principal,
        scope,
        (ctx) => retiredFilesDue(ctx, bucket, before, RETIRED_FILES_SWEEP_LIMIT),
        { name: 'files.retired.due' },
      ),
    record: ({ entityId, principal, scope }, fileIds) =>
      executeCommand(principal, scope, recordRetiredFilesDeleted, {
        entityId,
        fileIds,
        before: before.toISOString(),
      }),
  };
}

/** The package label files stored before `before`; the database refuses one under 30 days old. */
function packageLabels(before: Date): SweepSource {
  return {
    name: 'files.package_labels',
    limit: PACKAGE_LABELS_SWEEP_LIMIT,
    due: ({ principal, scope }, bucket) =>
      executeQuery(
        principal,
        scope,
        (ctx) => packageLabelsDue(ctx, bucket, before, PACKAGE_LABELS_SWEEP_LIMIT),
        { name: 'files.package_labels.due' },
      ),
    record: ({ entityId, principal, scope }, fileIds) =>
      executeCommand(principal, scope, expirePackageLabels, {
        entityId,
        fileIds,
        before: before.toISOString(),
      }),
  };
}

/** Every company's id, archived ones too, each asked for in a request of its own. */
export async function companyIds(requestId: string): Promise<number[]> {
  const ids: number[] = [];
  for (let entityId = 1; ; entityId += 1) {
    const standing = await executeQuery(
      systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId },
      (ctx) => companyStanding(ctx, entityId),
      { name: 'files.retired.company' },
    );
    if (standing === 'missing') return ids;
    ids.push(entityId);
  }
}

/**
 * One kind of file, for each company in turn in a request for that company alone: the store deletes
 * the bytes first, and only then is the file recorded deleted, so what the store refuses, or a run
 * that stops half way, is due again the next hour. A company is left after a few refusals of this
 * kind of file (`RETIRED_REFUSALS_PER_COMPANY`). One whose list or record fails is logged and
 * counted, and costs no other company its turn: its files are due again the next hour, and a key
 * already deleted is no error to the store.
 */
export async function sweepSource(
  source: SweepSource,
  run: {
    store: FileStore;
    companies: readonly number[];
    requestId: string;
    log: Logger;
    spent: () => boolean;
  },
): Promise<SweepCounts> {
  const { store, requestId, log, spent } = run;
  const counts: SweepCounts = noCounts();
  const attempt = async <T>(entityId: number, step: string, work: () => Promise<T>) => {
    try {
      return await work();
    } catch (error) {
      counts.failed += 1;
      log.log('error', `${source.name}_company_failed`, { requestId, entityId, step, error });
      return undefined;
    }
  };
  for (const entityId of run.companies) {
    if (spent()) break;
    const turn: Turn = {
      entityId,
      principal: systemWorkersPrincipal(entityId),
      scope: { entityIds: [entityId], requestId },
    };
    counts.companies += 1;
    const gone: string[] = [];
    let refused = 0;
    const due = await attempt(entityId, 'list', () => source.due(turn, store.bucket));
    if (due === undefined) continue;
    for (const file of due) {
      if (spent() || refused >= RETIRED_REFUSALS_PER_COMPANY) break;
      try {
        await store.delete(file.key);
        if (typeof file.originalKey === 'string') await store.delete(file.originalKey);
        gone.push(file.fileId);
      } catch (error) {
        refused += 1;
        counts.failures += 1;
        log.log('error', `${source.name}_delete_failed`, {
          requestId,
          entityId,
          fileId: file.fileId,
          error,
        });
      }
    }
    const recorded =
      gone.length === 0 ||
      (await attempt(entityId, 'record', async () => {
        counts.deleted += (await source.record(turn, gone)).deleted;
        return true;
      })) === true;
    if (due.length >= source.limit || gone.length < due.length || !recorded) counts.waiting += 1;
  }
  log.log('info', `${source.name}_run`, { requestId, ...counts });
  return counts;
}

/**
 * The bytes the hourly files sweep deletes by a rule of the file's own, two kinds in turn:
 *
 * 1. The files a newer one replaced (`files.document.retire`: a company's earlier proof pages, each
 *    printing its bank account in full, and the earlier editions of its role guides). The render
 *    worker deletes them at once; the sweep deletes each key again and records it
 *    (`files.document.record_deleted`), so a deletion the store refused is tried again, hour after
 *    hour, until it is done. Bytes a live file still uses are never deleted
 *    (`app.retired_files_due()`).
 * 2. The labels of a dispatch's packages, which name the customer and the place,
 *    `WORKSHOP_DEFAULTS.retention.packageLabelDays` after they were stored
 *    (`files.package_label.expire`); `app.package_labels_due()` offers no other file, and none
 *    younger than the same days by the database's clock.
 *
 * The replaced files go first in every company, because a proof page prints a bank account in full.
 * A file the store refuses is never recorded deleted. Slow or refused files cannot hold the others
 * back: each hour starts at the next company, takes a company's files in an order of that hour's
 * own, leaves a company after a few refusals of one kind, and keeps the labels a part of the time
 * (`PACKAGE_LABELS_SHARE`). A company whose list or record fails is counted in `failed` and the
 * others have their turn; the route then answers a failure. Without a store the files wait.
 */
export async function sweepRetiredFiles(deps: RetiredSweepDeps): Promise<RetiredSweepResult> {
  const now = deps.now ?? (() => new Date());
  const started = now().getTime();
  const store = deps.store;
  if (store === undefined) return { ...noCounts(), packageLabels: noCounts() };
  const budgetMs = deps.budgetMs ?? Number.POSITIVE_INFINITY;
  const labelsMs = (deps.budgetMs ?? 0) * PACKAGE_LABELS_SHARE;
  const from = (at: number) => () => now().getTime() >= at;

  const ids = await companyIds(deps.requestId);
  const first = Math.floor(started / HOUR_MS) % Math.max(ids.length, 1);
  const run = {
    store,
    companies: [...ids.slice(first), ...ids.slice(0, first)],
    requestId: deps.requestId,
    log: deps.logger ?? appLogger,
  };
  const replaced = await sweepSource(replacedFiles(new Date(started - RETIRED_AFTER_MS)), {
    ...run,
    spent: from(started + budgetMs - labelsMs),
  });
  const labels = await sweepSource(packageLabels(new Date(started - PACKAGE_LABELS_AFTER_MS)), {
    ...run,
    spent: from(Math.max(started + budgetMs, now().getTime() + labelsMs)),
  });
  return { ...replaced, packageLabels: labels };
}
