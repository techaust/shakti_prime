import type { MetricProgressDto, TargetPeriod } from '@shakti/contracts';
import { LimitBar } from '@shakti/ui/limit-bar';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { myProgress } from '../../actions/targets';
import { metricNumber, targetPeriods } from '../../screens/home';
import { istDay } from '../../screens/ist';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { hasTargets } from './progress';
import { readNow } from './reads';

/** Each measure that has a target, as a bar on its way to it. */
export async function TargetBars({ metrics }: { metrics: readonly MetricProgressDto[] }) {
  const t = await getTranslations('home');
  const names = await getTranslations('targets.metric');
  return (
    <ul className="flex flex-col gap-4">
      {metrics.map((m) => {
        if (m.target === null) return null;
        const figures = {
          actual: metricNumber(m.metric, m.actual),
          target: metricNumber(m.metric, m.target),
        };
        return (
          <li key={m.metric}>
            <LimitBar
              label={names(m.metric)}
              text={t('progress.of', figures)}
              value={m.actual}
              goal={m.target}
              metText={t('progress.met')}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** Days still to come in a period after today. */
function daysLeft(endsOn: string, now: Date): number {
  return Math.max(0, Math.round((Date.parse(endsOn) - Date.parse(istDay(now))) / 86_400_000));
}

/**
 * The person's own targets (points 9 and 10): a caller's of the day first, a converter's of the
 * month first, and every other period one is set for. With none at all the part says who sets it.
 */
export async function OwnTargets({
  period: own,
  entityIds,
  inTeam,
  companies,
}: {
  period: Extract<TargetPeriod, 'day' | 'month'>;
  entityIds: readonly number[];
  /** Without a team nobody can set the person a target, which the empty one then says. */
  inTeam: boolean;
  companies: Record<number, string>;
}) {
  const [progress, now] = await Promise.all([myProgress(), readNow()]);
  if (!progress.ok) return <FailedPart part="targets" failure={firstFailure(progress)} />;
  const t = await getTranslations('home.targets');
  const set = progress.data
    .filter((p) => entityIds.includes(p.entityId))
    .flatMap((p) =>
      p.periods
        .filter((x) => hasTargets(x.metrics))
        .map((x) => ({ ...x, entityId: p.entityId, id: `${x.period}-${String(p.entityId)}` })),
    );
  const periods = targetPeriods(set, own);
  if (periods.length === 0) {
    return (
      <Section title={t(own)}>
        <p className="text-text-muted">{t(inTeam ? 'none' : 'noTeam')}</p>
      </Section>
    );
  }
  return periods.map(({ period, targets }) => (
    <Section key={period} title={t(period)}>
      {targets.map((target) => (
        <div key={target.id} className="flex flex-col gap-3">
          {targets.length > 1 ? (
            <h3 className="font-semibold">{companies[target.entityId]}</h3>
          ) : null}
          <TargetBars metrics={target.metrics} />
        </div>
      ))}
      {period === 'day' || targets[0] === undefined ? null : (
        <p className="text-text-muted text-body-dense">
          {t('left', { count: daysLeft(targets[0].endsOn, now) })}
        </p>
      )}
    </Section>
  ));
}
