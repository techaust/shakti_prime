import type { InboxItemDto } from '@shakti/contracts';
import type { Route } from 'next';
import type { KeyboardEvent } from 'react';
import {
  actYourself,
  boxesOf,
  canCarryOut,
  lesserDecision,
  suggestedQuote,
  type InboxDecision,
} from '../../screens/inbox';
import { inboxKeyAction } from '../../screens/inbox-keys';
import { builderOf, recordOf } from './inbox-item';

// What a key does on the Agent Inbox, apart from the screen, which fetches it once it stands.

/** The inbox as it is when the key is pressed. */
export interface InboxKeys {
  shown: readonly InboxItemDto[];
  /** As the list shows them, group by group. */
  inOrder: readonly InboxItemDto[];
  chosen: InboxItemDto | undefined;
  /** The list with the open item beside it. */
  list: HTMLElement | null;
  /** An answer waits its ten seconds. */
  holding: boolean;
  isGone: (id: string) => boolean;
  open: (id: string, how?: 'push' | 'replace') => void;
  undo: () => void;
  ask: (item: InboxItemDto, decision: InboxDecision) => void;
  goTo: (href: Route) => void;
}

/** Typing in a field, or a key on a control that uses it, is never a shortcut. */
const typing = (target: EventTarget): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

function move(
  { inOrder, chosen, list, open }: InboxKeys,
  from: InboxItemDto | undefined,
  by: 1 | -1,
  onRow: boolean,
): void {
  const at = inOrder.findIndex((i) => i.id === from?.id);
  const to = inOrder[at + by];
  if (to === undefined) return;
  if (onRow || chosen === undefined) {
    list?.querySelector<HTMLElement>(`[data-beside-row="${to.id}"]`)?.focus();
  } else open(to.id, 'replace');
}

function toFirstBox({ chosen, list, open, goTo }: InboxKeys, item: InboxItemDto): void {
  if (suggestedQuote(item) && !actYourself(item)) {
    goTo(builderOf(item));
    return;
  }
  if (boxesOf(item).length === 0) return;
  if (item.id !== chosen?.id) open(item.id);
  // The item draws first, and takes the focus as it opens; the box then takes it.
  window.setTimeout(() => {
    list?.querySelector<HTMLElement>(`[id^="inbox-${item.id}-"]:is(input, textarea)`)?.focus();
  }, 50);
}

/** A key acts on the row that holds the focus, else on the open item. */
export function onInboxKey(event: KeyboardEvent<HTMLElement>, inbox: InboxKeys): void {
  const target = event.target as HTMLElement;
  // A key pressed in a question over the page is the question's own: React hands it on here.
  if (!event.currentTarget.contains(target)) return;
  if (typing(target) || event.repeat) return;
  if (event.key.toLowerCase() === 'u' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (!inbox.holding) return;
    event.preventDefault();
    inbox.undo();
    return;
  }
  const action = inboxKeyAction(event);
  if (action === undefined) return;
  const row = target.closest('[data-beside-row]')?.getAttribute('data-beside-row');
  const id = row ?? inbox.chosen?.id;
  const item = inbox.shown.find((i) => i.id === id);
  if (action === 'next' || action === 'previous') {
    // Beside a long item the arrows scroll it, as they do on any page.
    if (event.key.startsWith('Arrow') && row == null) return;
    event.preventDefault();
    move(inbox, item, action === 'next' ? 1 : -1, row != null);
    return;
  }
  if (item === undefined || inbox.isGone(item.id)) return;
  if (action === 'edit') {
    event.preventDefault();
    toFirstBox(inbox, item);
  } else if (action === 'open') {
    event.preventDefault();
    const record = recordOf(item);
    if (record !== undefined) inbox.goTo(record.href);
  } else {
    const fits =
      action === 'approve' ? canCarryOut(item) : actYourself(item) === (action === 'dismiss');
    if (!fits) return;
    event.preventDefault();
    inbox.ask(item, action === 'approve' ? 'approve' : lesserDecision(item));
  }
}
