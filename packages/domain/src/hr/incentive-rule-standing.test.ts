import { describe, expect, it } from 'vitest';
import {
  incentiveMonthAt,
  incentiveRulesToRead,
  incentiveRuleStandings,
  newVersionEffect,
  rulesBeforeStop,
  type RuleVersion,
} from './incentive-rule-standing';

// Which version of an incentive rule pays a month (docs/03-roadmap-appendix/phase5.md §8.3). The
// months are test values; `tests/queries/hr-settings.test.ts` holds the same function equal to
// what the month's close reads.

/** A version of the tele-callers' rule for orders, named `v<number>`, which pays its number. */
const v = (
  version: number,
  effectiveFrom: string,
  extra: Partial<RuleVersion> = {},
): RuleVersion => ({
  id: `v${String(version)}`,
  roleKey: 'tele_caller_lc',
  metric: 'orders',
  version,
  effectiveFrom,
  archived: false,
  mode: 'flat',
  releaseOn: 'order_paid',
  slabs: [{ fromPct: '80', perUnit: `${String(version)}.00` }],
  ...extra,
});
const stop = (version: number, effectiveFrom: string) =>
  v(version, effectiveFrom, { archived: true, mode: null, releaseOn: null, slabs: [] });
/** What a version pays, for another that pays the same. */
const pays = (version: number) => ({ slabs: v(version, '').slabs });

/** The one standing of a rule's versions in a month, by the names of the versions. */
function standing(rules: readonly RuleVersion[], month: string) {
  const [only, ...others] = incentiveRuleStandings(rules, month);
  expect(others).toEqual([]);
  if (only === undefined) throw new Error('no standing');
  return {
    inForce: only.inForce?.id ?? null,
    coming: only.coming.map((r) => r.id),
    earlier: only.earlier.map((r) => r.id),
    neverBegan: only.neverBegan.map((r) => r.id),
  };
}

const NONE = { inForce: null, coming: [], earlier: [], neverBegan: [] };

describe('incentiveRuleStandings', () => {
  it('no rule: nothing to list', () => {
    expect(incentiveRuleStandings([], '2026-12')).toEqual([]);
  });

  it('a rule from this month is in force', () => {
    expect(standing([v(1, '2026-12')], '2026-12')).toEqual({ ...NONE, inForce: 'v1' });
  });

  it('a rule to come is not in force before its month', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-02')];
    expect(standing(rules, '2026-12')).toEqual({ ...NONE, inForce: 'v1', coming: ['v2'] });
    expect(standing([v(1, '2027-02')], '2026-12')).toEqual({ ...NONE, coming: ['v1'] });
    expect(standing(rules, '2027-02')).toEqual({ ...NONE, inForce: 'v2', earlier: ['v1'] });
  });

  it('of two versions of one month the newer is in force, and the older never began', () => {
    expect(standing([v(1, '2026-12'), v(2, '2026-12')], '2026-12')).toEqual({
      ...NONE,
      inForce: 'v2',
      neverBegan: ['v1'],
    });
  });

  it('a later version that starts earlier takes the place of one still to come', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-03'), v(3, '2027-01')];
    expect(standing(rules, '2026-12')).toEqual({
      ...NONE,
      inForce: 'v1',
      coming: ['v3'],
      neverBegan: ['v2'],
    });
    // In March the higher version number still counts, not the later month.
    expect(standing(rules, '2027-03')).toEqual({
      ...NONE,
      inForce: 'v3',
      earlier: ['v1'],
      neverBegan: ['v2'],
    });
  });

  it('a stop is in force like a rule: now, to come, and until a rule after it', () => {
    expect(standing([v(1, '2026-10'), stop(2, '2026-12')], '2026-12')).toEqual({
      ...NONE,
      inForce: 'v2',
      earlier: ['v1'],
    });
    expect(standing([v(1, '2026-10'), stop(2, '2027-01')], '2026-12')).toEqual({
      ...NONE,
      inForce: 'v1',
      coming: ['v2'],
    });
    const again = [v(1, '2026-10'), stop(2, '2026-11'), v(3, '2027-01')];
    expect(standing(again, '2026-12')).toEqual({
      ...NONE,
      inForce: 'v2',
      coming: ['v3'],
      earlier: ['v1'],
    });
    expect(standing(again, '2027-01')).toEqual({
      ...NONE,
      inForce: 'v3',
      earlier: ['v2', 'v1'],
    });
  });

  it('a stop from before a rule to come leaves that rule without a beginning', () => {
    expect(standing([v(1, '2026-10'), v(2, '2027-03'), stop(3, '2027-01')], '2026-12')).toEqual({
      ...NONE,
      inForce: 'v1',
      coming: ['v3'],
      neverBegan: ['v2'],
    });
  });

  it('goes from one year to the next', () => {
    const rules = [v(1, '2026-12'), v(2, '2027-01')];
    expect(standing(rules, '2026-12')).toEqual({ ...NONE, inForce: 'v1', coming: ['v2'] });
    expect(standing(rules, '2027-01')).toEqual({ ...NONE, inForce: 'v2', earlier: ['v1'] });
  });

  it('keeps each role and metric apart, by name, whatever order the versions come in', () => {
    const rules = [
      v(2, '2027-01', { id: 'orders-2' }),
      v(1, '2026-11', { id: 'kw-1', metric: 'kw' }),
      v(1, '2026-10', { id: 'orders-1' }),
      v(1, '2026-10', { id: 'gm-1', roleKey: 'general_manager' }),
    ];
    const listed = incentiveRuleStandings(rules, '2026-12').map((s) => [
      s.roleKey,
      s.metric,
      s.inForce?.id,
      s.coming.map((r) => r.id),
    ]);
    expect(listed).toEqual([
      ['general_manager', 'orders', 'gm-1', []],
      ['tele_caller_lc', 'kw', 'kw-1', []],
      ['tele_caller_lc', 'orders', 'orders-1', ['orders-2']],
    ]);
  });
});

