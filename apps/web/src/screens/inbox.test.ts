import { AGENT_ACTION_TYPES } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { passedOn, reply, suggestion } from '../testing/inbox-items';
import {
  callsToAddTogether,
  canCarryOut,
  emptyBox,
  groupsOf,
  INBOX_KINDS,
  inboxAddress,
  inboxHref,
  kindOf,
  lesserDecision,
  openOf,
  pressOf,
  waitingGroups,
} from './inbox';

const counts = [
  { entityId: 1, group: 'crm.task.create' as const, open: 4 },
  { entityId: 2, group: 'crm.task.create' as const, open: 2 },
  { entityId: 1, group: 'messaging.reply.send' as const, open: 1 },
];

describe('the kinds of the Agent Inbox', () => {
  it('has words of its own for every action that waits for a person', () => {
    // What an assistant settles while it takes in a lead, or writes for the morning, never waits here.
    const never = ['triage.pipeline.choose', 'triage.score.adjust', 'agents.briefing.compose'];
    const waits = Object.keys(AGENT_ACTION_TYPES).filter((type) => !never.includes(type));
    expect(waits.filter((type) => !Object.hasOwn(INBOX_KINDS, type))).toEqual([]);
    expect(kindOf('something.new')).toBe('other');
  });

  it('stands a customer’s reply first, and counts what waits by kind and company', () => {
    expect(waitingGroups(counts)).toEqual(['messaging.reply.send', 'crm.task.create']);
    expect(openOf(counts)).toBe(7);
    expect(openOf(counts, { group: 'crm.task.create' })).toBe(6);
    expect(openOf(counts, { group: 'crm.task.create', company: 2 })).toBe(2);
    const groups = groupsOf([suggestion(1, 'Asha'), reply(2, 'Bina')], counts, undefined);
    expect(groups.map((g) => [g.group, g.items.length, g.open])).toEqual([
      ['messaging.reply.send', 1, 1],
      ['crm.task.create', 1, 6],
    ]);
  });
});

describe('the address of the Agent Inbox', () => {
  it('says the view, the filters and the item, and reads back what it wrote', () => {
    const item = reply(1, 'Asha').id;
    const href = inboxHref({ group: 'crm.task.create', company: 2, item });
    expect(href).toBe(`/inbox?kind=crm.task.create&company=2&item=${item}`);
    const read = inboxAddress(Object.fromEntries(new URL(href, 'http://x').searchParams));
    expect(read).toEqual({
      view: 'waiting',
      group: 'crm.task.create',
      company: 2,
      item,
      after: undefined,
    });
    expect(inboxHref()).toBe('/inbox');
  });

  it('leaves out what it cannot read', () => {
    const none = { group: undefined, company: undefined, item: undefined, after: undefined };
    expect(
      inboxAddress({ kind: 'toString', company: '-1', item: "x' or 1", after: 'a'.repeat(201) }),
    ).toEqual({ view: 'waiting', ...none });
    expect(inboxAddress({ kind: ['a', 'b'], company: '1.5', item: '' })).toEqual({
      view: 'waiting',
      ...none,
    });
    // The shape of an id that no record has: the page says the item is gone, not that a box is wrong.
    expect(inboxAddress({ item: '01a2aa8e-82e9-0000-0000-000000000000' })).toEqual({
      view: 'waiting',
      ...none,
    });
  });
});

describe('a person’s answer', () => {
  it('sends only what differs from the suggestion, a time as the moment it is in India', () => {
    const call = suggestion(1, 'Asha');
    expect(pressOf(call, 'approve', { dueAt: '2026-12-01T10:00', title: 'Call Asha' })).toEqual({
      entityId: 1,
      itemId: call.id,
      decision: 'approve',
    });
    expect(pressOf(call, 'approve', { dueAt: '2026-12-01T11:30', title: '' }).changes).toEqual({
      dueAt: '2026-12-01T06:00:00.000Z',
      title: '',
    });
  });

  it('leaves the typed words behind when nothing is carried out', () => {
    expect(pressOf(reply(1, 'Asha'), 'reject', { body: 'Mine' })).not.toHaveProperty('changes');
  });

  it('is named by what the item is', () => {
    expect(lesserDecision(reply(1, 'Asha'))).toBe('reject');
    expect(lesserDecision(suggestion(1, 'Asha', { autonomy: 'suggest' }))).toBe('dismiss');
    expect(lesserDecision(passedOn(1, 'Asha'))).toBe('complete');
    expect(canCarryOut(reply(1, 'Asha', { visitEnded: true }))).toBe(false);
  });

  it('needs its words and its time', () => {
    expect(emptyBox(reply(1, 'Asha'), { body: ' ' })).toBe('body');
    expect(emptyBox(suggestion(1, 'Asha'), { dueAt: '' })).toBe('dueAt');
    // A call may have no note.
    expect(emptyBox(suggestion(1, 'Asha'), { title: '' })).toBeUndefined();
  });
});

describe('calls that may be added together', () => {
  it('are two or more for one person in one company, and nothing that reaches a customer', () => {
    const other = suggestion(5, 'Elan', {
      summary: [{ name: 'assigneeId', kind: 'person', value: 'someone', label: null }],
    });
    const found = callsToAddTogether([
      suggestion(1, 'Asha'),
      suggestion(2, 'Bina'),
      suggestion(3, 'Chetan', { entityId: 2 }),
      suggestion(4, 'Divya', { autonomy: 'suggest' }),
      other,
      reply(6, 'Farid'),
      reply(7, 'Gita'),
    ]);
    expect(found.map((f) => [f.name, f.items.map((i) => i.subjectName)])).toEqual([
      ['Priya', ['Asha', 'Bina']],
    ]);
  });
});
