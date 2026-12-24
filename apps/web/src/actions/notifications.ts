'use server';

// The notification centre, the bell and Settings › Notifications (docs/03-roadmap-appendix/phase1.md §8.1).

import {
  ListNoticesInput,
  MarkAllNoticesReadInput,
  MarkNoticesReadInput,
  PushBrowserInput,
  PushSubscribeInput,
  PushUnsubscribeInput,
  SetNotificationSettingsInput,
  type NoticeCountDto,
  type NoticeDto,
  type NoticePageDto,
  type NoticesReadDto,
  type NotificationSettingsDto,
  type PushSubscriptionDto,
} from '@shakti/contracts';
import {
  countNotices as countNoticesQuery,
  executeCommand,
  executeQuery,
  listNoticesAcross,
  loadNotificationSettings as loadSettingsQuery,
  loadPushBrowser as loadPushBrowserQuery,
  markAllNoticesRead as markAllCommand,
  markNoticesRead as markCommand,
  setNotificationSettings as setSettingsCommand,
  subscribePush as subscribeCommand,
  unsubscribePush as unsubscribeCommand,
  type AnyCommand,
  type ExecuteOptions,
} from '@shakti/domain';
import type { Route } from 'next';
import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';
import { helpScreenHref } from '../help/registry';
import { helpScreenName } from '../help/screen-names';
import { actionTypeName } from '../screens/agents';
import { agentNameKey } from '../screens/contract-values';
import { inboxCountKey } from './inbox-count-cache';
import { noticeCounts } from './notice-count-cache';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  companyRead,
  openedCompanies,
  parseInput,
  requestMeta,
  signedIn,
  signedInQuietly,
  type Schema,
} from './support';

/**
 * A notice as the centre shows it: AU1's `agent_demoted` with its line naming the agent, its kind
 * of action and the company, and HP1's feedback with the name and the address of the screen it is
 * about, worded here on the server, so the browser carries neither the agents' names nor the menu.
 */
export type NoticeView = Omit<NoticeDto, 'feedback'> & {
  agentLine: string | null;
  feedback: (NonNullable<NoticeDto['feedback']> & { screenName: string; href: Route }) | null;
};

/** The caller's notices in the companies being viewed, newest first, a page at a time. */
export async function listNotices(
  rawInput: unknown,
): Promise<ActionResult<{ items: NoticeView[]; nextCursor: string | null }>> {
  return toResult('listNotices', async () => {
    const principal = await signedIn();
    const input = parseInput(ListNoticesInput, rawInput);
    const { requestId } = await requestMeta();
    const page: NoticePageDto = await listNoticesAcross(
      principal,
      companyRead(principal, requestId, 'listNotices'),
      input,
    );
    const t = createTranslator({ locale: 'en', messages: en, namespace: 'notifications' });
    return {
      ...page,
      items: page.items.map((n) => {
        const action = actionTypeName(n.actionType);
        return {
          ...n,
          feedback:
            n.feedback === null
              ? null
              : {
                  ...n.feedback,
                  screenName: helpScreenName(n.feedback.screen) ?? t('otherScreens'),
                  href: helpScreenHref(n.feedback.screen),
                },
          // The one catalogue is English (ADR 0014), read as the push of a notice reads it.
          agentLine:
            n.agent === null || action === undefined
              ? null
              : t('agentLine', {
                  agent: en.agents.names[agentNameKey(n.agent)],
                  action: en.agents.actionTypes[action],
                  company: n.companyName ?? '',
                }),
        };
      }),
    };
  });
}

/**
 * How many unread notices the caller has, for the bell: read on every staff page and every 15
 * seconds while a page is in view, so it is reused for a few seconds per person and company
 * scope (`notice-count-cache.ts`), and cleared when the person reads a notice. The poll is not
 * the person's doing, so it never extends their session (WEB-8).
 */
export async function noticeCount(): Promise<ActionResult<NoticeCountDto>> {
  return toResult('noticeCount', async () => {
    const principal = await signedInQuietly();
    const key = inboxCountKey(principal.id, principal.entityIds);
    const kept = noticeCounts.get(key, Date.now());
    if (kept !== undefined) return { unread: kept };
    const { requestId } = await requestMeta();
    const count = await executeQuery(
      principal,
      { requestId },
      (context) => countNoticesQuery(context),
      { name: 'noticeCount' },
    );
    noticeCounts.set(key, count.unread, Date.now());
    return count;
  });
}

/** A change to the caller's own notices, in the companies being viewed or, when given, `entityIds`. */
async function own<T>(
  action: string,
  schema: Schema<unknown>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
  entityIds?: (options: ExecuteOptions) => readonly number[],
): Promise<ActionResult<T>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    const options = commandOptions(meta, idempotencyKey);
    const result = (await executeCommand(
      principal,
      {
        requestId: meta.requestId,
        ...(entityIds === undefined ? {} : { entityIds: entityIds(options) }),
      },
      command,
      input,
      options,
    )) as T;
    noticeCounts.forget(principal.id);
    return result;
  });
}

/** Marks the caller's notices read, by id. */
export async function markNoticesRead(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<NoticesReadDto>> {
  return own('markNoticesRead', MarkNoticesReadInput, markCommand, rawInput, idempotencyKey);
}

/**
 * Marks every unread notice of the caller read, in the companies the list was opened for. There is
 * nothing to send but the form's key, so the first argument, where a form's details go, is unused.
 */
export async function markAllNoticesRead(
  _rawInput?: unknown,
  sentWith?: unknown,
): Promise<ActionResult<NoticesReadDto>> {
  return own(
    'markAllNoticesRead',
    MarkAllNoticesReadInput,
    markAllCommand,
    {},
    sentWith,
    openedCompanies,
  );
}

/** The caller's notification settings. */
export async function notificationSettings(): Promise<ActionResult<NotificationSettingsDto>> {
  return toResult('notificationSettings', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => loadSettingsQuery(context), {
      name: 'notificationSettings',
    });
  });
}

/** Saves the caller's switches per kind of notice and their quiet hours. */
export async function saveNotificationSettings(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<NotificationSettingsDto>> {
  return own(
    'saveNotificationSettings',
    SetNotificationSettingsInput,
    setSettingsCommand,
    rawInput,
    idempotencyKey,
  );
}

/**
 * Whether this browser receives the caller's own alerts, by its push subscription's address: a
 * browser another person turned alerts on for answers no.
 */
export async function pushBrowser(rawInput: unknown): Promise<ActionResult<PushSubscriptionDto>> {
  return toResult('pushBrowser', async () => {
    const principal = await signedIn();
    const input = parseInput(PushBrowserInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => loadPushBrowserQuery(context, input),
      { name: 'pushBrowser' },
    );
  });
}

/** This browser receives the caller's alerts from now on. */
export async function subscribePush(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PushSubscriptionDto>> {
  return own('subscribePush', PushSubscribeInput, subscribeCommand, rawInput, idempotencyKey);
}

/** This browser no longer receives the caller's alerts. */
export async function unsubscribePush(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PushSubscriptionDto>> {
  return own('unsubscribePush', PushUnsubscribeInput, unsubscribeCommand, rawInput, idempotencyKey);
}
