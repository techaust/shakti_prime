import { newId } from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  readSendExtras,
  recordWhatsAppSend,
  visitProjectsWaiting,
  waitingOutOfUse,
  waitingUnanswered,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { tellWhoWaits } from './milestones';
import { tellNotReached } from './not-reached';

/** Messages a call reads at a time. */
const PAGE = 100;

export interface WaitingSweepDeps {
  requestId: string;
  logger?: Logger;
  /** Settle no further message after this long; the next hour's run carries on. */
  budgetMs?: number;
  now?: () => Date;
  page?: number;
}

export interface WaitingSweepResult {
  companies: number;
  /** Messages refused, each once. */
  refused: number;
  /** Messages recorded as not known to have arrived, each once. */
  unanswered: number;
  /** Projects with a cancelled visit somebody still waited for, each told of or called about. */
  waited: number;
  /**
   * Messages and projects that failed, each logged by its id. One that was not recorded is found
   * again the next hour. One that was recorded and whose notice failed is found again as a visit
   * somebody still waits for when it was a cancellation; for any other its log line is all that is
   * left.
   */
  failures: number;
}

/** The messages a run settles, and what it records of each. */
const KINDS = [
  {
    counts: 'refused',
    find: waitingOutOfUse,
    record: { status: 'refused', refusal: 'number_out_of_use' },
    why: 'number_out_of_use',
  },
  {
    counts: 'unanswered',
    find: waitingUnanswered,
    record: { status: 'failed', errorCode: null },
    why: 'failed',
  },
] as const;

/**
 * Settles the messages to customers that nothing else will (docs/03-roadmap-appendix/phase2.md
 * §6.1), run with the files sweep every hour by the worker principal (`messaging.process`), for each
 * company in turn in a request for that company alone:
 * - those that wait on a WhatsApp number their company put out of use, or whose WhatsApp id it took
 *   away, are refused (`number_out_of_use`). The messaging worker refuses such a message when it comes to it; the ones
 *   it came to before the number was out of use, and gave up on, are found here. A number back in
 *   use meanwhile keeps its messages.
 * - those a worker took over an hour ago and recorded no answer for, since it stopped, are recorded
 *   as failed: nobody knows whether they arrived.
 *
 * Whoever each was for is told, as for any other message that did not reach its customer
 * (`tellNotReached()`). Then whoever still waits for a cancelled visit with no message of it and no
 * call asked for (`tellWhoWaits()`): the visit that stood at its time became another customer's, or a
 * worker stopped between its record and its notice. No message is ever sent again from here, and
 * what is settled is found no more, so a second run changes nothing.
 */
export async function sweepWaitingMessages(deps: WaitingSweepDeps): Promise<WaitingSweepResult> {
  const log = deps.logger ?? appLogger;
  const now = deps.now ?? (() => new Date());
  const page = deps.page ?? PAGE;
  const started = now().getTime();
  const spent = () => deps.budgetMs !== undefined && now().getTime() - started >= deps.budgetMs;
  const result: WaitingSweepResult = {
    companies: 0,
    refused: 0,
    unanswered: 0,
    waited: 0,
    failures: 0,
  };

  for (let entityId = 1; !spent(); entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const scope = { entityIds: [entityId], requestId: deps.requestId };
    const standing = await executeQuery(principal, scope, (ctx) => companyStanding(ctx, entityId), {
      name: 'messaging.waiting.company',
    });
    if (standing === 'missing') break;
    result.companies += 1;
    for (const kind of KINDS) {
      let afterId: string | null = null;
      while (!spent()) {
        const waiting: string[] = await executeQuery(
          principal,
          scope,
          (ctx) => kind.find(ctx, { entityId, afterId, limit: page }),
          { name: 'messaging.waiting.list', pool: 'app_user' },
        );
        for (const messageId of waiting) {
          if (spent()) break;
          afterId = messageId;
          try {
            const recorded = await executeCommand(principal, scope, recordWhatsAppSend, {
              entityId,
              messageId,
              ...kind.record,
            });
            if (!recorded.changed) continue;
            result[kind.counts] += 1;
            const extras = await executeQuery(
              principal,
              scope,
              (ctx) => readSendExtras(ctx, messageId),
              { name: 'messaging.send.extras' },
            );
            await tellNotReached(
              principal,
              deps.requestId,
              { entityId, messageId, eventId: messageId },
              extras,
              kind.why,
            );
          } catch (error) {
            result.failures += 1;
            log.log('error', 'messaging.waiting_failed', {
              requestId: deps.requestId,
              entityId,
              messageId,
              error,
            });
          }
        }
        if (waiting.length < page) break;
      }
    }
    let afterId: string | null = null;
    while (!spent()) {
      const projects: string[] = await executeQuery(
        principal,
        scope,
        (ctx) => visitProjectsWaiting(ctx, { entityId, afterId, limit: page }),
        { name: 'messaging.waiting.visits', pool: 'app_user' },
      );
      for (const projectId of projects) {
        if (spent()) break;
        afterId = projectId;
        const at = now();
        const work = { entityId, eventId: newId(), principal, requestId: deps.requestId, now: at };
        try {
          await tellWhoWaits(work, projectId, at, log);
          result.waited += 1;
        } catch (error) {
          result.failures += 1;
          log.log('error', 'messaging.waiting_failed', {
            requestId: deps.requestId,
            entityId,
            projectId,
            error,
          });
        }
      }
      if (projects.length < page) break;
    }
  }
  log.log('info', 'messaging.waiting_run', { requestId: deps.requestId, ...result });
  return result;
}
