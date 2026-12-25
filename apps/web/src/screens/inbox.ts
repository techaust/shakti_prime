// The Agent Inbox's groups, addresses and decisions (docs/03-roadmap-appendix/phase1.md §7.1). Pure
// functions, so the screen and its tests share them; browser code, so no contracts values.

import type { InboxGroup, InboxItemDto, InboxWaitingDto } from '@shakti/contracts';
import type { Route } from 'next';
import type en from '../../messages/en.json';
import { dueFromLocal, localFromIso } from './customers';

/** A kind of item, by its words under `agentInbox.kinds`. */
export type InboxKind = keyof (typeof en)['agentInbox']['kinds'];

/** The groups in the order the inbox lists them: what a customer or a late step waits for first. */
export const INBOX_KINDS: Readonly<Record<string, InboxKind>> = {
  'messaging.reply.send': 'reply',
  'projects.sla.alert': 'step',
  'documents.request.create': 'papers',
  'projects.slot.propose': 'visit',
  'sales.quote.create': 'quote',
  'crm.lead.qualification.set': 'details',
  'crm.task.create': 'task',
  'messaging.template.request': 'message',
  'crm.opportunity.assign': 'give',
  'crm.duplicate.suggest': 'same',
  routed_work: 'passed',
};
const ORDER = Object.keys(INBOX_KINDS);

/** The kind of a group; one this screen does not know yet has words of its own. */
export const kindOf = (group: string): InboxKind =>
  Object.hasOwn(INBOX_KINDS, group) ? (INBOX_KINDS[group] ?? 'other') : 'other';

export const groupOf = (item: Pick<InboxItemDto, 'kind' | 'actionType'>): InboxGroup =>
  item.kind === 'routed_work' ? 'routed_work' : (item.actionType ?? 'routed_work');

const placeOf = (group: string): number => {
  const at = ORDER.indexOf(group);
  return at < 0 ? ORDER.length : at;
};

export interface InboxListGroup {
  group: string;
  items: InboxItemDto[];
  /** How many of them wait in all, listed here or not. */
  open: number;
}

/** The items under their groups, each group in the list's own order. */
export function groupsOf(
  items: readonly InboxItemDto[],
  counts: InboxWaitingDto['groups'],
  company: number | undefined,
): InboxListGroup[] {
  const groups = new Map<string, InboxItemDto[]>();
  for (const item of items) {
    const group = groupOf(item);
    groups.set(group, [...(groups.get(group) ?? []), item]);
  }
  return [...groups]
    .sort(([a], [b]) => placeOf(a) - placeOf(b))
    .map(([group, listed]) => ({
      group,
      items: listed,
      open: Math.max(listed.length, openOf(counts, { group, company })),
    }));
}

/** How many items wait: all of them, or those of a group or a company. */
export const openOf = (
  counts: InboxWaitingDto['groups'],
  { group, company }: { group?: string | undefined; company?: number | undefined } = {},
): number =>
  counts
    .filter((c) => group === undefined || c.group === group)
    .filter((c) => company === undefined || c.entityId === company)
    .reduce((sum, c) => sum + c.open, 0);

/** The groups that have something waiting, in the list's order, for the filter by kind. */
export const waitingGroups = (counts: InboxWaitingDto['groups']): string[] =>
  [...new Set(counts.map((c) => c.group))].sort((a, b) => placeOf(a) - placeOf(b));

