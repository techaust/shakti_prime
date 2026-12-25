import type { TargetMetric } from '@shakti/contracts';
import { withoutCommas } from '@shakti/ui/commas';
import type { Route } from 'next';
import { INCENTIVE_ORDER_METRICS, INCENTIVE_SLAB_PCT_MAX } from './contract-values';
import { moneyFromTyped } from './typed-money';
import { monthOf, monthParts } from './stock-valuation';

// HR › Incentive rules (HR3, docs/03-roadmap-appendix/phase5.md §8.3): what the list and the form
// share. Pure, and safe in the browser: what a new rule does to the others is worked out on the
// server (`rule-effects.ts`) and only looked up here.

/** A company's rules. */
export const rulesHref = (company: number): Route =>
  `/hr/incentive-rules?company=${String(company)}` as Route;

/** A new rule of a company; with `from`, one that starts with the values of that version. */
export const newRuleHref = (company: number, from?: string): Route =>
  `/hr/incentive-rules/new?company=${String(company)}${from === undefined ? '' : `&from=${from}`}` as Route;

/** How many years a rule's month may be chosen in, this year included. */
const YEARS = 3;

/** The months a rule can start or stop from: this one and those after it. */
export function monthsToChoose(current: string): string[] {
  const { year, month } = monthParts(current);
  return Array.from({ length: YEARS * 12 - (month - 1) }, (_, i) =>
    monthOf(year + Math.floor((month - 1 + i) / 12), ((month - 1 + i) % 12) + 1),
  );
}

/** A percentage as typed: up to four digits and two decimals, at most the contract's limit. */
export function percentFromTyped(typed: string): string | undefined {
  const value = typed.replace(/%\s*$/, '').trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(value)) return undefined;
  return Number(value) <= INCENTIVE_SLAB_PCT_MAX ? value : undefined;
}

/** A number with no trailing zeros, as people write it: `80`, `112.5`. */
export const plainNumber = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/, '') : value;

/** Whether a payment by the customer can release what a rule for this pays. */
export const paidWithOrder = (metric: TargetMetric): boolean =>
  (INCENTIVE_ORDER_METRICS as readonly string[]).includes(metric);

/** A level as the form holds it, typed. */
export interface TypedLevel {
  id: number;
  fromPct: string;
  perUnit: string;
}

/** What is wrong with a level's two boxes, by the sentence's key. */
export interface LevelProblems {
  fromPct?: 'percentMissing' | 'percentDecimals' | 'percentTwice';
  perUnit?: 'amountMissing' | 'amountDecimals';
}

/** A number that is wrong only for having more than two decimals, which is then what is said. */
const tooFine = (typed: string): boolean =>
  /^\d+\.\d{3,}%?$/.test(withoutCommas(typed.replaceAll(/[\s₹]/g, '')) ?? '');

/** The levels as typed: each one's problems, and the whole list once none has any. */
export function readLevels(levels: readonly TypedLevel[]): {
  problems: Readonly<Record<number, LevelProblems>>;
  slabs: { fromPct: string; perUnit: string }[] | undefined;
} {
  const problems: Record<number, LevelProblems> = {};
  const slabs: { fromPct: string; perUnit: string }[] = [];
  const seen = new Set<number>();
  for (const { id, fromPct: typedPct, perUnit: typedAmount } of levels) {
    const fromPct = percentFromTyped(typedPct);
    const perUnit = moneyFromTyped(typedAmount);
    const twice = fromPct !== undefined && seen.has(Number(fromPct));
    if (fromPct !== undefined) seen.add(Number(fromPct));
    if (fromPct !== undefined && perUnit !== undefined && !twice) slabs.push({ fromPct, perUnit });
    else {
      problems[id] = {
        ...(fromPct === undefined
          ? { fromPct: tooFine(typedPct) ? 'percentDecimals' : 'percentMissing' }
          : twice
            ? { fromPct: 'percentTwice' }
            : {}),
        ...(perUnit === undefined
          ? { perUnit: tooFine(typedAmount) ? 'amountDecimals' : 'amountMissing' }
          : {}),
      };
    }
  }
  return { problems, slabs: slabs.length === levels.length ? slabs : undefined };
}

/** The lowest level first, as a rule is read. */
export const inOrder = <T extends { fromPct: string }>(slabs: readonly T[]): T[] =>
  [...slabs].sort((a, b) => Number(a.fromPct) - Number(b.fromPct));

/** The least and the most a rule pays for one, over its levels. */
export function amountsOf(slabs: readonly { perUnit: string }[]): { least: string; most: string } {
  const amounts = slabs.map((s) => s.perUnit).sort((a, b) => Number(a) - Number(b));
  return { least: amounts[0] ?? '0', most: amounts.at(-1) ?? '0' };
}

/** Another version a new one touches: when it begins or began, and whether it stops the rule. */
export interface TouchedRule {
  month: string;
  stops: boolean;
}

/** What a version from some month does to the others. */
export interface RuleEffect {
  /** The version in force until then. */
  replaces: TouchedRule | null;
  /** Those that would have begun then or later, and now never do. */
  neverBegin: TouchedRule[];
}

/**
 * The effects for a company, by role and measure: each stands from its month until the next one's.
 * A role and measure with no version has none.
 */
export type RuleEffects = Readonly<Record<string, readonly (RuleEffect & { from: string })[]>>;

export const effectKey = (roleKey: string, metric: string): string => `${roleKey} ${metric}`;

/** The newest version of each role and measure there is a rule for (`effectKey()`). */
export type NewestVersions = Readonly<Record<string, number>>;

/** What a version of this role and measure from this month does; undefined where it is the first. */
export function effectFrom(
  effects: RuleEffects,
  roleKey: string,
  metric: string,
  month: string,
): RuleEffect | undefined {
  return effects[effectKey(roleKey, metric)]?.findLast((step) => step.from <= month);
}
