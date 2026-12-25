'use client';

import type {
  IncentiveMode,
  IncentiveRelease,
  IncentiveSlab,
  TargetMetric,
} from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { monthName } from '../../screens/calendar-days';
import { formatRupees } from '../../screens/format';
import { inOrder, plainNumber, type RuleEffect } from '../../screens/incentive-rules';

/** A rule in words: what each level pays, how the levels pay, and when it is paid out. */
export function RuleInWords({
  metric,
  mode,
  releaseOn,
  slabs,
}: {
  metric: TargetMetric;
  mode: IncentiveMode;
  releaseOn: IncentiveRelease;
  slabs: readonly IncentiveSlab[];
}) {
  const t = useTranslations('incentives.rules');
  const one = t(`one.${metric}`);
  const levels = inOrder(slabs);
  const fromStart = Number(levels[0]?.fromPct ?? 0) === 0;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <ul className="flex flex-col gap-0.5 font-medium">
        {levels.map((level) => (
          <li key={level.fromPct}>
            {t('level', {
              pct: plainNumber(level.fromPct),
              amount: formatRupees(level.perUnit),
              one,
            })}
          </li>
        ))}
      </ul>
      <p className="text-text-muted">
        {t(mode === 'flat' ? 'flat' : fromStart ? 'steppedFromStart' : 'stepped', {
          one,
          many: t(`many.${metric}`),
        })}{' '}
        {t(`paidOut.${releaseOn}`)}
      </p>
    </div>
  );
}

/** What a rule from a month does to the other versions of its role and measure. */
export function EffectOfRule({
  effect,
  month,
}: {
  /** Undefined where there is no other version. */
  effect: RuleEffect | undefined;
  month: string;
}) {
  const t = useTranslations('incentives.rules.effect');
  if (effect === undefined) return <p>{t('first')}</p>;
  // One of the same month is replaced too, whether it has begun or not.
  const takes = [effect.replaces, ...effect.neverBegin].filter(
    (rule) => rule !== null && (rule === effect.replaces || rule.month === month),
  );
  return (
    <>
      {takes.map((rule) =>
        rule === null ? null : (
          <p key={rule.month}>
            {t(rule.stops ? 'paysAgain' : 'replaces', { month: monthName(rule.month) })}
          </p>
        ),
      )}
      {effect.neverBegin.map((rule) =>
        rule.month === month ? null : (
          <p key={rule.month}>
            {t(rule.stops ? 'stopNever' : 'ruleNever', { month: monthName(rule.month) })}
          </p>
        ),
      )}
    </>
  );
}
