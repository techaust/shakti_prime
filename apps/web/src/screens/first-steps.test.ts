import {
  hasGrant,
  HOME_FIRST_STEPS,
  type HomeFirstStepDto,
  type HomeFirstStepsDto,
  type PermissionGrant,
  type PermissionKey,
  type Scope,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../nav';
import {
  FIRST_STEP_RULES,
  firstStepLines,
  namedFew,
  onNoStaffList,
  ownLeadsLine,
  sameIn,
} from './first-steps';

const PUMP = '01990000-0000-7000-8000-000000000001';
const of = (
  entityId: number,
  steps: HomeFirstStepDto[],
  over: Partial<HomeFirstStepsDto> = {},
): HomeFirstStepsDto => ({ entityId, steps, ownLeads: null, onStaffList: null, ...over });
const reach = (
  grants: (entityId: number) => readonly PermissionGrant[],
  answers: (screen: string) => boolean = () => true,
) => ({
  may: (entityId: number, [key, scope]: readonly [PermissionKey, Scope]) =>
    hasGrant(grants(entityId), key, scope),
  answers,
});
const EXEC = reach(() => grantsForRole('executive'));
const ALL = { coversGroup: true, mayWiden: false };

const DETAILS: HomeFirstStepDto = { step: 'company_details', missing: ['address'] };
const HUB: HomeFirstStepDto = { step: 'hub' };
const ITEMS: HomeFirstStepDto = { step: 'items' };
const RATES: HomeFirstStepDto = {
  step: 'gst_rates',
  items: 0,
  withoutRate: 0,
  anyRate: false,
  noSplit: [],
};

describe('firstStepLines', () => {
  it('knows every step, in the contract’s order', () => {
    expect(Object.keys(FIRST_STEP_RULES)).toEqual([...HOME_FIRST_STEPS]);
  });

  it('puts the companies of a step on one line, in the steps’ order', () => {
    const lines = firstStepLines([of(1, [HUB, DETAILS]), of(3, [DETAILS, HUB])], EXEC, ALL);
    expect(lines.map((l) => [l.step, l.entityIds])).toEqual([
      ['company_details', [1, 3]],
      ['hub', [1, 3]],
    ]);
    expect(firstStepLines([of(1, []), of(2, [])], EXEC, ALL)).toEqual([]);
  });

  it('leads to the page the step is taken on, which the person’s menu opens', () => {
    const href = (step: HomeFirstStepDto, ...companies: number[]) => {
      const [line] = firstStepLines(
        (companies.length === 0 ? [1] : companies).map((id) => of(id, [step])),
        EXEC,
        ALL,
      );
      return line?.way.kind === 'do' ? line.way.href : undefined;
    };
    const every: [HomeFirstStepDto, string][] = [
      [DETAILS, '/settings/companies/1'],
      [RATES, '/settings/tax'],
      [{ step: 'people', active: 0, invited: 0, withoutTeam: 0 }, '/admin/users'],
      [{ step: 'people', active: 0, invited: 2, withoutTeam: 1 }, '/admin/users?view=invited'],
      [{ step: 'people', active: 2, invited: 0, withoutTeam: 1 }, '/admin/teams'],
      [ITEMS, '/price-master/items/new'],
      [{ step: 'price_list', inUse: false, drafts: 0, tiersWithout: [] }, '/price-master/lists'],
      [{ step: 'pump_curve', pumps: 1, itemId: PUMP }, `/price-master/items/${PUMP}`],
      [{ step: 'pump_curve', pumps: 2, itemId: null }, '/price-master?category=pump'],
      [HUB, '/inventory/hubs'],
      [{ step: 'vendor' }, '/procurement/vendors'],
      [{ step: 'staff_list', missing: ['shift', 'leave_type', 'person'] }, '/hr/shifts'],
      [{ step: 'staff_list', missing: ['leave_type', 'person'] }, '/hr/leave-types'],
      [{ step: 'staff_list', missing: ['person'] }, '/hr/people'],
      [{ step: 'converter', off: [] }, '/converters?company=1'],
      [{ step: 'lead_sources' }, '/settings/lead-sources'],
    ];
    const pages = NAV_ITEMS.map((item) => item.href as string);
    for (const [step, to] of every) {
      expect(href(step)).toBe(to);
      const path = to.replace(/\?.*/, '');
      expect(pages.some((page) => path === page || path.startsWith(`${page}/`))).toBe(true);
    }
    expect(new Set(every.map(([step]) => step.step)).size).toBe(HOME_FIRST_STEPS.length);
    expect(href({ step: 'converter', off: [] }, 1, 2)).toBe('/converters');
  });

  it('leads whoever reads no price to the items on their own pages', () => {
    const stores = reach(
      () => grantsForRole('inventory_manager'),
      (screen) => screen !== 'price-master',
    );
    const steps: HomeFirstStepDto[] = [ITEMS, { step: 'pump_curve', pumps: 2, itemId: null }];
    expect(firstStepLines([of(1, steps)], stores, ALL).map((line) => line.way)).toEqual([
      { kind: 'do', href: '/catalogue/items/new' },
      { kind: 'do', href: '/catalogue?category=pump' },
    ]);
  });

  it('asks somebody else where the step is not theirs', () => {
    const converter = reach(() => grantsForRole('tele_caller_lc'));
    const [line] = firstStepLines([of(1, [RATES])], converter, ALL);
    expect(line?.way).toEqual({ kind: 'ask' });
    // Accounts of one company, without the others: the rates belong to them all.
    const accounts = reach(() => grantsForRole('accounts'));
    const alone = { coversGroup: false, mayWiden: false };
    expect(firstStepLines([of(1, [RATES])], accounts, alone)[0]?.way).toEqual({ kind: 'askGroup' });
    expect(firstStepLines([of(1, [RATES])], accounts, ALL)[0]?.way.kind).toBe('do');
  });

  it('says to look at every company first for what they share', () => {
    const one = { coversGroup: false, mayWiden: true };
    const ways = firstStepLines([of(1, [HUB, DETAILS])], EXEC, one).map((l) => l.way.kind);
    expect(ways).toEqual(['do', 'widen']);
  });

  it('gives no button to a page that does not open for all the companies in view', () => {
    const hr = reach(
      () => grantsForRole('hr_admin'),
      (screen) => screen !== 'hr-shifts',
    );
    const missing = (gap: 'shift' | 'person'): HomeFirstStepDto => ({
      step: 'staff_list',
      missing: [gap],
    });
    expect(firstStepLines([of(1, [missing('shift')])], hr, ALL)[0]?.way).toEqual({
      kind: 'narrow',
    });
    expect(firstStepLines([of(1, [missing('person')])], hr, ALL)[0]?.way.kind).toBe('do');
  });

  it('leads to the company where the step is theirs to take', () => {
    const mixed = reach((id) => grantsForRole(id === 2 ? 'hr_admin' : 'tele_caller_lc'));
    const step: HomeFirstStepDto = { step: 'staff_list', missing: ['person'] };
    const [line] = firstStepLines([of(1, [step]), of(2, [step])], mixed, ALL);
    expect(line).toMatchObject({ entityIds: [2], way: { kind: 'do' } });
  });
});

describe('a person’s own lines', () => {
  it('names the companies where each switch is off', () => {
    const own = (off: boolean, notSet: boolean) => ({ ownLeads: { off, notSet } });
    expect(
      ownLeadsLine([of(1, [], own(true, true)), of(2, [], own(false, true)), of(3, [])]),
    ).toEqual({ off: [1], notSet: [1, 2] });
    expect(ownLeadsLine([of(1, []), of(2, [])])).toBeUndefined();
  });

  it('speaks of the staff list only to whom no company in view has on it', () => {
    const on = (onStaffList: boolean | null) => ({ onStaffList });
    expect(onNoStaffList([of(1, [], on(false)), of(2, [], on(false))])).toBe(true);
    expect(onNoStaffList([of(1, [], on(false)), of(2, [], on(true))])).toBe(false);
    expect(onNoStaffList([of(1, [], on(null)), of(2, [], on(false))])).toBe(false);
    expect(onNoStaffList([])).toBe(false);
  });
});

describe('the words of a line', () => {
  it('names three and counts the rest', () => {
    expect(namedFew(['A', 'B', 'C'])).toEqual({ names: ['A', 'B', 'C'], more: 0 });
    expect(namedFew(['A', 'B', 'C', 'D'])).toEqual({ names: ['A', 'B', 'C'], more: 1 });
  });

  it('says what is missing only where every company lacks the same', () => {
    expect(
      sameIn([
        ['a', 'b'],
        ['b', 'a'],
      ]),
    ).toEqual(['a', 'b']);
    expect(sameIn([['a', 'b'], ['a']])).toBeUndefined();
    expect(sameIn([])).toBeUndefined();
  });
});
