import type { CloseLeftSignInsDto, Principal } from '@shakti/contracts';
import {
  closeLeftSignIns,
  companyStanding,
  executeCommand,
  executeQuery,
} from '@shakti/domain';
import { defaultAuthDeps } from '../../auth/deps';
import { principalCache } from '../../auth/principal-cache';
import { logger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

export interface LeftSignInsOptions {
  requestId?: string | undefined;
  /** Drops a person's cached access, as *Suspend* does; tests put another in its place. */
  forget?: (userId: string) => Promise<void>;
  /** One company's turn; tests put one that fails in its place. */
  close?: typeof closeCompany;
}

const closeCompany = (
  principal: Principal,
  scope: { entityIds: number[]; requestId?: string },
  entityId: number,
): Promise<CloseLeftSignInsDto> => executeCommand(principal, scope, closeLeftSignIns, { entityId });

const forgetPrincipal = (userId: string): Promise<void> =>
  principalCache(defaultAuthDeps().keyValue).invalidate(userId);

/**
 * The night's turn at the sign-ins of the people who left (docs/03-roadmap-appendix/phase5.md
 * §6.4): every company in use in turn, as `system:workers` scoped to it, each one
 * `hr.sign_in.close_left` in its own transaction, which closes a sign-in only where
 * `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` says so. The people are found from the staff lists, so a
 * night that was missed is made up the next and a run that came twice changes nothing twice. An
 * Executive's sign-in stays among what waits for the Executives, who are told by the notification
 * scan. A company whose turn fails is logged and the others have theirs; the first failure is thrown
 * at the end, so the call counts as failed. Answers how many it closed.
 */
export async function runCloseLeftSignIns(options: LeftSignInsOptions = {}): Promise<number> {
  const { requestId, forget = forgetPrincipal, close = closeCompany } = options;
  let closed = 0;
  let kept = 0;
  let settled = 0;
  const failures: unknown[] = [];
  for (let entityId = 1; ; entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const scope =
      requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
    const standing = await executeQuery(
      principal,
      scope,
      (context) => companyStanding(context, entityId),
      { name: 'closeLeftSignInsCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    try {
      const out = await close(principal, scope, entityId);
      closed += out.closedUserIds.length;
      kept += out.keptUserIds.length;
      settled += out.settledUserIds.length;
      // Their sessions have ended already, so a cache that cannot be reached holds nobody in.
      const forgotten = await Promise.allSettled(out.closedUserIds.map((id) => forget(id)));
      if (forgotten.some((r) => r.status === 'rejected')) {
        logger.log('warn', 'principal_cache.invalidate_failed', { requestId, entityId });
      }
    } catch (error) {
      failures.push(error);
      logger.log('error', 'hr.signins.close_failed', { requestId, entityId, error });
    }
  }
  logger.log('info', 'hr.signins.close_run', {
    requestId,
    closed,
    kept,
    settled,
    failed: failures.length,
  });
  if (failures.length > 0) throw failures[0];
  return closed;
}

/**
 * Runs the closing and then the night's other HR job, whatever became of the closing: a failure of
 * it is thrown only once the other job is done, so the call counts as failed and is tried again.
 */
export async function closeLeftSignInsThen<T>(
  job: () => Promise<T>,
  options: LeftSignInsOptions = {},
): Promise<T> {
  const [closing] = await Promise.allSettled([runCloseLeftSignIns(options)]);
  const result = await job();
  if (closing.status === 'rejected') throw closing.reason;
  return result;
}
