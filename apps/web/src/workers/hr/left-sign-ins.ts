import {
  closeLeftSignIns,
  companyStanding,
  executeCommand,
  executeQuery,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { defaultAuthDeps } from '../../auth/deps';
import { principalCache } from '../../auth/principal-cache';
import { logger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

export interface LeftSignInsOptions {
  requestId?: string | undefined;
  /** Drops a person's cached access, as *Suspend* does; tests put another in its place. */
  forget?: (userId: string) => Promise<void>;
}

const forgetPrincipal = (userId: string): Promise<void> =>
  principalCache(defaultAuthDeps().keyValue).invalidate(userId);

/**
 * Closes the sign-ins of the people who left, the night after their last day
 * (docs/03-roadmap-appendix/phase5.md §6.4), where `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` says
 * so: every live company in turn, as `system:workers` scoped to it, each one `hr.sign_in.close_left`
 * in its own transaction. The people are found from the staff lists, so a night that was missed is
 * made up the next and a run that came twice closes nothing twice. Whoever could not be closed (the
 * last Executive of as many companies) stays among what waits for the Executives, who are told by
 * the notification scan. Answers how many it closed.
 */
export async function runCloseLeftSignIns(options: LeftSignInsOptions = {}): Promise<number> {
  if (WORKSHOP_DEFAULTS.hr.signInAfterLeaving !== 'close') return 0;
  const { requestId, forget = forgetPrincipal } = options;
  let closed = 0;
  let kept = 0;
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
    const out = await executeCommand(principal, scope, closeLeftSignIns, { entityId });
    closed += out.closedUserIds.length;
    kept += out.keptUserIds.length;
    // Their sessions have ended already, so a cache that cannot be reached holds nobody in.
    const forgotten = await Promise.allSettled(out.closedUserIds.map((id) => forget(id)));
    if (forgotten.some((r) => r.status === 'rejected')) {
      logger.log('warn', 'principal_cache.invalidate_failed', { requestId, entityId });
    }
  }
  logger.log('info', 'hr.sign_ins.close_run', { requestId, closed, kept });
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
