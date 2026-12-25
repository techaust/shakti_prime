import type { TargetMetric, TargetsGridDto } from '@shakti/contracts';
import { LimitBar } from '@shakti/ui/limit-bar';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { boxText } from '../../screens/target-edits';

/** What was done against each target, by the person or team and the measure. */
export type TargetBars = Readonly<
  Record<string, Readonly<Partial<Record<TargetMetric, ReactNode>>>>
>;

/**
 * The bar beside each target: what was done so far, and a mark where it should be today. Drawn on
 * the server and handed to the grid, so that its boxes can be typed in without the bar's script. A
 * box with no target has none, and nor has a period that has not begun.
 */
export async function targetBars({ rows, gone }: TargetsGridDto): Promise<TargetBars> {
  const t = await getTranslations('targets');
  return Object.fromEntries(
    rows.map((row) => [
      row.id,
      Object.fromEntries(
        row.cells.flatMap(({ metric, target, actual, behind }) =>
          target === null || actual === null
            ? []
            : [
                [
                  metric,
                  <LimitBar
                    key={metric}
                    label={t('soFar', { count: boxText(actual) || '0' })}
                    text={null}
                    value={actual}
                    goal={target}
                    metText={t('met')}
                    {...(gone === null ? {} : { due: target * gone.byToday })}
                    {...(behind ? { behindText: t('behind') } : {})}
                  />,
                ],
              ],
        ),
      ),
    ]),
  );
}
