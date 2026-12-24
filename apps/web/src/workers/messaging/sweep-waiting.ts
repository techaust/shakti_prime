import {
  companyStanding,
  executeCommand,
  executeQuery,
  readSendExtras,
  recordWhatsAppSend,
  waitingOutOfUse,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { tellNotReached } from './not-reached';

/** Messages a call reads at a time. */
const PAGE = 100;

export interface WaitingSweepDeps {
  requestId: string;
  logger?: Logger;
  /** Refuse no further message after this long; the next hour's run carries on. */
  budgetMs?: number;
  now?: () => Date;
  page?: number;
}

export interface WaitingSweepResult {
  companies: number;
  /** Messages refused, each once. */
  refused: number;
  /** Messages that failed, each logged by its id and tried again the next hour. */
  failures: number;
}

/**
 * Refuses the messages to customers that wait on a WhatsApp number their company put out of use
 * (docs/03-roadmap-appendix/phase2.md §6.1), run with the files sweep every hour by the worker
 * principal (`messaging.process`), for each company in turn in a request for that company alone.
 * The messaging worker refuses such a message when it comes to it; the ones it came to before the
 * number was out of use, and gave up on, are found here. Each is recorded as refused
 * (`number_out_of_use`) and whoever it was for is told, as for any other refusal
 * (`tellNotReached()`). Nothing is ever sent from here, and a message refused is found no more, so
 * a second run changes nothing. A number back in use meanwhile keeps its messages.
 */
export async function sweepWaitingMessages(deps: WaitingSweepDeps): Promise<WaitingSweepResult> {
  const log = deps.logger ?? appLogger;
  const now = deps.now ?? (() => new Date());
  const page = deps.page ?? PAGE;
  const started = now().getTime();
  const spent = () => deps.budgetMs !== undefined && now().getTime() - started >= deps.budgetMs;
  const result: WaitingSweepResult = { companies: 0, refused: 0, failures: 0 };

  for (let entityId = 1; !spent(); entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const scope = { entityIds: [entityId], requestId: deps.requestId };
    const standing = await executeQuery(principal, scope, (ctx) => companyStanding(ctx, entityId), {
      name: 'messaging.out_of_use.company',
    });
    if (standing === 'missing') break;
    result.companies += 1;
    let afterId: string | null = null;
    while (!spent()) {
      const waiting: string[] = await executeQuery(
        principal,
        scope,
        (ctx) => waitingOutOfUse(ctx, { entityId, afterId, limit: page }),
        { name: 'messaging.out_of_use.waiting', pool: 'app_user' },
      );
      for (const messageId of waiting) {
        if (spent()) break;
        afterId = messageId;
        try {
          const recorded = await executeCommand(principal, scope, recordWhatsAppSend, {
            entityId,
            messageId,
            status: 'refused',
            refusal: 'number_out_of_use',
          });
          if (!recorded.changed) continue;
          result.refused += 1;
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
            'number_out_of_use',
          );
        } catch (error) {
          result.failures += 1;
          log.log('error', 'messaging.out_of_use_failed', {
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
  log.log('info', 'messaging.out_of_use_run', { requestId: deps.requestId, ...result });
  return result;
}