describe('incentiveMonthAt', () => {
  it('is India’s month, which begins at 18:30 of the day before in UTC', () => {
    expect(incentiveMonthAt(new Date('2026-12-31T18:29:59.999Z'))).toBe('2026-12');
    expect(incentiveMonthAt(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01');
    expect(incentiveMonthAt(new Date('2026-11-30T18:30:00.000Z'))).toBe('2026-12');
  });
});

/** The one standing as people read it, by the names of the versions. */
function read(rules: readonly RuleVersion[], month: string) {
  const [only, ...others] = incentiveRulesToRead(rules, month);
  expect(others).toEqual([]);
  if (only === undefined) throw new Error('nothing to read');
  return {
    inForce: only.inForce?.id ?? null,
    coming: only.coming.map((r) => r.id),
    earlier: only.earlier.map((r) => r.id),
    neverBegan: only.neverBegan.map((r) => r.id),
    newest: only.newest.id,
  };
}

describe('rulesBeforeStop', () => {
  /** What stood before the newest version, a stop, as `<version> <month>`, a stop's in brackets. */
  const before = (rules: readonly RuleVersion[]) => {
    const last = rules.at(-1);
    if (last === undefined) throw new Error('no version');
    return rulesBeforeStop(rules, last).map((r) =>
      r.archived ? `(${r.id} ${r.effectiveFrom})` : `${r.id} ${r.effectiveFrom}`,
    );
  };

  it('the rule in force goes on from the month of the stop', () => {
    expect(before([v(1, '2026-12'), stop(2, '2027-02')])).toEqual(['v1 2027-02']);
  });

  it('the rule that was to begin in the month of the stop comes back, not the one it follows', () => {
    expect(before([v(1, '2026-12'), v(2, '2027-02'), stop(3, '2027-02')])).toEqual(['v2 2027-02']);
  });

  it('with a stop from before a rule to come, both come back, each in its month', () => {
    expect(before([v(1, '2026-12'), v(2, '2027-02'), stop(3, '2027-01')])).toEqual([
      'v1 2027-01',
      'v2 2027-02',
    ]);
  });

  it('a stop that was to come between two rules comes back too', () => {
    const rules = [v(1, '2026-12'), stop(2, '2027-04'), v(3, '2027-06'), stop(4, '2027-02')];
    expect(before(rules)).toEqual(['v1 2027-02', '(v2 2027-04)', 'v3 2027-06']);
  });

  it('where nothing was paid at that month yet, only what was to come is put back', () => {
    expect(before([v(1, '2027-03'), stop(2, '2027-01')])).toEqual(['v1 2027-03']);
    expect(
      before([v(1, '2026-10'), stop(2, '2026-11'), v(3, '2027-03'), stop(4, '2027-01')]),
    ).toEqual(['v3 2027-03']);
  });

  it('leaves out what was replaced before the stop, and what only goes on', () => {
    const rules = [v(1, '2026-12'), v(2, '2027-05'), v(3, '2027-03'), stop(4, '2027-01')];
    expect(before(rules)).toEqual(['v1 2027-01', 'v3 2027-03']);
    const twice = [v(1, '2026-12'), stop(2, '2027-03'), v(3, '2027-03', pays(1))];
    expect(before([...twice, stop(4, '2027-01')])).toEqual(['v1 2027-01']);
  });

  it('put back, every month pays what it paid before the stop, for any history', () => {
    const months = Array.from({ length: 9 }, (_, i) => `2027-0${String(i + 1)}`);
    const pay = (rules: readonly RuleVersion[], month: string) => {
      const [only] = incentiveRuleStandings(rules, month);
      const paying = only?.inForce;
      return paying === null || paying === undefined || paying.archived ? 'nothing' : paying.slabs;
    };
    let state = 7;
    const next = (below: number) => (state = (state * 48_271) % 2_147_483_647) % below;
    const month = () => months[next(months.length)] ?? '';
    for (let round = 0; round < 200; round++) {
      const rules: RuleVersion[] = [];
      for (let n = 1; n <= 5; n++) {
        const stops = rules.at(-1)?.archived === false && next(3) === 0;
        rules.push(stops ? stop(n, month()) : v(n, month()));
      }
      // Only a rule that pays is stopped.
      if (rules.at(-1)?.archived === true) rules.push(v(6, month()));
      const stopped = [...rules, stop(7, month())];
      const last = stopped.at(-1);
      if (last === undefined) throw new Error('no stop');
      const back = rulesBeforeStop(stopped, last);
      expect(back.length).toBeGreaterThan(0);
      const after = [
        ...stopped,
        ...back.map((r, i) => ({ ...r, id: `back ${String(i)}`, version: 8 + i })),
      ];
      for (const of of months) expect(pay(after, of)).toEqual(pay(rules, of));
      // Nothing that is paid again is named as gone.
      const [shown] = incentiveRulesToRead(after, '2027-01');
      for (const gone of shown?.neverBegan ?? []) {
        expect(pay(after, gone.effectiveFrom)).not.toEqual(gone.archived ? 'nothing' : gone.slabs);
      }
    }
  });
});

describe('incentiveRulesToRead', () => {
  it('reads as the standings do where no rule was put back', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-04'), v(3, '2027-01'), stop(4, '2027-03')];
    expect(read(rules, '2026-12')).toEqual({ ...standing(rules, '2026-12'), newest: 'v4' });
    expect(incentiveRulesToRead([], '2026-12')).toEqual([]);
  });

  it('a rule put back after a stop is there once, in force since it first began', () => {
    const rules = [v(1, '2026-10'), stop(2, '2027-02'), v(3, '2027-02', pays(1))];
    const once = { inForce: 'v1', coming: [], earlier: [], neverBegan: ['v2'], newest: 'v3' };
    expect(read(rules, '2026-12')).toEqual(once);
    expect(read(rules, '2027-05')).toEqual(once);
  });

  it('a rule to come that was stopped and put back is coming, and not gone', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-02'), stop(3, '2027-02')];
    expect(read(rules, '2026-12')).toMatchObject({ coming: ['v3'], neverBegan: ['v2'] });
    expect(read([...rules, v(4, '2027-02', pays(2))], '2026-12')).toEqual({
      inForce: 'v1',
      coming: ['v4'],
      earlier: [],
      neverBegan: ['v3'],
      newest: 'v4',
    });
  });

  it('the same amounts count as the same rule however they are written, and only as a whole', () => {
    const one = v(1, '2026-10', {
      slabs: [
        { fromPct: '80', perUnit: '300.00' },
        { fromPct: '100', perUnit: '450.00' },
      ],
    });
    const again = (over: Partial<RuleVersion>) =>
      read([one, { ...one, id: 'v2', version: 2, effectiveFrom: '2027-01', ...over }], '2026-12');
    const same = [
      { fromPct: '100.00', perUnit: '450.00' },
      { fromPct: '80.00', perUnit: '300' },
    ];
    expect(again({ slabs: same }).coming).toEqual([]);
    expect(again({ slabs: same.slice(0, 1) }).coming).toEqual(['v2']);
    expect(again({ mode: 'stepped' }).coming).toEqual(['v2']);
    expect(again({ releaseOn: 'month_confirmed' }).coming).toEqual(['v2']);
  });

  it('a second stop from a later month is said, since it is the one that can be taken back', () => {
    const rules = [v(1, '2026-10'), stop(2, '2026-12'), v(3, '2027-03'), stop(4, '2027-02')];
    expect(read(rules, '2026-12')).toMatchObject({ inForce: 'v2', coming: ['v4'], newest: 'v4' });
  });
});

