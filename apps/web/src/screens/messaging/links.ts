// Where a WhatsApp chat opens (docs/03-roadmap-appendix/phase2.md §6.1): `/messages` with the chat
// chosen, in its company. Browser code: no contract values.
import type { ChatView } from '@shakti/contracts';
import type { Route } from 'next';

/** One view of `/messages`, with a chat of it open or none; Waiting for us needs no name. */
export function chatHref(view: ChatView, chat?: { entityId: number; threadId: string }): Route {
  const parts = [
    ...(view === 'waiting' ? [] : [`view=${view}`]),
    ...(chat === undefined ? [] : [`company=${String(chat.entityId)}`, `thread=${chat.threadId}`]),
  ];
  return `/messages${parts.length === 0 ? '' : `?${parts.join('&')}`}` as Route;
}

/** `/messages` with one chat open, in the chat's company. */
export function messagesHref(entityId: number, threadId: string): Route {
  return chatHref('waiting', { entityId, threadId });
}
