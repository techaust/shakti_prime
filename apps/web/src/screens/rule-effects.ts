import type { IncentiveRuleDto } from '@shakti/contracts';
import { newVersionEffect } from '@shakti/domain';
import {
  effectKey,
  type NewestVersions,
  type RuleEffect,
  type RuleEffects,
  type TouchedRule,
} from './incentive-rules';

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
        replaces: replaces === null ? null : touched(replaces),
        neverBegin: neverBegin.map(touched),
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