describe('newVersionEffect', () => {
  const next = (effectiveFrom: string) => ({
    roleKey: 'tele_caller_lc' as const,
    metric: 'orders' as const,
    effectiveFrom,
  });
  const effect = (rules: readonly RuleVersion[], from: string) => {
    const { replaces, neverBegin } = newVersionEffect(rules, next(from));
    return { replaces: replaces?.id ?? null, neverBegin: neverBegin.map((r) => r.id) };
  };

  it('replaces the version in force from its month', () => {
    expect(effect([], '2026-12')).toEqual({ replaces: null, neverBegin: [] });
    expect(effect([v(1, '2026-10')], '2026-12')).toEqual({ replaces: 'v1', neverBegin: [] });
    expect(effect([v(1, '2026-10'), stop(2, '2026-11')], '2026-12')).toEqual({
      replaces: 'v2',
      neverBegin: [],
    });
  });

  it('names what would have begun in its month or later, and not what was replaced already', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-04'), v(3, '2027-01'), v(4, '2027-03')];
    expect(effect(rules, '2026-12')).toEqual({ replaces: 'v1', neverBegin: ['v3', 'v4'] });
    expect(effect(rules, '2027-02')).toEqual({ replaces: 'v3', neverBegin: ['v4'] });
    expect(effect(rules, '2027-03')).toEqual({ replaces: 'v3', neverBegin: ['v4'] });
    expect(effect(rules, '2027-05')).toEqual({ replaces: 'v4', neverBegin: [] });
  });

  it('a rule that starts in the same month never pays it', () => {
    expect(effect([v(1, '2026-10'), v(2, '2026-12')], '2026-12')).toEqual({
      replaces: 'v1',
      neverBegin: ['v2'],
    });
  });

  it('names a rule put back once, from its first month', () => {
    const rules = [v(1, '2026-10'), stop(2, '2027-02'), v(3, '2027-02', pays(1)), v(4, '2027-05')];
    expect(effect(rules, '2027-01')).toEqual({ replaces: 'v1', neverBegin: ['v4'] });
    expect(effect(rules, '2027-03')).toEqual({ replaces: 'v1', neverBegin: ['v4'] });
  });

  it('leaves the other roles and metrics alone', () => {
    const others = [v(1, '2026-10', { metric: 'kw' }), v(1, '2027-01', { roleKey: 'accounts' })];
    expect(effect(others, '2026-12')).toEqual({ replaces: null, neverBegin: [] });
  });

  it('says what the standings show once the version is published', () => {
    const rules = [v(1, '2026-10'), v(2, '2027-04'), v(3, '2027-01'), v(4, '2027-03')];
    for (const from of ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05']) {
      const said = effect(rules, from);
      const before = standing(rules, from);
      const after = standing([...rules, v(5, from)], from);
      expect(after.inForce).toBe('v5');
      expect(new Set(after.neverBegan)).toEqual(
        new Set([...before.neverBegan, ...said.neverBegin]),
      );
      expect(after.earlier[0] ?? null).toBe(said.replaces);
    }
  });
});
