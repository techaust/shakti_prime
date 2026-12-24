import {
  companyStanding,
  dueAttendanceSelfies,
  executeCommand,
  executeQuery,
  expireAttendanceSelfie,
  WORKSHOP_DEFAULTS,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { noteRefusals, REFUSALS_PER_COMPANY } from './refusals';

/** Selfies a company's call reads at a time; the next hour's run takes the rest. */
const PAGE = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SelfieSweepDeps {
  /** The environment's store, whose selfies the sweep removes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /** Start no new company after this long; the next hour's run carries on. */
  budgetMs?: number;
  now?: () => Date;
}

export interface SelfieSweepResult {
  companies: number;
  /** Selfies whose bytes were removed and which are recorded deleted. */
  removed: number;
  /** Selfies that failed, each logged by its ids and passed by until the next hour. */
  failures: number;
}

/**
 * The selfies' retention (docs/03-roadmap-appendix/phase4.md §8.5; HR-1, DPDP), run with the files
 * sweep every hour by the worker principal (`files.process`), for each company in turn in a request
 * for that company alone: every check-in selfie stored more than
 * `WORKSHOP_DEFAULTS.attendance.selfieDays` ago has its bytes deleted from the store, then is
 * recorded deleted (`files.selfie.expire`), keeping the file's row and its check-in. A selfie the
 * store refuses is never recorded deleted while its bytes remain, and waits for the next hour; after
 * a few refusals so do the company's others.
 * Without a store the selfies wait.
 */
export async function expireSelfies(deps: SelfieSweepDeps): Promise<SelfieSweepResult> {
  const log = deps.logger ?? appLogger;
  const now = deps.now ?? (() => new Date());
  const started = now().getTime();
  const spent = () => deps.budgetMs !== undefined && now().getTime() - started >= deps.budgetMs;
  const result: SelfieSweepResult = { companies: 0, removed: 0, failures: 0 };
  const store = deps.store;
  if (store === undefined) return result;
  const before = new Date(now().getTime() - WORKSHOP_DEFAULTS.attendance.selfieDays * DAY_MS);
  const call = (entityId: number) => ({ entityIds: [entityId], requestId: deps.requestId });

  for (let entityId = 1; !spent(); entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      call(entityId),
      (ctx) => companyStanding(ctx, entityId),
      { name: 'files.selfies.company' },
    );
    if (standing === 'missing') break;
    result.companies += 1;
    const due = await executeQuery(
      principal,
      call(entityId),
      (ctx) => dueAttendanceSelfies(ctx, store.bucket, before, PAGE),
      { name: 'files.selfies.due', pool: 'app_user' },
    );
    const refused: string[] = [];
    for (const selfie of due) {
      if (spent() || refused.length >= REFUSALS_PER_COMPANY) break;
      try {
        await store.delete(selfie.key).catch((error: unknown) => {
          refused.push(selfie.fileId);
          throw error;
        });
        const expired = await executeCommand(principal, call(entityId), expireAttendanceSelfie, {
          entityId,
          fileId: selfie.fileId,
          before: before.toISOString(),
        });
        if (expired.deleted) result.removed += 1;
      } catch (error) {
        result.failures += 1;
        log.log('error', 'files.selfie_expire_failed', {
          requestId: deps.requestId,
          entityId,
          fileId: selfie.fileId,
          error,
        });
      }
    }
    await noteRefusals(entityId, refused, { requestId: deps.requestId, logger: log });
  }
  log.log('info', 'files.selfies_run', { requestId: deps.requestId, ...result });
  return result;
}
