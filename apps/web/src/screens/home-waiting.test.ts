import {
  HOME_WAITING_KINDS,
  HomeWaitingDto,
  newId,
  type HomeWaitingKind,
  type PermissionGrant,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { DAY_SECTIONS } from './home';
import {
  homeReach,
  KINDS_OF_SECTION,
  lineButton,
  lineHref,
  mayAct,
  rowHref,
  WAITING,
  waitingKind,
  waitingLines,
  type WaitingPart,
} from './home-waiting';

const NOW = new Date('2026-12-23T05:50:00Z');

const part = (
  kind: HomeWaitingKind,
  entityId: number,
  count: number,
  extra: Partial<WaitingPart> & { row?: Record<string, unknown> } = {},
): WaitingPart => {
  const { row, people, ...rest } = extra;
  const at = rest.at ?? '2026-12-23T03:30:00.000Z';
  return {
    ...HomeWaitingDto.parse({
      kind,
      entityId,
      count,
      time: 'since',
      next: null,
      rows: Array.from({ length: Math.min(count, 3) }, () => ({
        id: newId(),
        at,
        accountId: newId(),
        ...row,
      })),
      ...rest,
      at: count === 0 ? null : at,
    }),
    ...(people === undefined ? {} : { people }),
  };
};

const reach = (roles: Record<number, StaffRoleKey>, viewed = Object.keys(roles).map(Number)) =>
  homeReach(
    Object.entries(roles).map(([id, role]) => ({
      entityId: Number(id),
      grants: grantsForRole(role) as PermissionGrant[],
    })),
    viewed,
  );

const only = (parts: WaitingPart[]) => {
  const [line] = waitingLines(parts);
  if (line === undefined) throw new Error('no line');
  return line;
};

describe('the table of kinds', () => {
  it('has every kind with its sentence for one, for many and its list’s heading', () => {
    expect(Object.keys(WAITING).sort()).toEqual([...HOME_WAITING_KINDS].sort());
    const words = en.home.waiting.kind as Record<string, Record<string, string>>;
    for (const kind of HOME_WAITING_KINDS) {
      expect(words[kind]?.one, kind).toBeTruthy();
      expect(words[kind]?.many, kind).toContain('{count');
      expect(en.home.waiting.button[WAITING[kind].button], kind).toBeTruthy();
    }
  });

  it('gives each of the five roles kinds its own grants let it read', () => {
    for (const section of DAY_SECTIONS) {
      expect(KINDS_OF_SECTION[section].length, section).toBeGreaterThan(0);
      expect(new Set(KINDS_OF_SECTION[section]).size).toBe(KINDS_OF_SECTION[section].length);
    }
  });

  it('opens every kind’s record on a page of the app for an Executive', () => {
    const exec = reach({ 3: 'executive' });
    for (const kind of HOME_WAITING_KINDS) {
      const line = only([part(kind, 3, 1)]);
      expect(lineHref(line, exec, NOW), kind).toMatch(/^\/[a-z]/);
      expect(lineHref(line, exec, NOW), kind).toBe(
        rowHref(kind, line.rows[0] ?? ({} as never), exec, NOW),
      );
    }
  });
});

describe('waitingLines', () => {
  it('adds up a kind over the companies once and leaves out what does not wait', () => {
    const lines = waitingLines([
      part('orders_held', 2, 2, { at: '2026-12-22T03:30:00.000Z' }),
      part('orders_held', 3, 3, { at: '2026-12-21T03:30:00.000Z' }),
      part('orders_held', 4, 0),
      part('leave_to_decide', 3, 0),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      kind: 'orders_held',
      count: 5,
      at: '2026-12-21T03:30:00.000Z',
      entityIds: [2, 3],
      asked: [2, 3, 4],
    });
    // The first of all companies stands first.
    expect(lines[0]?.rows[0]?.entityId).toBe(3);
  });

  it('puts what is past its limit first, a new lead past it included', () => {
    const kinds = (parts: WaitingPart[]) => waitingLines(parts).map((l) => l.kind);
    expect(
      kinds([
        part('leave_to_decide', 3, 1),
        part('leads_without_owner', 3, 1),
        part('projects_late', 3, 1),
        part('first_calls_late', 3, 1),
      ]),
    ).toEqual(['first_calls_late', 'projects_late', 'leads_without_owner', 'leave_to_decide']);
    expect(kinds([part('leads_new', 3, 2), part('chats_waiting', 3, 1)])).toEqual([
      'leads_new',
      'chats_waiting',
    ]);
    const late = only([part('leads_new', 3, 5, { late: 2 })]);
    expect(late).toMatchObject({ late: true, past: 2, count: 5 });
    expect(only([part('leads_new', 3, 5, { late: 0 })]).late).toBe(false);
  });

  it('says who has them over every company, most first', () => {
    const a = { id: newId(), name: 'First' };
    const b = { id: newId(), name: 'Second' };
    const at = '2026-12-23T03:30:00.000Z';
    const line = only([
      part('first_calls_late', 2, 2, { people: [{ person: a, count: 2, at }] }),
      part('first_calls_late', 3, 5, {
        people: [
          { person: b, count: 3, at },
          { person: null, count: 1, at },
          { person: a, count: 1, at },
        ],
      }),
    ]);
    expect(line.people.map((p) => [p.name, p.count])).toEqual([
      ['First', 3],
      ['Second', 3],
      [null, 1],
    ]);
  });
});

describe('where a line leads', () => {
  const held = [part('orders_held', 2, 2), part('orders_held', 3, 1)];

  it('opens the area’s own list only where it holds exactly the same records', () => {
    const both = reach({ 2: 'executive', 3: 'executive' });
    expect(lineHref(only(held), both, NOW)).toBe('/orders?show=held');
    // An Executive of one company and a caller of another: the orders list would show both.
    const mixed = reach({ 2: 'executive', 3: 'executive', 4: 'tele_caller_lc' });
    expect(lineHref(only(held), mixed, NOW)).toBe('/home?list=orders_held');
    expect(lineHref(only([...held, part('orders_held', 4, 0)]), mixed, NOW)).toBe(
      '/orders?show=held',
    );
  });

  it('opens a company’s own report for one company and Home’s list for several', () => {
    const both = reach({ 2: 'executive', 3: 'executive' });
    const one = only([
      part('purchase_orders_to_approve', 2, 0),
      part('purchase_orders_to_approve', 3, 4),
    ]);
    expect(lineHref(one, both, NOW)).toContain('company=3&view=awaiting_approval');
    const two = only([
      part('purchase_orders_to_approve', 2, 1),
      part('purchase_orders_to_approve', 3, 4),
    ]);
    expect(lineHref(two, both, NOW)).toBe('/home?list=purchase_orders_to_approve');
  });

  it('opens nothing the person’s menu does not open in that company', () => {
    const caller = reach({ 3: 'tele_caller_cc' });
    const line = only([part('people_not_in', 3, 1)]);
    expect(lineHref(line, caller, NOW)).toBeUndefined();
    // A lead whose customer the reader cannot name has no page to open.
    const nameless = only([part('leads_new', 3, 1, { row: { accountId: null } })]);
    expect(lineHref(nameless, caller, NOW)).toBeUndefined();
  });
});

describe('what a person may do', () => {
  it('gives the act’s word to who may act, and "open" to everybody else', () => {
    const line = only([part('orders_held', 3, 2)]);
    expect(lineButton(line, reach({ 3: 'executive' }))).toBe('decide');
    expect(lineButton(line, reach({ 3: 'general_manager' }))).toBe('open');
    // The grant counts in the line's own company alone.
    expect(lineButton(line, reach({ 2: 'executive', 3: 'general_manager' }))).toBe('open');
  });

  it('lets a purchase order that answers for itself have the last word', () => {
    const exec = reach({ 3: 'executive' });
    const answer = (mayDecide: boolean) =>
      mayAct(only([part('purchase_orders_to_approve', 3, 1, { row: { mayDecide } })]), exec);
    expect(answer(true)).toBe(true);
    expect(answer(false)).toBe(false);
  });
});

describe('waitingKind', () => {
  it('takes a known kind from the address and nothing else', () => {
    expect(waitingKind('orders_held')).toBe('orders_held');
    expect(waitingKind(['leads_new', 'x'])).toBe('leads_new');
    expect(waitingKind('users')).toBeUndefined();
    expect(waitingKind(undefined)).toBeUndefined();
  });
});
