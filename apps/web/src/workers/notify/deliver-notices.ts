import {
  isPhoneTarget,
  type NoticeBatchDto,
  type NotifyResult,
  type Principal,
  type PushOutcome as NoticePushOutcome,
  type WrittenNoticeDto,
} from '@shakti/contracts';
import { executeCommand, executeQuery, noticePushDue, recordPush } from '@shakti/domain';
import en from '../../../messages/en.json';
import { logger } from '../../log';
import { phoneSender, type PhoneMessage, type PhoneSender } from '../../notifications/fcm';
import { pushSender, type PushMessage, type PushSender } from '../../notifications/push';
import { noticeHref } from '../../screens/notices';

/** The words of a notice's push; one for many leads given at once has its own. */
function alertWords(notice: WrittenNoticeDto): { title: string; body: string } {
  return notice.type === 'lead_assigned' && notice.payload.count !== undefined
    ? en.pushAlerts.leads_given
    : en.pushAlerts[notice.type];
}

/** The push of one notice: its kind's sentence and the screen it opens, never a name or number. */
export function pushMessageOf(notice: WrittenNoticeDto): PushMessage {
  // The one catalogue is English (ADR 0014); a worker has no person's locale to resolve.
  const words = alertWords(notice);
  return {
    title: words.title,
    body: words.body,
    url: noticeHref({
      type: notice.type,
      entityId: notice.entityId,
      accountId: notice.payload.accountId ?? null,
      quoteId: notice.payload.quoteId ?? null,
      subjectId: notice.subjectId,
      projectId: notice.payload.projectId ?? null,
      count: notice.payload.count ?? null,
    }),
    tag: notice.id,
  };
}

/**
 * F5: the push of one notice to a phone: its kind's sentence, and the ids the app's tap opens (the
 * notice, its kind, its project and its recipient), never a name, a number or a place.
 */
export function phoneMessageOf(notice: WrittenNoticeDto): PhoneMessage {
  const words = en.pushAlerts[notice.type];
  return {
    title: words.title,
    body: words.body,
    data: {
      noticeId: notice.id,
      type: notice.type,
      projectId: notice.subjectId,
      userId: notice.userId,
    },
  };
}

/** How many notices are pushed at once in a batch. */
export const PUSH_CONCURRENCY = 8;

export interface DeliverNoticesOptions {
  requestId: string;
  /** The push sender; the app's (web push with the VAPID keys, or none) when left out. */
  sender?: PushSender | undefined;
  /** F5: the phones' sender; the app's (FCM with its service account, or none) when left out. */
  phoneSender?: PhoneSender | undefined;
  /** The time (epoch milliseconds) after which no further notice is started; unlimited when left out. */
  deadlineAt?: number | undefined;
  now?: (() => number) | undefined;
}

/**
 * Pushes a batch of new notices the notify or scan command wrote, and the older ones whose push a
 * cut-off run left pending (`resend`), then records what became of each push
 * (`notifications.push.record`), the browsers the push service says are gone and those that took
 * one, and (F5) the phones' tokens FCM says are gone. A notice to push goes to every browser of its
 * person and, for the field app's kinds, every live phone: sent when any took it, failed when none
 * did. A target with no sender (no VAPID keys for browsers, no `FCM_*` for phones) is not tried;
 * a push with none left to try is recorded as having none. Notices are pushed several at a time;
 * once `deadlineAt` has passed no further notice is
 * started, and a notice not started stays pending (nothing is recorded for it), so the next scan
 * sends it. Right before a notice leaves it is asked for once more (`noticePushDue()`): one that is
 * over by now, or read, is not sent and recorded so. A push service failure never fails the batch:
 * the notices are in the centre already.
 */
export async function deliverNoticeBatch(
  principal: Principal,
  batch: NoticeBatchDto,
  options: DeliverNoticesOptions,
): Promise<Omit<Extract<NotifyResult, { outcome: 'done' }>, 'eventId' | 'outcome'>> {
  const sender = options.sender ?? pushSender();
  const phones = options.phoneSender ?? phoneSender(process.env, { logger });
  const now = options.now ?? Date.now;
  const outcomes: { noticeId: string; push: NoticePushOutcome }[] = [];
  const gone = new Set<string>();
  const goneTokens = new Set<string>();
  const delivered = new Set<string>();
  let pushed = 0;
  const queue = [...batch.notices, ...batch.resend].filter((notice) => notice.push === 'send');
  let next = 0;
  const work = async (): Promise<void> => {
    while (next < queue.length) {
      if (options.deadlineAt !== undefined && now() >= options.deadlineAt) return;
      const notice = queue[next];
      next += 1;
      if (notice === undefined) return;
      const reachable = notice.targets.filter((t) =>
        isPhoneTarget(t) ? phones !== undefined : sender !== undefined,
      );
      if (reachable.length === 0) {
        outcomes.push({ noticeId: notice.id, push: 'none' });
        continue;
      }
      const due = await executeQuery(
        principal,
        { entityIds: [batch.entityId], requestId: options.requestId },
        (context) => noticePushDue(context, notice),
        { name: 'noticePushDue' },
      );
      if (!due) {
        outcomes.push({ noticeId: notice.id, push: 'over' });
        continue;
      }
      let sent = false;
      for (const target of reachable) {
        if (isPhoneTarget(target)) {
          const answer = await phones?.send(target.phoneToken, phoneMessageOf(notice));
          if (answer === 'ok') sent = true;
          else if (answer === 'gone') goneTokens.add(target.phoneToken);
          continue;
        }
        const answer = await sender?.send(target, pushMessageOf(notice));
        if (answer === 'ok') {
          sent = true;
          delivered.add(target.endpoint);
        } else if (answer === 'gone') {
          gone.add(target.endpoint);
        }
      }
      if (sent) pushed += 1;
      outcomes.push({ noticeId: notice.id, push: sent ? 'sent' : 'failed' });
    }
  };
  await Promise.all(Array.from({ length: Math.min(PUSH_CONCURRENCY, queue.length) }, work));
  if (outcomes.length > 0 || gone.size > 0 || goneTokens.size > 0) {
    try {
      await executeCommand(
        principal,
        { entityIds: [batch.entityId], requestId: options.requestId },
        recordPush,
        {
          entityId: batch.entityId,
          outcomes,
          gone: [...gone],
          delivered: [...delivered],
          ...(goneTokens.size === 0 ? {} : { goneTokens: [...goneTokens] }),
        },
      );
    } catch (error) {
      // The notices stand; only what became of their pushes is not recorded.
      logger.log('warn', 'notifications.push_not_recorded', {
        requestId: options.requestId,
        entityId: batch.entityId,
        error,
      });
    }
  }
  return {
    created: batch.notices.length,
    pushed,
    heldForQuietHours: batch.notices.filter((n) => n.push === 'held').length,
  };
}