/** What the address of the inbox may say. */
export interface InboxAddress {
  view: 'waiting' | 'decided';
  group: string | undefined;
  company: number | undefined;
  item: string | undefined;
  after: string | undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Reads the address; what it cannot read is left out, as if it were not there. */
export function inboxAddress(
  params: Readonly<Record<string, string | string[] | undefined>>,
): InboxAddress {
  const one = (name: string) => {
    const value = params[name];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const company = Number(one('company'));
  const [group, item, after] = [one('kind'), one('item'), one('after')];
  return {
    view: one('view') === 'decided' ? 'decided' : 'waiting',
    group: group !== undefined && Object.hasOwn(INBOX_KINDS, group) ? group : undefined,
    company: Number.isInteger(company) && company > 0 ? company : undefined,
    item: item !== undefined && UUID.test(item) ? item : undefined,
    after: after !== undefined && after.length <= 200 ? after : undefined,
  };
}

/** The inbox with some of its choices; the item chosen stands last, so Back returns to the list. */
export function inboxHref(address: Partial<InboxAddress> = {}): Route {
  const params = new URLSearchParams();
  if (address.view === 'decided') params.set('view', 'decided');
  if (address.group !== undefined) params.set('kind', address.group);
  if (address.company !== undefined) params.set('company', String(address.company));
  if (address.item !== undefined) params.set('item', address.item);
  if (address.after !== undefined) params.set('after', address.after);
  const search = params.toString();
  return search === '' ? '/inbox' : `/inbox?${search}`;
}

/** What a person does with an item: a suggestion to act on oneself is dismissed, work is done. */
export type InboxDecision = 'approve' | 'reject' | 'dismiss' | 'complete';

/** One press, as the page holds it for ten seconds and then sends it. */
export interface InboxPress {
  entityId: number;
  itemId: string;
  decision: InboxDecision;
  /** Only what the person changed; none when it goes as the assistant wrote it. */
  changes?: Record<string, string>;
}

/**
 * Whether the person acts on the item themselves rather than deciding on it: a suggestion of an
 * assistant that may only suggest, or work a colleague passed on.
 */
export const actYourself = (item: Pick<InboxItemDto, 'kind' | 'autonomy'>): boolean =>
  item.kind === 'routed_work' || item.autonomy === 'suggest';

/** The decision that leaves an item as it is, or marks work as done. */
export const lesserDecision = (item: InboxItemDto): InboxDecision =>
  item.kind === 'routed_work' ? 'complete' : actYourself(item) ? 'dismiss' : 'reject';

/** Whether it can be carried out from here: never a reply about a visit of an ended project. */
export const canCarryOut = (item: InboxItemDto): boolean => !actYourself(item) && !item.visitEnded;

/** AG1: a suggested quote, whose lines are changed in the quote builder. */
export const suggestedQuote = (item: InboxItemDto): boolean =>
  item.actionType === 'sales.quote.create' && item.subjectType === 'opportunity';

type Field = InboxItemDto['fields'][number];

/** The fields that are boxes on the page: words and times. A quote's lines have a page of theirs. */
export const boxesOf = (item: InboxItemDto): Field[] =>
  actYourself(item) || item.visitEnded
    ? []
    : item.fields.filter((f) => f.kind === 'text' || f.kind === 'date_time');

/** A field as its box first shows it: a time in India, to the minute. */
export const startingValue = (field: Field): string =>
  field.value === null ? '' : field.kind === 'date_time' ? localFromIso(field.value) : field.value;

/** What the person typed into an item's boxes, by the field's name. */
export type InboxDraft = Readonly<Record<string, string>>;

/** The press for an item with what was typed: only what differs from the suggestion is sent. */
export function pressOf(
  item: InboxItemDto,
  decision: InboxDecision,
  draft: InboxDraft = {},
): InboxPress {
  const press: InboxPress = { entityId: item.entityId, itemId: item.id, decision };
  if (decision !== 'approve') return press;
  const changes: Record<string, string> = {};
  for (const field of boxesOf(item)) {
    const typed = draft[field.name]?.replaceAll('\r\n', '\n').trim();
    if (typed === undefined || typed === startingValue(field).trim()) continue;
    // A time the browser could not read stays as typed; the command refuses it in words.
    changes[field.name] = field.kind === 'date_time' ? (dueFromLocal(typed) ?? typed) : typed;
  }
  return Object.keys(changes).length === 0 ? press : { ...press, changes };
}

/** The person a call is for, by its id and, as far as it is known, name. */
function calledBy(item: InboxItemDto): { id: string; name: string | null } | undefined {
  const person = item.summary.find((s) => s.name === 'assigneeId');
  return person?.value == null ? undefined : { id: person.value, name: person.label ?? null };
}

export interface CallsOfOne {
  personId: string;
  name: string | null;
  items: InboxItemDto[];
}

/**
 * The calls that may be added together (point 14): two or more that wait for a yes, for the same
 * person to do in the same company. No other kind has this: a message to a customer is always
 * decided alone.
 */
export function callsToAddTogether(items: readonly InboxItemDto[]): CallsOfOne[] {
  const people = new Map<string, CallsOfOne>();
  for (const item of items) {
    if (groupOf(item) !== 'crm.task.create' || !canCarryOut(item)) continue;
    const person = calledBy(item);
    if (person === undefined) continue;
    const key = `${String(item.entityId)}:${person.id}`;
    const calls = people.get(key) ?? { personId: person.id, name: person.name, items: [] };
    calls.items.push(item);
    people.set(key, calls);
  }
  return [...people.values()].filter((p) => p.items.length > 1);
}

/** The time a row shows: when the call or the visit would be, or when the item came. */
export const whenOf = (item: InboxItemDto): string =>
  item.fields.find((f) => (f.name === 'dueAt' || f.name === 'startsAt') && f.value !== null)
    ?.value ?? item.createdAt;

/**
 * The first box that must hold something and does not: the words of a reply, a date and time. The
 * command refuses these too; said here, the person hears it before the ten seconds and not after.
 */
export const emptyBox = (item: InboxItemDto, draft: InboxDraft = {}): string | undefined =>
  boxesOf(item).find(
    (field) =>
      (field.kind === 'date_time' || field.name === 'body') &&
      (draft[field.name] ?? startingValue(field)).trim() === '',
  )?.name;
