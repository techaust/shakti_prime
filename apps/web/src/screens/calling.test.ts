import type { CallQueueItemDto, CallQueuePageDto, DispositionDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { defaultCallbackLocal, suggestedLostReason } from './call-details';
import {
  inShownOrder,
  memberOf,
  memberTeamInput,
  nextLead,
  outcomeForKey,
  outcomeNeeds,
  queueGroupOf,
  queueGroups,
  queueInput,
  shortcutFor,
  withFirstPage,
  withNextPage,
} from './calling';

const key = (
  k: string,
  mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
) => shortcutFor({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });

describe('shortcutFor', () => {
  it('maps N, D, / and the number keys', () => {
    expect(key('n')).toEqual({ kind: 'next' });
    expect(key('N')).toEqual({ kind: 'next' });
    expect(key('d')).toEqual({ kind: 'dial' });
    expect(key('/')).toEqual({ kind: 'search' });
    expect(key('1')).toEqual({ kind: 'outcome', key: 1 });
    expect(key('9')).toEqual({ kind: 'outcome', key: 9 });
  });

  it('leaves every other key, and keys with a modifier, to the browser', () => {
    expect(key('0')).toBeUndefined();
    expect(key('x')).toBeUndefined();
    expect(key('Enter')).toBeUndefined();
    expect(key('n', { ctrlKey: true })).toBeUndefined();
    expect(key('d', { metaKey: true })).toBeUndefined();
    expect(key('1', { altKey: true })).toBeUndefined();
  });
});

describe('outcomeNeeds', () => {
  it('asks a callback for its time, a lost lead for its reason, a parked open lead for its reason', () => {
    expect(outcomeNeeds('callback', 'open')).toBe('callbackTime');
    expect(outcomeNeeds('callback', 'nurture')).toBe('callbackTime');
    expect(outcomeNeeds('not_interested', 'open')).toBe('lostReason');
    expect(outcomeNeeds('wrong_number', 'nurture')).toBe('lostReason');
    expect(outcomeNeeds('nurture', 'open')).toBe('nurtureReason');
  });

  it('saves the rest on the key alone', () => {
    expect(outcomeNeeds('retry', 'open')).toBeUndefined();
    expect(outcomeNeeds('qualified', 'open')).toBeUndefined();
    expect(outcomeNeeds('nurture', 'nurture')).toBeUndefined();
  });

  it('suggests a lost reason that fits the outcome', () => {
    expect(suggestedLostReason('wrong_number')).toBe('not_reachable');
    expect(suggestedLostReason('not_interested')).toBe('not_interested');
  });
});

describe('outcomeForKey and nextLead', () => {
  const outcome = (k: number): DispositionDto => ({
    id: `0199e2e0-0000-7000-8000-00000000000${String(k)}`,
    entityId: null,
    segment: null,
    key: k,
    code: `code_${String(k)}`,
    label: `Outcome ${String(k)}`,
    nextAction: 'retry',
  });

  it('finds the outcome on a key, and none on a key with no outcome', () => {
    const list = [outcome(1), outcome(3)];
    expect(outcomeForKey(list, 3)?.code).toBe('code_3');
    expect(outcomeForKey(list, 2)).toBeUndefined();
  });

  const item = (id: string) => ({ opportunityId: id }) as CallQueueItemDto;

  it('moves to the next lead, starting from the first', () => {
    const items = [item('a'), item('b'), item('c')];
    expect(nextLead(items, undefined)?.opportunityId).toBe('a');
    expect(nextLead(items, 'a')?.opportunityId).toBe('b');
    // From the last lead, back to the first.
    expect(nextLead(items, 'c')?.opportunityId).toBe('a');
    // The only lead of the queue is already open: there is no other.
    expect(nextLead([item('a')], 'a')).toBeUndefined();
    // The open lead left the queue after its call: the first lead is next.
    expect(nextLead(items, 'gone')?.opportunityId).toBe('a');
    expect(nextLead([], undefined)).toBeUndefined();
  });
});

describe('defaultCallbackLocal', () => {
  it('starts at 10:00 India time the next day', () => {
    expect(defaultCallbackLocal(new Date('2026-10-05T11:00:00+05:30'))).toBe('2026-10-06T10:00');
    // 23:30 IST on the 5th is still the 5th in India: the 6th at 10:00.
    expect(defaultCallbackLocal(new Date('2026-10-05T18:00:00Z'))).toBe('2026-10-06T10:00');
    expect(defaultCallbackLocal(new Date('2026-10-31T20:00:00+05:30'))).toBe('2026-11-01T10:00');
  });
});

describe('the groups of the queue', () => {
  const item = (opportunityId: string, reason: CallQueueItemDto['reason'], attempts = 0) =>
    ({ opportunityId, reason, attempts }) as CallQueueItemDto;

  it('tells a call the customer asked for from one that nobody answered', () => {
    expect(queueGroupOf(item('1', 'call_due'))).toBe('asked');
    expect(queueGroupOf(item('1', 'call_due', 2))).toBe('again');
    expect(queueGroupOf(item('1', 'nurture_due', 2))).toBe('followUp');
    expect(queueGroupOf(item('1', 'first_call_late'))).toBe('new');
    expect(queueGroupOf(item('1', 'not_called'))).toBe('new');
    expect(queueGroupOf(item('1', 'to_call'))).toBe('ready');
  });

  it('puts calls that are due before new leads, and keeps the order of the queue in a group', () => {
    const items = [
      item('a', 'to_call'),
      item('b', 'first_call_late'),
      item('c', 'call_due'),
      item('d', 'not_called'),
      item('e', 'call_due', 1),
    ];
    expect(queueGroups(items).map((g) => [g.key, g.items.map((i) => i.opportunityId)])).toEqual([
      ['asked', ['c']],
      ['again', ['e']],
      ['new', ['b', 'd']],
      ['ready', ['a']],
    ]);
    expect(inShownOrder(items).map((i) => i.opportunityId)).toEqual(['c', 'e', 'b', 'd', 'a']);
  });
});

describe('queueInput', () => {
  const callerId = '01990000-0000-7000-8000-00000000e001';

  it('reads the caller’s own queue in every company of the request', () => {
    expect(queueInput(undefined)).toEqual({ limit: 50 });
    expect(queueInput(undefined, 'next')).toEqual({ limit: 50, cursor: 'next' });
    expect(queueInput(undefined, null)).toEqual({ limit: 50 });
  });

  it('reads a member’s queue in the company of the address, the first time and every time after', () => {
    const member = { callerId, entityId: 2 };
    expect(queueInput(member)).toEqual({ limit: 50, callerId, entityId: 2 });
    expect(queueInput(member, 'next')).toEqual({
      limit: 50,
      cursor: 'next',
      callerId,
      entityId: 2,
    });
  });

  it('names no company when the address has none', () => {
    expect(queueInput({ callerId })).toEqual({ limit: 50, callerId });
  });
});

describe('memberOf and memberTeamInput', () => {
  const [me, other] = ['e001', 'e002'].map((n) => `01990000-0000-7000-8000-00000000${n}`) as [
    string,
    string,
  ];

  it('takes the person and the company of the address, one’s own row of the team among them', () => {
    expect(memberOf(other, '2', me)).toEqual({ callerId: other, entityId: 2 });
    expect(memberOf(other, undefined, me)).toEqual({ callerId: other });
    // One's own queue in one company is what that row counts; with no company it is one's own screen.
    expect(memberOf(me, '2', me)).toEqual({ callerId: me, entityId: 2 });
    expect(memberOf(me, undefined, me)).toBeUndefined();
    expect(memberOf(me, 'two', me)).toBeUndefined();
    expect(memberOf(me.toUpperCase(), undefined, me)).toBeUndefined();
  });

  it('takes nothing that names no person', () => {
    for (const person of [undefined, '', 'me', [other, me], `${other}0`]) {
      expect(memberOf(person, '2', me)).toBeUndefined();
    }
  });

  it('asks for the member’s name in the company of the address alone', () => {
    expect(memberTeamInput({ callerId: other, entityId: 2 })).toEqual({ entityId: 2 });
    expect(memberTeamInput({ callerId: other })).toEqual({});
  });
});

describe('withFirstPage', () => {
  const page = (nextCursor: string | null, ...ids: string[]) =>
    ({
      items: ids.map((opportunityId) => ({ opportunityId })),
      nextCursor,
    }) as CallQueuePageDto;

  it('keeps what was loaded below the first page, each lead once', () => {
    expect(withFirstPage(page('third', 'a', 'b', 'c', 'd'), page('second', 'c', 'e'))).toEqual(
      page('third', 'c', 'e', 'a', 'b', 'd'),
    );
  });

  it('takes the first page as it is when nothing more was loaded, or nothing more is left', () => {
    expect(withFirstPage(page('second', 'a', 'b'), page('second', 'b', 'c'))).toEqual(
      page('second', 'b', 'c'),
    );
    expect(withFirstPage(page(null, 'a', 'b', 'c'), page(null, 'c'))).toEqual(page(null, 'c'));
  });
});

describe('withNextPage', () => {
  it('adds the page after what is shown, less the leads already there', () => {
    const page = (nextCursor: string | null, ...ids: string[]) =>
      ({
        items: ids.map((opportunityId) => ({ opportunityId })),
        nextCursor,
        asOf: `asOf ${ids[0] ?? ''}`,
      }) as CallQueuePageDto;
    expect(withNextPage(page('next', 'a', 'b'), page(null, 'b', 'c'))).toEqual({
      ...page(null, 'a', 'b', 'c'),
      asOf: 'asOf b',
    });
  });
});
