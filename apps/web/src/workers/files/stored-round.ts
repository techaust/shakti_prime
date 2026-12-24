import {
  EntityIdSchema,
  FilePurposeSchema,
  STANDING_KEYS_MAX,
  UNHELD_AFTER_DAYS,
  type FilePurpose,
  type StoredRoundCounts,
} from '@shakti/contracts';
import {
  deleteUnheldFile,
  executeCommand,
  executeQuery,
  recordStoredRound,
  storedKeysStanding,
  storedRoundState,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { s3Settings } from '../../files/store';
import { systemWorkersPrincipal } from '../events/system-principal';
import { mediaOrphanSweepOn } from '../whatsapp-media-retention';
import { REFUSALS_PER_COMPANY } from './refusals';

const HOUR_MS = 60 * 60 * 1000;

/** Pages of the store's listing an hour's run looks at, `STANDING_KEYS_MAX` keys each. */
export const ROUND_PAGES = 10;

/** A finished round is started again this long after it ended, so a small store is listed once a day. */
export const ROUND_EVERY_MS = 20 * HOUR_MS;

export interface StoredRoundDeps {
  store: FileStore | undefined;
  requestId: string;
  /** Whether this environment owns the bucket (`ownsBucket`); without it the round only counts. */
  owned: boolean;
  /** The kinds of file the round counts and never deletes, their own switch being off. */
  countOnly?: ReadonlySet<FilePurpose>;
  logger?: Logger;
  /** Start no page and no deletion after this long; the next hour's run carries on. */
  budgetMs?: number;
  pages?: number;
  pageSize?: number;
  now?: () => Date;
}

export interface StoredRoundResult {
  /** `resting`: the last round ended less than `ROUND_EVERY_MS` ago, and nothing was listed. */
  round: 'resting' | 'under_way' | 'finished';
  /** Whether this run could delete: `false` on the first round, or where the rows are not trusted. */
  deletes: boolean;
  listed: number;
  deleted: number;
  refused: number;
  /** Files with no row that this run left because of their company's legal hold. */
  held: number;
}

/**
 * Whether a bucket is this environment's own: the one its files stack makes for it
 * (`infra/aws/files.yaml`, `shakti-prime-<environment>-files`). A developer's folder and a test's
 * memory are their own; a developer's machine pointed at a hosted bucket owns nothing.
 */
export function ownsBucket(bucket: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (s3Settings(env) === undefined) return true;
  const environment = env.BOS_ENVIRONMENT ?? '';
  return environment !== '' && bucket === `shakti-prime-${environment}-files`;
}

const total = (byKind: Readonly<Record<string, number | undefined>>): number =>
  Object.values(byKind).reduce<number>((sum, n) => sum + (n ?? 0), 0);

/** Whether a whole round found the rows of most of the store, as the database asks again itself. */
export function trusted(counts: StoredRoundCounts | undefined): boolean {
  return counts !== undefined && counts.recorded > 0 && counts.recorded >= total(counts.unrecorded);
}

const none = (): StoredRoundCounts => ({
  listed: 0,
  recorded: 0,
  young: 0,
  unknown: 0,
  unrecorded: {},
  deleted: {},
  refused: {},
});

const add = <K extends string>(byKind: Partial<Record<K, number>>, kind: K): void => {
  byKind[kind] = (byKind[kind] ?? 0) + 1;
};

/** The company and the kind of a key the database found to be one the app makes. */
function partsOf(key: string): { entityId: number; kind: FilePurpose } | undefined {
  const [company, purpose] = key.split('/');
  const entityId = EntityIdSchema.safeParse(Number(company));
  const kind = FilePurposeSchema.safeParse(purpose);
  return entityId.success && kind.success
    ? { entityId: entityId.data, kind: kind.data }
    : undefined;
}

/**
 * The round of stored files, a step of it each hour: the store's keys, in order, held against the
 * rows. It finds what no other sweep can, since each of those starts from a row: bytes whose row was
 * never written, or says they are gone.
 *
 * A run lists at most `ROUND_PAGES` pages of 1,000 keys and goes on the next hour after the last key
 * it handled, so a round of 200,000 files takes 20 runs, less than a day; a new round starts
 * `ROUND_EVERY_MS` after the last one ended.
 *
 * It deletes files, so it stops short of it whenever something is not certain:
 * - a key a row holds, or whose form the app does not make, is left (`app.stored_keys_standing()`);
 * - nothing is deleted of a page the store did not list or the database did not answer for in full,
 *   and the run fails there;
 * - bytes younger than two days are left, by the store's time and the earlier of two clocks;
 * - an environment's first round only counts, and so does every round of a bucket the environment
 *   does not own, and of one where the last round found more files without a row than with one: that
 *   database is not the one the files belong to, or not all of it;
 * - nothing goes while a legal hold is on for the company or the group (`files.legal_hold`): those
 *   files are counted, and one a hold is set for while the run goes on is kept by the next line;
 * - just before each deletion the database is asked again, under a lock no new row passes
 *   (`files.unheld.delete`).
 * Counts are kept by kind of file, in `retention_runs`; the log carries counts alone, never a key.
 */
export async function runStoredRound(deps: StoredRoundDeps): Promise<StoredRoundResult> {
  const log = deps.logger ?? appLogger;
  const now = deps.now ?? (() => new Date());
  const { store, requestId } = deps;
  const result: StoredRoundResult = {
    round: 'resting',
    deletes: false,
    listed: 0,
    deleted: 0,
    refused: 0,
    held: 0,
  };
  if (store === undefined) return result;
  const startedAt = now();
  const spent = () =>
    deps.budgetMs !== undefined && now().getTime() - startedAt.getTime() >= deps.budgetMs;
  const platform = systemWorkersPrincipal(null);
  const nowhere = { entityIds: [], requestId };
  // Every read is of the database itself: a copy that lags behind would hide the newest rows.
  const state = await executeQuery(
    platform,
    nowhere,
    (ctx) => storedRoundState(ctx, store.bucket),
    {
      name: 'files.round.state',
      pool: 'app_user',
    },
  );
  const last = state.last;
  if (
    state.underWay === undefined &&
    last !== undefined &&
    state.now.getTime() - last.finishedAt.getTime() < ROUND_EVERY_MS
  ) {
    return result;
  }
  result.deletes = deps.owned && trusted(last?.counts);
  const before =
    Math.min(startedAt.getTime(), state.now.getTime()) - UNHELD_AFTER_DAYS * 24 * HOUR_MS;
  const counts = state.underWay?.counts ?? none();
  const refusedIn = new Map<number, number>();
  let handled = state.underWay?.resumeKey;
  let finished = false;

  const remove = async (entityId: number, kind: FilePurpose, key: string, storedAt: Date) => {
    try {
      const { deleted } = await executeCommand(
        systemWorkersPrincipal(entityId),
        { entityIds: [entityId], requestId },
        deleteUnheldFile,
        { entityId, bucket: store.bucket, key, storedAt: storedAt.toISOString() },
        { fileStore: store },
      );
      if (deleted) {
        result.deleted += 1;
        add(counts.deleted, kind);
      }
    } catch (error) {
      result.refused += 1;
      refusedIn.set(entityId, (refusedIn.get(entityId) ?? 0) + 1);
      add(counts.refused, `${String(entityId)}:${kind}`);
      log.log('error', 'files.round_delete_failed', { requestId, entityId, kind, error });
    }
  };

  /** Keeps what this run handled, so the next goes on after it. */
  const keep = () =>
    executeCommand(platform, nowhere, recordStoredRound, {
      bucket: store.bucket,
      startedAt: startedAt.toISOString(),
      resumeKey: finished ? null : (handled ?? null),
      counts,
      deleted: result.deleted,
      refused: result.refused,
    });
  const moved = () => finished || handled !== state.underWay?.resumeKey;

  const pages = deps.pages ?? ROUND_PAGES;
  try {
    for (let n = 0; n < pages && !finished && !spent(); n += 1) {
      const page = await store.list('', {
        ...(handled === undefined ? {} : { after: handled }),
        limit: deps.pageSize ?? STANDING_KEYS_MAX,
      });
      const keys = page.keys.map((k) => k.key);
      const standing =
        keys.length === 0
          ? new Map<string, never>()
          : await executeQuery(
              systemWorkersPrincipal(null),
              nowhere,
              (ctx) => storedKeysStanding(ctx, store.bucket, keys),
              { name: 'files.round.standing', pool: 'app_user' },
            );
      let stopped = false;
      for (const { key, storedAt } of page.keys) {
        if (spent()) {
          stopped = true;
          break;
        }
        counts.listed += 1;
        result.listed += 1;
        handled = key;
        const parts = partsOf(key);
        const how = standing.get(key);
        if (how === 'recorded') counts.recorded += 1;
        else if (how !== 'unrecorded' || parts === undefined) counts.unknown += 1;
        else if (storedAt.getTime() >= before) counts.young += 1;
        else {
          add(counts.unrecorded, parts.kind);
          // A company whose files the store keeps refusing is left for the next round.
          const patient = (refusedIn.get(parts.entityId) ?? 0) < REFUSALS_PER_COMPANY;
          if (state.held.has(parts.entityId)) result.held += 1;
          else if (result.deletes && patient && deps.countOnly?.has(parts.kind) !== true) {
            await remove(parts.entityId, parts.kind, key, storedAt);
          }
        }
      }
      if (stopped) break;
      // Where a page names no key of its own the store still says where the next begins.
      if (page.next === undefined) finished = true;
      else handled = page.next;
    }
  } catch (error) {
    // A page the store or the database did not answer for ends the run with nothing of it touched; the
    // pages before it are kept, and the next hour asks for this one again.
    if (moved()) await keep();
    throw error;
  }
  if (!moved()) return { ...result, round: 'under_way' };
  await keep();
  result.round = finished ? 'finished' : 'under_way';
  log.log('info', 'files.round_run', { requestId, ...result, counts });
  if (finished && total(counts.unrecorded) > 0 && !trusted(counts)) {
    log.log('error', 'files.round_not_trusted', { requestId, counts });
  }
  return result;
}

/** The most of the route's minute the round takes, and after how much of it the round starts nothing. */
const STEP_BUDGET_MS = 10_000;
const STEP_UNTIL_MS = 48_000;

/**
 * The hourly files sweep's step of the round, last of all in what is left of the route's minute (one
 * call of the store may still take its whole limit). A round that fails is logged and answered as
 * `failed`, so it costs the notice after it nothing and still counts against the hour. The files
 * customers sent unmasked (`whatsapp_media`) are only counted until the owner switches their sweep
 * on (`WHATSAPP_MEDIA_ORPHAN_SWEEP`).
 */
export async function roundStep(call: {
  store: FileStore | undefined;
  requestId: string;
  /** When the route began. */
  started: number;
}): Promise<StoredRoundResult | 'failed' | 'no_time'> {
  const { store, requestId } = call;
  const budgetMs = Math.min(STEP_BUDGET_MS, STEP_UNTIL_MS - (Date.now() - call.started));
  if (budgetMs <= 0) return 'no_time';
  try {
    return await runStoredRound({
      store,
      requestId,
      owned: store !== undefined && ownsBucket(store.bucket),
      countOnly: new Set(mediaOrphanSweepOn() ? [] : (['whatsapp_media'] as const)),
      budgetMs,
    });
  } catch (error) {
    appLogger.log('error', 'files.round_failed', { requestId, error });
    return 'failed';
  }
}
