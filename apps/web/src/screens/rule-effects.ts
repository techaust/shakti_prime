import type { IncentiveRuleDto } from '@shakti/contracts';
import {
  beforeTheStop,
  incentiveRuleStandings,
  newVersionEffect,
  type PutBack,
} from '@shakti/domain';
import {
  effectKey,
  inOrder,
  type NewestVersions,
  type RuleEffect,
  type RuleEffects,
  type TouchedRule,
} from './incentive-rules';

/** Whether two versions pay the same for the same: a stop pays nothing, as any other stop does. */
function paysTheSame(a: IncentiveRuleDto, b: IncentiveRuleDto): boolean {
  const said = ({ archived, mode, releaseOn, slabs }: IncentiveRuleDto) =>
    archived
      ? 'nothing'
      : JSON.stringify([
          mode,
          releaseOn,
          inOrder(slabs).map((slab) => [Number(slab.fromPct), Number(slab.perUnit)]),
        ]);
  return said(a) === said(b);
}

/**
 * The version a rule has paid as since, when one that only goes on with it took its place: a stop
 * taken back publishes the rule again from the stop's month, and nothing changes for anybody then.
 */
function firstOfTheSame(rules: readonly IncentiveRuleDto[]) {
  const first = new Map<string, IncentiveRuleDto>();
  // Every version that begins, in the order they do.
  for (const { coming } of incentiveRuleStandings(rules, '0000-00')) {
    coming.forEach((rule, i) => {
      const before = coming[i - 1];
      const goesOn = before !== undefined && paysTheSame(before, rule);
      first.set(rule.id, (goesOn ? first.get(before.id) : undefined) ?? rule);
    });
  }
  return (rule: IncentiveRuleDto): IncentiveRuleDto => first.get(rule.id) ?? rule;
}

/** One measure of a role as HR reads it: what pays now, what comes, and what was before. */
export interface RuleOfMeasure {
  metric: IncentiveRuleDto['metric'];
  /** The version the month goes by, which may stop the rule. */
  inForce: IncentiveRuleDto | null;
  coming: readonly IncentiveRuleDto[];
  earlier: readonly IncentiveRuleDto[];
  /** Those replaced before they began; `cameBack`: the same rule begins in its month after all. */
  neverBegan: readonly { rule: IncentiveRuleDto; cameBack: boolean }[];
  /** The newest version, which the next one is published after. */
  newest: number;
  /** The newest version pays, so it can be stopped. */
  mayStop: boolean;
  /** What a stop still to come took, each from the month it would pay from; empty without one. */
  back: readonly PutBack<IncentiveRuleDto>[];
}

/** A company's rules in a month, by role and measure. A version that only goes on is not told. */
export function rulesAsRead(
  rules: readonly IncentiveRuleDto[],
  month: string,
): (RuleOfMeasure & { roleKey: IncentiveRuleDto['roleKey'] })[] {
  const firstOf = firstOfTheSame(rules);
  return incentiveRuleStandings(rules, month).map((s) => {
    const began = [...s.earlier, ...(s.inForce === null ? [] : [s.inForce]), ...s.coming];
    const newest = [...began, ...s.neverBegan].reduce((a, b) => (a.version > b.version ? a : b));
    const inForce = s.inForce === null ? null : firstOf(s.inForce);
    return {
      roleKey: s.roleKey,
      metric: s.metric,
      inForce,
      coming: s.coming.filter((rule) => firstOf(rule) === rule),
      earlier: s.earlier.filter((rule) => firstOf(rule) === rule && rule !== inForce),
      neverBegan: s.neverBegan.map((rule) => ({
        rule,
        cameBack: began.some(
          (b) =>
            b.version > rule.version &&
            b.effectiveFrom === rule.effectiveFrom &&
            paysTheSame(b, rule),
        ),
      })),
      newest: newest.version,
      mayStop: !newest.archived,
      back: newest.effectiveFrom > month ? beforeTheStop([...began, ...s.neverBegan]) : [],
    };
  });
}

const touched = (rule: IncentiveRuleDto): TouchedRule => ({
  month: rule.effectiveFrom,
  stops: rule.archived,
});

/**
 * What a new version does to the others, for each month a person may choose, worked out on the
 * server by the rule the month's close goes by (`newVersionEffect()`). Handed to the form and to
 * the question before a stop, which only look it up.
 */
export function ruleEffects(
  rules: readonly IncentiveRuleDto[],
  months: readonly string[],
): RuleEffects {
  const firstOf = firstOfTheSame(rules);
  const effects: Record<string, (RuleEffect & { from: string })[]> = {};
  for (const { roleKey, metric } of rules) {
    const key = effectKey(roleKey, metric);
    if (effects[key] !== undefined) continue;
    const steps: (RuleEffect & { from: string })[] = [];
    let last = '';
    for (const month of months) {
      const { replaces, neverBegin } = newVersionEffect(rules, {
        roleKey,
        metric,
        effectiveFrom: month,
      });
      const effect: RuleEffect = {
        replaces: replaces === null ? null : touched(firstOf(replaces)),
        neverBegin: neverBegin.filter((rule) => firstOf(rule) === rule).map(touched),
      };
      const said = JSON.stringify(effect);
      if (said === last) continue;
      last = said;
      steps.push({ from: month, ...effect });
    }
    effects[key] = steps;
  }
  return effects;
}

/**
 * The newest version of each role and measure, which a new one is published after: the form sends
 * back the one it read, and a rule published over another's since is refused.
 */
export function newestVersions(rules: readonly IncentiveRuleDto[]): NewestVersions {
  const newest: Record<string, number> = {};
  for (const { roleKey, metric, version } of rules) {
    const key = effectKey(roleKey, metric);
    newest[key] = Math.max(newest[key] ?? 0, version);
  }
  return newest;
}
