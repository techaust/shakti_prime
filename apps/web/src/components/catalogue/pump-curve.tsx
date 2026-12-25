import type { PumpCurvePointDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { curvePath } from '../../screens/catalogue';

/** A pump's curve: the points as a table, and the same points as a line drawn with tokens. */
export function PumpCurve({
  curve,
  add,
}: {
  curve: readonly PumpCurvePointDto[];
  /** The way to its first curve, for whoever may add one. */
  add?: ReactNode;
}) {
  const t = useTranslations('catalogue.item');
  const path = curvePath(curve, { width: 320, height: 160, inset: 8 });
  return (
    <Section title={t('curveHeading')} note={t('curveIntro')}>
      {curve.length === 0 || path === undefined ? (
        <>
          <p className="text-text-muted">{t(add === undefined ? 'curveAsk' : 'curveEmpty')}</p>
          {add}
        </>
      ) : (
        <div className="flex max-w-form flex-col gap-3">
          <svg
            viewBox="0 0 320 160"
            role="img"
            aria-label={t('curveChart', {
              highest: path.highestHead,
              lowest: path.lowestHead,
              least: path.leastFlow,
              most: path.mostFlow,
            })}
            className="bg-surface-2 border-border h-40 w-full rounded-md border"
          >
            <line x1="8" y1="152" x2="312" y2="152" className="stroke-border" strokeWidth="1" />
            <line x1="8" y1="8" x2="8" y2="152" className="stroke-border" strokeWidth="1" />
            <polyline
              points={path.points}
              fill="none"
              className="stroke-chart-1"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {path.dots.map((d) => (
              <circle
                key={`${String(d.x)}-${String(d.y)}`}
                cx={d.x}
                cy={d.y}
                r="3"
                className="fill-chart-1"
              />
            ))}
          </svg>
          <table className="w-full text-left">
            <caption className="sr-only">{t('curveCaption')}</caption>
            <thead className="text-text-muted">
              <tr>
                <th scope="col" className="py-1 font-medium">
                  {t('flow')}
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {t('head')}
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {curve.map((p) => (
                <tr key={p.flowLph} className="border-border border-t">
                  <td className="py-1">{Number(p.flowLph).toLocaleString('en-IN')}</td>
                  <td className="py-1 text-right">{Number(p.headM).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
