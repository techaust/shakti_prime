import type { MetricProgressDto, PeriodProgressDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { meterPercent, metricNumber, targetMet } from '../../screens/home';

/** Whether one measure at least has a target. */
export function hasTargets(metrics: readonly MetricProgressDto[]): boolean {
  return metrics.some((m) => m.target !== null);
}

/** A figure with its name, for the counts on the home page. */
export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="bg-surface border-border flex flex-col gap-1 rounded-lg border p-4">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="text-h2 tabular-nums">{value}</dd>
      {hint === undefined ? null : <dd className="text-text-muted text-sm">{hint}</dd>}
    </div>
  );
}

/** A home page section: a heading and its content. */
export function HomeBlock({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-h3">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
