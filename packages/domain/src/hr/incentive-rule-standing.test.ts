import { describe, expect, it } from 'vitest';
import {
  beforeTheStop,
  incentiveMonthAt,
  incentiveRuleStandings,
  newVersionEffect,
  type RuleVersion,
} from './incentive-rule-standing';

// Which version of an incentive rule pays a month (docs/03-roadmap-appendix/phase5.md §8.3). The
// months are test values; `tests/queries/hr-settings.test.ts` holds the same function equal to
// what the month's close reads.

/** A version of the tele-callers' rule for orders, named `v<number>`. */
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
  ...extra,
});
const stop = (version: number, effectiveFrom: string) =>
  v(version, effectiveFrom, { archived: true });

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

describe('beforeTheStop', () => {
  const back = (rules: readonly RuleVersion[]) =>
    beforeTheStop(rules).map(({ rule, from }) => `${rule.id} from ${from}`);

  it('is the rule that goes on, when no other was to come', () => {
    expect(back([v(1, '2026-06'), stop(2, '2027-02')])).toEqual(['v1 from 2027-02']);
  });

  it('is the rule that was to begin in the stop’s month', () => {
    expect(back([v(1, '2026-06'), v(2, '2027-02'), stop(3, '2027-02')])).toEqual([
      'v2 from 2027-02',
    ]);
  });

  it('is the rule that goes on and the one that was to begin later', () => {
    expect(back([v(1, '2026-06'), v(2, '2027-02'), stop(3, '2027-01')])).toEqual([
      'v1 from 2027-01',
      'v2 from 2027-02',
    ]);
  });

  it('is only what pays after a stop that stood there before', () => {
    const rules = [v(1, '2026-06'), stop(2, '2026-12'), v(3, '2027-05'), stop(4, '2027-02')];
    expect(back(rules)).toEqual(['v3 from 2027-05']);
  });

  it('is nothing without a stop as the newest', () => {
    expect(back([])).toEqual([]);
    expect(back([v(1, '2026-06'), stop(2, '2027-02'), v(3, '2027-01')])).toEqual([]);
  });

  it('puts every month back, whatever stood there', () => {
    const months = Array.from({ length: 24 }, (_, i) =>
      new Date(Date.UTC(2027, i, 1)).toISOString().slice(0, 7),
    );
    /** The version a month goes by, by what it says: a stop, or the first of its line of copies. */
    const timeline = (rules: readonly (RuleVersion & { says: string })[]) =>
      months.map((month) => {
        const found = incentiveRuleStandings(rules, month)[0]?.inForce;
        return found === null || found === undefined || found.archived ? 'nothing' : found.says;
      });
    let state = 7;
    const next = (below: number) => (state = (state * 48_271) % 2_147_483_647) % below;
    for (let history = 0; history < 400; history++) {
      const rules: (RuleVersion & { says: string })[] = [];
      for (let i = 1; i <= 2 + next(6); i++) {
        const live = rules.at(-1)?.archived === false;
        const month = months[next(18)] ?? '';
        rules.push({
          ...v(i, month, { archived: live && next(3) === 0 }),
          says: `rule ${String(i)}`,
        });
      }
      if (rules.at(-1)?.archived === true) rules.pop();
      const before = timeline(rules);
      rules.push({ ...stop(rules.length + 1, months[next(18)] ?? ''), says: 'nothing' });
      for (const { rule, from } of beforeTheStop(rules)) {
        const version = rules.length + 1;
        rules.push({ ...rule, id: `v${String(version)}`, version, effectiveFrom: from });
      }
      expect(timeline(rules)).toEqual(before);
    }
  });
});
