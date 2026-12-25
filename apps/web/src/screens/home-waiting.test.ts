import {
  HOME_WAITING_KINDS,
  HomeWaitingDto,
  newId,
  type HomeWaitingKind,
  type StaffRoleKey,
  type TeamQueueDto,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { intersectGrants } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { DAY_SECTIONS } from './home';
import { homeReach } from './menu-access';
import {
  homeList,
  homeListHref,
  KINDS_OF_SECTION,
  lateCallsHref,
  lineButton,
  lineHref,
  listBlocks,
  mayAct,
  rowHref,
  thingsIn,
  WAITING,
  waitingKind,
  waitingLines,
  type WaitingPart,
} from './home-waiting';

const ME = newId();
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

/** What a person of these roles reaches, viewing all their companies unless told otherwise. */
const reach = (roles: Record<number, StaffRoleKey>, viewed = Object.keys(roles).map(Number)) => {
  const entities = Object.entries(roles).map(([id, roleKey]) => ({
    entityId: Number(id),
    entityName: 'A company',
    teamId: null,
    roleKey,
    grants: [...grantsForRole(roleKey)],
  }));
  const seen = entities.filter((e) => viewed.includes(e.entityId));
  return homeReach(seen, viewed, ME, intersectGrants(seen));
};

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

  it('gives each role kinds of its own, once, but the engineer, whose work is in the field app', () => {
    for (const section of DAY_SECTIONS) {
      if (section === 'field') expect(KINDS_OF_SECTION[section]).toEqual([]);
      else expect(KINDS_OF_SECTION[section].length, section).toBeGreaterThan(0);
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

  it('puts what has waited longest first among the late, and among the rest', () => {
    const at = (day: number) => ({ at: `2026-12-${String(day)}T03:30:00.000Z` });
    expect(
      waitingLines([
        part('first_calls_late', 3, 1, at(22)),
        part('projects_late', 3, 1, at(12)),
        part('leads_without_owner', 3, 1, at(21)),
        part('leave_to_decide', 3, 1, at(11)),
      ]).map((l) => l.kind),
    ).toEqual(['projects_late', 'first_calls_late', 'leave_to_decide', 'leads_without_owner']);
  });

  it('counts the group’s own records once, which every company answers', () => {
    const lists = (entityId: number, own: number) => {
      const p = part('price_lists_unpriced', entityId, 2 + own, { shared: 2 });
      return { ...p, rows: p.rows.map((r, i) => (i < 2 ? { ...r, id: GROUP[i] ?? r.id } : r)) };
    };
    const GROUP = [newId(), newId()];
    const parts = [lists(2, 1), lists(3, 0), lists(4, 0)];
    const line = only(parts);
    expect(line.count).toBe(3);
    expect(line.rows).toHaveLength(3);
    // The list says them once as well, before the companies' own.
    const blocks = listBlocks(parts);
    expect(blocks.map((b) => [b.entityId, b.count, b.rows.length])).toEqual([
      [null, 2, 2],
      [2, 1, 1],
    ]);
    expect(blocks.flatMap((b) => b.rows.map((r) => r.id))).toHaveLength(line.count);
    // In one company there is nothing to tell apart.
    expect(listBlocks([lists(2, 1)]).map((b) => [b.entityId, b.count])).toEqual([[2, 3]]);
  });

  it('counts things and not lines, those past their limit where a line says so', () => {
    const lines = waitingLines([part('leads_new', 3, 5, { late: 2 }), part('projects_late', 3, 3)]);
    expect(thingsIn(lines)).toBe(8);
    expect(thingsIn(lines, true)).toBe(5);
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
    // The orders list would show the third company's too, unless its orders were asked for.
    const mixed = reach({ 2: 'executive', 3: 'executive', 4: 'general_manager' });
    expect(lineHref(only(held), mixed, NOW)).toBe('/home?list=orders_held');
    expect(lineHref(only([...held, part('orders_held', 4, 0)]), mixed, NOW)).toBe(
      '/orders?show=held',
    );
  });

  it('opens Buying’s list of just those, for one company or for every one viewed', () => {
    const both = reach({ 2: 'executive', 3: 'executive' });
    const one = only([
      part('purchase_orders_to_approve', 2, 0),
      part('purchase_orders_to_approve', 3, 4),
    ]);
    expect(lineHref(one, both, NOW)).toBe(
      '/procurement/orders?company=3&view=attention&only=approve',
    );
    const two = only([
      part('purchase_orders_to_approve', 2, 1),
      part('purchase_orders_to_approve', 3, 4),
    ]);
    expect(lineHref(two, both, NOW)).toBe('/procurement/orders?view=attention&only=approve');
    // A company viewed and not asked would stand in that list too, so Home shows its own.
    const third = reach({ 2: 'executive', 3: 'executive', 4: 'executive' });
    expect(lineHref(two, third, NOW)).toBe('/home?list=purchase_orders_to_approve');
  });

  it.each<[HomeWaitingKind, StaffRoleKey, string]>([
    ['counts_to_check', 'inventory_manager', '/inventory/counts?company=3&view=open&state=review'],
    ['claims_at_supplier', 'inventory_manager', '/inventory/warranty?company=3&state=rma_raised'],
    ['visits_to_book', 'project_manager', '/projects/schedule?company=3#waiting'],
    ['tally_records_unmatched', 'accounts', '/finance/reconciliation?company=3'],
    ['tally_checks_held', 'accounts', '/tally-checks?company=3'],
    ['claims_to_check', 'accounts', '/finance/expenses?company=3&view=waiting'],
    ['claims_to_pay', 'accounts', '/finance/expenses?company=3&view=approved'],
    ['credit_notes_to_write', 'accounts', '/finance/reconciliation?company=3&view=credit-notes'],
    ['money_to_give_back', 'accounts', '/finance/reconciliation?company=3&view=give-back'],
    ['attendance_to_decide', 'hr_admin', '/hr/attendance/team?company=3&view=decide'],
    // No list of the area holds exactly these, so Home shows its own.
    ['dispatches_to_send', 'inventory_manager', '/home?list=dispatches_to_send'],
    ['dispatches_without_eway', 'accounts', '/home?list=dispatches_without_eway'],
    ['dealers_over_limit', 'accounts', '/home?list=dealers_over_limit'],
  ])('%s: for a %s of one company, %s', (kind, role, address) => {
    expect(lineHref(only([part(kind, 3, 4)]), reach({ 3: role }), NOW)).toBe(address);
  });

  it('opens Papers and approvals on its group, for one company or for all of them', () => {
    const two = reach({ 2: 'project_manager', 3: 'project_manager' });
    for (const [kind, group] of [
      ['checks_to_sign', 'check'],
      ['approvals_to_send', 'approval'],
      ['papers_to_file', 'paper'],
    ] as const) {
      const one = only([part(kind, 2, 0), part(kind, 3, 2)]);
      expect(lineHref(one, two, NOW)).toBe(`/projects/approvals?kind=${group}&company=3`);
      const both = only([part(kind, 2, 1), part(kind, 3, 2)]);
      expect(lineHref(both, two, NOW)).toBe(`/projects/approvals?kind=${group}`);
    }
  });

  it('opens one record on its own page, by what the row says it is', () => {
    const id = newId();
    const manager = reach({ 3: 'project_manager' });
    const visit = only([part('visits_to_book', 3, 1, { row: { projectId: id } })]);
    expect(lineHref(visit, manager, NOW)).toBe(`/projects/schedule/new?company=3&project=${id}`);
    const check = only([part('checks_to_sign', 3, 1, { row: { projectId: id } })]);
    expect(lineHref(check, manager, NOW)).toBe(`/projects/3/${id}?tab=checks`);
    const correction = only([
      part('attendance_to_decide', 3, 1, { row: { id, decision: 'correction' } }),
    ]);
    expect(lineHref(correction, reach({ 3: 'hr_admin' }), NOW)).toBe(
      `/hr/attendance/team/correction/${id}?company=3`,
    );
  });

  it('opens nothing the person’s menu does not open in that company', () => {
    const caller = reach({ 3: 'tele_caller_cc' });
    const line = only([part('people_not_in', 3, 1)]);
    expect(lineHref(line, caller, NOW)).toBeUndefined();
    // A lead whose customer the reader cannot name has no page to open.
    const nameless = only([part('leads_new', 3, 1, { row: { accountId: null } })]);
    expect(lineHref(nameless, caller, NOW)).toBeUndefined();
  });

  it('opens no record the person reads less widely in another company they view', () => {
    const roles = { 2: 'general_manager', 4: 'tele_caller_lc' } as const;
    const one = only([part('orders_held', 2, 1)]);
    const own = only([part('leads_handed_over', 4, 1)]);
    // The orders page would go by the narrower of the two: the converter's own customers.
    const opened = one.rows.map((row) => rowHref('orders_held', row, reach(roles), NOW));
    expect(opened).toEqual([undefined]);
    expect(lineHref(own, reach(roles), NOW)).toContain('/customers/');
    // Home's own list still opens for several, and each record once the company is chosen.
    expect(lineHref(only([part('orders_held', 2, 2)]), reach(roles), NOW)).toBe(
      '/home?list=orders_held',
    );
    expect(lineHref(one, reach(roles, [2]), NOW)).toContain('/orders/');
  });
});

describe('the list an address opens', () => {
  const roles = [
    { entityId: 2, roleKey: 'executive' as const },
    { entityId: 3, roleKey: 'general_manager' as const },
    { entityId: 4, roleKey: 'tele_caller_cc' as const },
  ];
  const opened = (href: string) =>
    homeList(Object.fromEntries(new URL(href, 'https://x.test').searchParams), roles);

  it('asks only the companies whose role counts the kind', () => {
    expect(opened(homeListHref('projects_late'))?.entityIds).toEqual([3]);
    expect(opened(homeListHref('leads_without_owner'))?.entityIds).toEqual([3]);
    expect(opened(homeListHref('people_not_in'))?.entityIds).toEqual([3]);
    expect(opened(homeListHref('customers_past_due'))?.entityIds).toEqual([2]);
    // The Executive's day line names them and the General Manager's list has them: one line of both.
    expect(opened(homeListHref('first_calls_late'))?.entityIds).toEqual([2, 3]);
    expect(opened(homeListHref('leads_new'))?.entityIds).toEqual([4]);
  });

  it('asks the companies of the figure it stands behind', () => {
    const href = homeListHref('projects_late', { figureOf: 'executive' });
    expect(opened(href)?.entityIds).toEqual([2]);
    // A role whose figures do not have the kind changes nothing.
    expect(opened('/home?list=projects_late&for=caller')?.entityIds).toEqual([3]);
  });

  it('has no company for a kind no role of the person names, and only one of theirs by number', () => {
    const caller = [{ entityId: 4, roleKey: 'tele_caller_cc' as const }];
    expect(homeList({ list: 'orders_held' }, caller)).toMatchObject({ entityIds: [] });
    expect(homeList({ list: 'leads_new', company: '2' }, caller)?.entityIds).toEqual([4]);
    expect(homeList({ list: 'leads_new', company: '4', after: 'x' }, caller)).toMatchObject({
      entityIds: [4],
      cursor: 'x',
    });
    expect(homeList({ list: 'leads_new', after: 'x' }, caller)?.cursor).toBeUndefined();
    expect(homeList({}, caller)).toBeUndefined();
  });

  it('falls back on the role whose lane or figure it is where no role of theirs counts the kind', () => {
    // The store counts the quotes that lapse today; a converter has them as a lane of the day.
    const converter = [{ entityId: 4, roleKey: 'tele_caller_lc' as const }];
    expect(homeList({ list: 'quotes_lapsing_today' }, converter)?.entityIds).toEqual([4]);
    const both = [...converter, { entityId: 3, roleKey: 'store_manager' as const }];
    expect(homeList({ list: 'quotes_lapsing_today' }, both)?.entityIds).toEqual([3]);
    expect(homeList({ list: 'quotes_lapsing_today', for: 'converter' }, both)?.entityIds).toEqual([
      4,
    ]);
  });

  it('keeps the person of a team’s late calls, and of no other list', () => {
    const personId = newId();
    expect(opened(homeListHref('team_calls_late', { entityId: 3, personId }))).toMatchObject({
      entityIds: [3],
      personId,
    });
    expect(homeList({ list: 'leads_new', person: personId }, roles)?.personId).toBeUndefined();
    expect(homeList({ list: 'team_calls_late', person: 'x' }, roles)?.personId).toBeUndefined();
  });
});

describe('where a caller’s late calls open', () => {
  const id = newId();
  const at = '2026-12-23T03:30:00.000Z';
  const person = { id, name: 'A caller', count: 3, first: 1, at, entityIds: [3] };
  const lead = reach({ 3: 'sales_team_lead' });
  const queue: Omit<TeamQueueDto, 'due' | 'late'> = {
    callerId: id,
    callerName: 'A caller',
    entityId: 3,
    waiting: 9,
    behindSince: null,
    callsToday: 0,
    dailyTarget: null,
    presence: 'present',
  };

  it('the caller’s queue where it holds just these, and else the list of them', () => {
    expect(lateCallsHref(person, [{ ...queue, due: 2, late: 1 }], lead)).toEqual({
      href: `/calling?caller=${id}&company=3`,
      queue: true,
    });
    // A Lead Converter's queue leaves the qualified leads out.
    const list = { href: `/home?list=team_calls_late&company=3&person=${id}`, queue: false };
    expect(lateCallsHref(person, [{ ...queue, due: 0, late: 1 }], lead)).toEqual(list);
    expect(lateCallsHref(person, [], lead)).toEqual(list);
    expect(
      lateCallsHref({ ...person, entityIds: [2, 3] }, [{ ...queue, due: 2, late: 1 }], lead).href,
    ).toBe(`/home?list=team_calls_late&person=${id}`);
  });

  it('Home’s list where the queues do not open for every company viewed', () => {
    const both = reach({ 3: 'sales_team_lead', 4: 'tele_caller_cc' });
    expect(lateCallsHref(person, [{ ...queue, due: 2, late: 1 }], both).queue).toBe(false);
  });
});

describe('what a person may do', () => {
  it('gives the act’s word to who may act, and "open" to everybody else', () => {
    const line = only([part('orders_held', 3, 2)]);
    expect(lineButton(line, reach({ 3: 'executive' }))).toBe('decide');
    expect(lineButton(line, reach({ 3: 'general_manager' }))).toBe('open');
    // The grant counts in the line's own company alone.
    expect(lineButton(line, reach({ 2: 'executive', 3: 'general_manager' }))).toBe('open');
    // Nor is there anything to decide on where the order itself does not open.
    expect(lineButton(line, reach({ 3: 'executive', 4: 'tele_caller_cc' }))).toBe('open');
  });

  it('sends goods, corrects stock and pays claims only with the grant of it', () => {
    const word = (kind: HomeWaitingKind, role: StaffRoleKey) =>
      lineButton(only([part(kind, 3, 2)]), reach({ 3: role }));
    expect(word('dispatches_to_send', 'inventory_manager')).toBe('send');
    expect(word('dispatches_to_send', 'store_manager')).toBe('open');
    expect(word('counts_to_check', 'inventory_manager')).toBe('check');
    expect(word('counts_to_check', 'store_manager')).toBe('open');
    expect(word('claims_to_pay', 'accounts')).toBe('pay');
    expect(word('claims_to_pay', 'project_manager')).toBe('open');
  });

  it('lets a purchase order that answers for itself have the last word', () => {
    const exec = reach({ 3: 'executive' });
    const answer = (mayDecide: boolean) =>
      mayAct(only([part('purchase_orders_to_approve', 3, 1, { row: { mayDecide } })]), exec);
    expect(answer(true)).toBe(true);
    expect(answer(false)).toBe(false);
  });
});

describe('the word that some pages open one company at a time', () => {
  it('is said only where viewing several companies takes a page away', () => {
    expect(reach({ 2: 'general_manager', 3: 'tele_caller_cc' }).oneAtATime).toBe(true);
    // Both read reports, but not as widely.
    expect(reach({ 2: 'general_manager', 3: 'sales_team_lead' }).oneAtATime).toBe(true);
    expect(reach({ 2: 'general_manager', 3: 'general_manager' }).oneAtATime).toBe(false);
    expect(reach({ 2: 'general_manager', 3: 'tele_caller_cc' }, [2]).oneAtATime).toBe(false);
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
