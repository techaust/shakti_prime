// The Cold Caller workspace (`/calling`, docs/03-roadmap-appendix/phase1.md §7.2): pure helpers the screen and
// its tests share. Browser code, so only types come from the contracts.

import type {
  CallQueueItemDto,
  CallQueuePageDto,
  DispositionDto,
  DispositionNextAction,
  ListCallQueueInput,
  ListTeamQueuesInput,
  OpportunityLostReason,
  OpportunityState,
} from '@shakti/contracts';
import type { Route } from 'next';
import { companyParam, localFromIso } from './customers';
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

/**
 * Whether a time of a `datetime-local` box, which is India's, lies in the calling hours, 9 AM to
 * 9 PM (`withinCallingHours()`, which the server asks).
 */
export function inCallingHours(local: string): boolean {
  const time = local.slice(11, 16);
  return time >= '09:00' && time < '21:00';
}

/** The companies' names by id while several are viewed; undefined while one is, which needs none. */
export type ViewedCompanies = Readonly<Record<number, string>> | undefined;

/** Whose queue a team lead is viewing, and in which company: what the address of the page names. */
export interface MemberQueue {
  callerId: string;
  entityId?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The person and the company an address of Calling or Converting names, for a reader who sees a
 * team's (`?caller=` or `?owner=`, with `&company=`). One's own name with no company is one's own
 * screen; with a company it is one's row of the team's list, opened as a member's is.
 */
export function memberOf(
  person: string | string[] | undefined,
  company: string | string[] | undefined,
  readerId: string,
): MemberQueue | undefined {
  if (typeof person !== 'string' || !UUID.test(person)) return undefined;
  const callerId = person.toLowerCase();
  const entityId = companyParam(company);
  if (entityId === undefined) return callerId === readerId ? undefined : { callerId };
  return { callerId, entityId };
}

/**
 * What a page of the queue is read with: the caller's own, or a team member's in the company of the
 * address. The page, Refresh and Load more all read with it, so a member's queue is always read in
 * the same company: a team belongs to one, and a request for several shows a team lead none of it.
 */
export function queueInput(
  member: MemberQueue | undefined,
  cursor?: string | null,
): ListCallQueueInput {
  return {
    limit: 50,
    ...(cursor === undefined || cursor === null ? {} : { cursor }),
    ...(member === undefined ? {} : { callerId: member.callerId }),
    ...(member?.entityId === undefined ? {} : { entityId: member.entityId }),
  };
}

/**
 * What the team's queues are asked with for the member's name on their page: their company alone,
 * when the address names it, so a team lead of several does not count every company's queues.
 */
export function memberTeamInput(member: MemberQueue): ListTeamQueuesInput {
  return member.entityId === undefined ? {} : { entityId: member.entityId };
}

/**
 * The queue with its next page. A lead can move between two reads (its call falls due), so one
 * already shown is not listed again.
 */
export function withNextPage(shown: CallQueuePageDto, page: CallQueuePageDto): CallQueuePageDto {
  const ids = new Set(shown.items.map((lead) => lead.opportunityId));
  return {
    ...page,
    items: [...shown.items, ...page.items.filter((l) => !ids.has(l.opportunityId))],
  };
}

/**
 * The queue with its first page read again: what the person loaded below it stays, so a list does
 * not grow shorter under their hand.
 */
export function withFirstPage(shown: CallQueuePageDto, page: CallQueuePageDto): CallQueuePageDto {
  if (page.nextCursor === null || shown.items.length <= page.items.length) return page;
  const ids = new Set(page.items.map((lead) => lead.opportunityId));
  return {
    ...page,
    items: [...page.items, ...shown.items.filter((l) => !ids.has(l.opportunityId))],
    nextCursor: shown.nextCursor,
  };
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
