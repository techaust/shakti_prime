import type { IncentiveRuleDto } from '@shakti/contracts';
import { istCalendarDate } from '../numbering/financial-year';

// Which version of a company's incentive rule pays a month, as the month's close decides it
// (`app.incentive_close_facts()`): of the versions of a role and metric that start in or before
// the month, the one with the highest version number, whatever month it starts from. A version
// that stops the rule is a version like any other: while it is in force, nothing is paid. Pure;
// `tests/queries/hr-settings.test.ts` holds it equal to the close, month by month.

/** What the standing of a version is worked out from. */
export type RuleVersion = Pick<
  IncentiveRuleDto,
  'id' | 'roleKey' | 'metric' | 'version' | 'effectiveFrom' | 'archived'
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
 */
export function newVersionEffect<T extends RuleVersion>(
  rules: readonly T[],
  next: Pick<RuleVersion, 'roleKey' | 'metric' | 'effectiveFrom'>,
): NewVersionEffect<T> {
  const versions = rules.filter((r) => r.roleKey === next.roleKey && r.metric === next.metric);
  const before = versions.filter((v) => v.effectiveFrom < next.effectiveFrom);
  return {
    replaces: inForceIn(before, next.effectiveFrom),
    neverBegin: versions
      .filter((v) => v.effectiveFrom >= next.effectiveFrom && begins(versions, v))
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1)),
  };
}

/** A version to publish again, and the month it then pays from. */
export interface PutBack<T extends RuleVersion> {
  rule: T;
  from: string;
}

/**
 * What to publish again, in this order, so that every month from the stop's on goes by the rule it
 * went by before the newest version of a role and metric stopped it: the rule of the stop's month,
 * and each version that was to begin after it, another stop among them. Empty when the newest
 * version is no stop. `versions` are those of one role and metric.
 */
export function beforeTheStop<T extends RuleVersion>(versions: readonly T[]): PutBack<T>[] {
  const [stop, ...before] = [...versions].sort(newestFirst);
  if (stop?.archived !== true) return [];
  const then = inForceIn(before, stop.effectiveFrom);
  const later = before
    .filter((v) => v.effectiveFrom > stop.effectiveFrom && begins(before, v))
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  const all = [
    ...(then === null ? [] : [{ rule: then, from: stop.effectiveFrom }]),
    ...later.map((rule) => ({ rule, from: rule.effectiveFrom })),
  ];
  // Until the first that pays, the stop itself says what stood there: nothing.
  const pays = all.findIndex(({ rule }) => !rule.archived);
  return pays === -1 ? [] : all.slice(pays);
}
