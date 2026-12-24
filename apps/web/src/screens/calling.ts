// The Cold Caller workspace (`/calling`, docs/03-roadmap-appendix/phase1.md §7.2): pure helpers the screen and
// its tests share. Browser code, so only types come from the contracts.

import type {
  CallQueueItemDto,
  DispositionDto,
  DispositionNextAction,
  OpportunityLostReason,
  OpportunityState,
} from '@shakti/contracts';
import type { Route } from 'next';
import { localFromIso } from './customers';
import { IST_OFFSET_MS } from './ist';

/** What an outcome asks the caller for before the call is saved. */
export type OutcomeNeed = 'callbackTime' | 'lostReason' | 'nurtureReason';

/**
 * The detail an outcome needs, as `calls.log` asks for it: a time for a callback, a reason for a
 * lost lead, a reason for parking an open lead. Any other outcome is saved on its key alone.
 */
export function outcomeNeeds(
  nextAction: DispositionNextAction,
  state: OpportunityState,
): OutcomeNeed | undefined {
  if (nextAction === 'callback') return 'callbackTime';
  if (nextAction === 'not_interested' || nextAction === 'wrong_number') return 'lostReason';
  if (nextAction === 'nurture' && state === 'open') return 'nurtureReason';
  return undefined;
}

/** The lost reason the dialog starts on for an outcome: the caller may choose another. */
export function suggestedLostReason(nextAction: DispositionNextAction): OpportunityLostReason {
  return nextAction === 'wrong_number' ? 'not_reachable' : 'not_interested';
}

/** What a key pressed on the workspace asks for. */
export type Shortcut =
  { kind: 'next' } | { kind: 'dial' } | { kind: 'search' } | { kind: 'outcome'; key: number };

/**
 * The workspace's keys (docs/08-design-system.md §6, Caller workspace; PRD TEL-01): `N` the next lead, `D` the
 * number to dial, `/` search and `1` to `9` the outcomes. A key with Ctrl, Alt or the command key
 * held is the browser's or the palette's, never the workspace's.
 */
export function shortcutFor(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): Shortcut | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
  if (event.key === 'n' || event.key === 'N') return { kind: 'next' };
  if (event.key === 'd' || event.key === 'D') return { kind: 'dial' };
  if (event.key === '/') return { kind: 'search' };
  if (/^[1-9]$/.test(event.key)) return { kind: 'outcome', key: Number(event.key) };
  return undefined;
}

// In a module of its own so the top bar's Help key takes it without this file (HP1).
export { isTypingTarget } from './keyboard';

/** The outcome a number key picks. */
export function outcomeForKey<T extends Pick<DispositionDto, 'key'>>(
  outcomes: readonly T[],
  key: number,
): T | undefined {
  return outcomes.find((o) => o.key === key);
}

/**
 * The lead after `current` in the queue; the first lead when none is open, when it left the queue
 * or when it was the last one, so `N` never does nothing while another lead waits.
 */
export function nextLead(
  items: readonly CallQueueItemDto[],
  current: string | undefined,
): CallQueueItemDto | undefined {
  const at = current === undefined ? -1 : items.findIndex((i) => i.opportunityId === current);
  const next = items[at + 1] ?? items[0];
  return next?.opportunityId === current ? undefined : next;
}

const HOUR_MS = 3_600_000;

/**
 * The time a callback field starts on, as a `datetime-local` value in India time: 10:00 the next
 * day, a time inside calling hours the caller changes as the customer asks.
 */
export function defaultCallbackLocal(now: Date): string {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  const nextDay = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return localFromIso(new Date(nextDay + 10 * HOUR_MS - IST_OFFSET_MS).toISOString());
}

/** The workspace showing one team member's queue, for their team lead. */
export function callerQueueHref(callerId: string, entityId: number): Route {
  return `/calling?caller=${callerId}&company=${String(entityId)}` as Route;
}

/** Why a lead is in the queue, as its rows are put together. */
export const QUEUE_GROUPS = ['asked', 'again', 'followUp', 'new', 'ready'] as const;
export type QueueGroupKey = (typeof QUEUE_GROUPS)[number];

/**
 * The group of one lead. A retry is a call that is due too, so the tries without an answer tell it
 * from a call back the customer asked for.
 */
export function queueGroupOf(item: Pick<CallQueueItemDto, 'reason' | 'attempts'>): QueueGroupKey {
  switch (item.reason) {
    case 'call_due':
      return item.attempts > 0 ? 'again' : 'asked';
    case 'nurture_due':
      return 'followUp';
    case 'first_call_late':
    case 'not_called':
      return 'new';
    case 'to_call':
      return 'ready';
  }
}

/**
 * The queue's leads by group. The groups stand in the order the queue ranks what they hold (PRD
 * TEL-01: calls that are due before new leads), and each keeps the queue's order.
 */
export function queueGroups(
  items: readonly CallQueueItemDto[],
): { key: QueueGroupKey; items: CallQueueItemDto[] }[] {
  return QUEUE_GROUPS.map((key) => ({
    key,
    items: items.filter((item) => queueGroupOf(item) === key),
  })).filter((group) => group.items.length > 0);
}

/** The queue's leads as the page lists them, which is the order they are called in. */
export function inShownOrder(items: readonly CallQueueItemDto[]): CallQueueItemDto[] {
  return queueGroups(items).flatMap((group) => group.items);
}

/** The calling page as the address opens it: a team lead's own calls, their team first without it. */
export const MY_CALLS_HREF = '/calling?view=mine' as Route;
