import type { IncentiveRuleDto } from '@shakti/contracts';
import { istCalendarDate } from '../numbering/financial-year';

// Which version of a company's incentive rule pays a month, as the month's close decides it
// (`app.incentive_close_facts()`): of the versions of a role and metric that start in or before
// the month, the one with the highest version number, whatever month it starts from. A version
// that stops the rule is a version like any other: while it is in force, nothing is paid. Pure;
// `tests/queries/hr-settings.test.ts` holds it equal to the close, month by month.
//
// A version is never changed, so a rule put back after a stop is there twice, once from before it
// and once from after. People read rules and not versions: `incentiveRulesToRead()` shows it once.

/** What the standing of a version is worked out from. */
export type RuleVersion = Pick<
  IncentiveRuleDto,
  | 'id'
  | 'roleKey'
  | 'metric'
  | 'version'
  | 'effectiveFrom'
  | 'archived'
  | 'mode'
  | 'releaseOn'
  | 'slabs'
>;

/** The versions of one role and metric, each in the one place it has in the month asked about. */
export interface RuleStanding<T extends RuleVersion> {
  roleKey: T['roleKey'];
  metric: T['metric'];
  /** The version the month goes by; one that stops the rule (`archived`) pays nothing. */
  inForce: T | null;
  /** Those that begin in a later month, the first to begin first. */
  coming: T[];
  /** Those that were in force before and are no longer, the newest first. */
  earlier: T[];
  /** Those a newer version replaced before their first month was over, the newest first. */
  neverBegan: T[];
}

/** The month in India a moment falls in, as a rule names it: `2026-12`. */
export function incentiveMonthAt(at: Date): string {
  return istCalendarDate(at).slice(0, 7);
}

const newestFirst = (a: RuleVersion, b: RuleVersion) => b.version - a.version;

/** The version of one role and metric that is in force in a month, whether it pays or stops. */
function inForceIn<T extends RuleVersion>(versions: readonly T[], month: string): T | null {
  return versions.filter((v) => v.effectiveFrom <= month).sort(newestFirst)[0] ?? null;
}

/** Whether a version is in force in its own first month; if not then, it never is. */
const begins = <T extends RuleVersion>(versions: readonly T[], v: T): boolean =>
  inForceIn(versions, v.effectiveFrom)?.id === v.id;

/** Every role and metric with a version, by their names, and where each version stands in `month`. */
export function incentiveRuleStandings<T extends RuleVersion>(
  rules: readonly T[],
  month: string,
): RuleStanding<T>[] {
  const groups = new Map<string, T[]>();
  for (const rule of rules) {
    const key = `${rule.roleKey} ${rule.metric}`;
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([, versions]) => {
      const [first] = versions;
      if (first === undefined) return [];
      const inForce = inForceIn(versions, month);
      const began = versions.filter((v) => begins(versions, v));
      return [
        {
          roleKey: first.roleKey,
          metric: first.metric,
          inForce,
          coming: began
            .filter((v) => v.effectiveFrom > month)
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1)),
          earlier: began
            .filter((v) => v.effectiveFrom <= month && v.id !== inForce?.id)
            .sort(newestFirst),
          neverBegan: versions.filter((v) => !begins(versions, v)).sort(newestFirst),
        },
      ];
    });
}

const levelsOf = (v: RuleVersion): string =>
  v.slabs
    .map((s) => [Number(s.fromPct), Number(s.perUnit)] as const)
    .sort(([a], [b]) => a - b)
    .join(';');

/** Whether two versions pay the same for the same: the one rule, whatever month each is from. */
const sameRule = (a: RuleVersion, b: RuleVersion): boolean =>
  a.archived === b.archived &&
  a.mode === b.mode &&
  a.releaseOn === b.releaseOn &&
  levelsOf(a) === levelsOf(b);

/** Without the versions that only go on with the rule before them, the first to begin first. */
function withoutRepeats<T extends RuleVersion>(inOrder: readonly T[]): T[] {
  return inOrder.filter((v, i) => {
    const before = inOrder[i - 1];
    return before === undefined || v.archived || !sameRule(before, v);
  });
}

/** The rules of one role and metric that begin, the first to begin first, each of them once. */
const rulesInOrder = <T extends RuleVersion>(versions: readonly T[]): T[] =>
  withoutRepeats(
    versions
      .filter((v) => begins(versions, v))
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1)),
  );

/** The standing of a role and metric as people read it, and the version a change is made over. */
export interface RuleToRead<T extends RuleVersion> extends RuleStanding<T> {
  newest: T;
}

/**
 * The standings as people read them, rule by rule: one that a later version only goes on with is
 * in force from its first month, and one replaced before it began is not named as gone when what
 * is paid from its month is that very rule, put back.
 */
export function incentiveRulesToRead<T extends RuleVersion>(
  rules: readonly T[],
  month: string,
): RuleToRead<T>[] {
  return incentiveRuleStandings(rules, month).flatMap((standing) => {
    const versions = rules.filter(
      (r) => r.roleKey === standing.roleKey && r.metric === standing.metric,
    );
    const [newest] = [...versions].sort(newestFirst);
    if (newest === undefined) return [];
    const inOrder = rulesInOrder(versions);
    const begun = inOrder.filter((v) => v.effectiveFrom <= month).reverse();
    return [
      {
        ...standing,
        inForce: begun[0] ?? null,
        coming: inOrder.filter((v) => v.effectiveFrom > month),
        earlier: begun.slice(1),
        neverBegan: standing.neverBegan.filter((v) => {
          const instead = inForceIn(versions, v.effectiveFrom);
          return instead === null || !sameRule(instead, v);
        }),
        newest,
      },
    ];
  });
}

/**
 * What to publish to put back what stood before a stop: the rule its month went by, from that month
 * on, and each that was to begin later, a stop among them, from its own. Never nothing, since only
 * a rule that pays is stopped.
 */
export function rulesBeforeStop<T extends RuleVersion>(versions: readonly T[], stop: T): T[] {
  const before = versions.filter((v) => v.version < stop.version);
  const then = inForceIn(before, stop.effectiveFrom);
  const later = before
    .filter((v) => v.effectiveFrom > stop.effectiveFrom && begins(before, v))
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  return withoutRepeats([
    // Nothing was paid then either: the stop itself goes on saying so.
    ...(then === null || then.archived ? [] : [{ ...then, effectiveFrom: stop.effectiveFrom }]),
    ...later,
  ]);
}

/** What a new version would do to the versions of its role and metric there are. */
export interface NewVersionEffect<T extends RuleVersion> {
  /** The version in force until the new one's month, which it then replaces; null when none is. */
  replaces: T | null;
  /** Those that would have begun in its month or later, and now never do, the first to begin first. */
  neverBegin: T[];
}

/**
 * What publishing or stopping a rule from a month does to the others, for the question asked
 * before it: the new version has the highest number, so from its month on it is the one in force.
 * The others are named as `incentiveRulesToRead()` shows them.
 */
export function newVersionEffect<T extends RuleVersion>(
  rules: readonly T[],
  next: Pick<RuleVersion, 'roleKey' | 'metric' | 'effectiveFrom'>,
): NewVersionEffect<T> {
  const versions = rules.filter((r) => r.roleKey === next.roleKey && r.metric === next.metric);
  const inOrder = rulesInOrder(versions);
  return {
    replaces: inOrder.findLast((v) => v.effectiveFrom < next.effectiveFrom) ?? null,
    neverBegin: inOrder.filter((v) => v.effectiveFrom >= next.effectiveFrom),
  };
}
