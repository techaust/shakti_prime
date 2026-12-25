'use client';

import type {
  PumpSizingResult,
  RooftopSizingResult,
  SizingAdvisory,
  SizingDto,
  SizingReason,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { oneOf } from '../../screens/words';
import { SIZING_ADVISORIES, SIZING_REASONS } from '../../screens/contract-values';
import { formatQuantity } from '../../screens/sizing';
import { momentValues } from '../date-time';

type Row = readonly [label: string, value: ReactNode];

/** One part of a result: a heading and its figures as label and value, the total last. */
function Facts({ title, rows, total }: { title: string; rows: readonly Row[]; total?: Row }) {
  return (
    <section className="flex flex-col gap-2">
      <h5 className="font-semibold">{title}</h5>
      <dl className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-x-3 gap-y-1.5">
        {[...rows, ...(total === undefined ? [] : [total])].map(([label, value], index) => (
          <div
            key={label}
            className={
              total !== undefined && index === rows.length ? 'contents font-semibold' : 'contents'
            }
          >
            <dt className="text-text-muted text-body">{label}</dt>
            <dd className="min-w-0 text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The reasons a result is outside its limits, each as a plain sentence. */
function Reasons({ reasons }: { reasons: readonly SizingReason[] }) {
  const t = useTranslations('sizing');
  if (reasons.length === 0) return null;
  return (
    <ul className="text-danger flex list-disc flex-col gap-1 pl-5 text-body">
      {reasons.map((reason) => (
        <li key={reason}>
          {oneOf(SIZING_REASONS, reason) ? t(`reason.${reason}`) : t('result.outOfBounds')}
        </li>
      ))}
    </ul>
  );
}

/** Advice on a result, each as a plain sentence, apart from the reasons: it sets no limit. */
function Advice({ advisories }: { advisories: readonly SizingAdvisory[] }) {
  const t = useTranslations('sizing');
  const known = advisories.filter((advisory) => oneOf(SIZING_ADVISORIES, advisory));
  if (known.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h5 className="font-semibold">{t('result.advice')}</h5>
      <ul className="text-text-muted flex list-disc flex-col gap-1 pl-5 text-body">
        {known.map((advisory) => (
          <li key={advisory}>{t(`advisory.${advisory}`)}</li>
        ))}
      </ul>
    </section>
  );
}

function PumpFacts({ result }: { result: PumpSizingResult }) {
  const t = useTranslations('sizing.result');
  const u = useTranslations('sizing.units');
  const m = (value: number) => u('m', { value: formatQuantity(value) });
  const lph = (value: number) => u('lph', { value: formatQuantity(value, 0) });
  const { head, power, solar, suction, dutyPoint } = result;
  return (
    <>
      <section className="flex flex-col gap-2">
        <Facts
          title={t('headTitle')}
          rows={[
            [t('staticHead'), m(head.staticHeadM)],
            [t('drawdown'), m(head.drawdownM)],
            [t('friction'), m(head.frictionM)],
            [t('fittings'), m(head.fittingsM)],
          ]}
          total={[t('total'), m(head.tdhM)]}
        />
        {suction === null ? null : (
          <>
            <dl className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-x-3 gap-y-1.5">
              <dt className="text-text-muted text-body">{t('suctionLift')}</dt>
              <dd className="min-w-0 text-right tabular-nums">{m(suction.suctionLiftM)}</dd>
            </dl>
            <p className="text-text-muted text-body">
              {t('suctionLimit', { max: m(suction.maxSuctionLiftM) })}
            </p>
          </>
        )}
      </section>
      <Facts
        title={t('powerTitle')}
        rows={[
          [t('shaftHp'), u('hp', { value: formatQuantity(power.shaftHp) })],
          [t('requiredHp'), u('hp', { value: formatQuantity(power.requiredHp) })],
          [t('motorInputKw'), u('kw', { value: formatQuantity(power.motorInputKw) })],
        ]}
        total={[
          t('standardHp'),
          power.standardHp === null
            ? t('noStandardHp')
            : u('hp', { value: formatQuantity(power.standardHp) }),
        ]}
      />
      {solar === null ? null : (
        <Facts
          title={t('solarTitle')}
          rows={[[t('moduleCount'), u('panels', { count: solar.moduleCount })]]}
          total={[t('arrayKwp'), u('kwp', { value: formatQuantity(solar.arrayKwp) })]}
        />
      )}
      {dutyPoint === null ? null : (
        <section className="flex flex-col gap-2">
          <Facts
            title={t('dutyTitle')}
            rows={[
              [
                t('dutyFlow'),
                dutyPoint.dutyFlowLph === null
                  ? t('none')
                  : u('lph', { value: formatQuantity(dutyPoint.dutyFlowLph, 0) }),
              ],
              [t('requiredFlow'), lph(dutyPoint.requiredFlowLph)],
              [
                t('ratedHp'),
                dutyPoint.ratedHp === null
                  ? t('notGiven')
                  : u('hp', { value: formatQuantity(dutyPoint.ratedHp) }),
              ],
            ]}
          />
          <p className="text-text-muted text-body">
            {t('flowBand', { min: lph(dutyPoint.minFlowLph), max: lph(dutyPoint.maxFlowLph) })}
          </p>
          {dutyPoint.minHeadM === null || dutyPoint.shutoffHeadM === null ? null : (
            <p className="text-text-muted text-body">
              {t('curveRange', { min: m(dutyPoint.minHeadM), max: m(dutyPoint.shutoffHeadM) })}
            </p>
          )}
        </section>
      )}
    </>
  );
}

function RooftopFacts({ result }: { result: RooftopSizingResult }) {
  const t = useTranslations('sizing.result');
  const u = useTranslations('sizing.units');
  const kwp = (value: number) => u('kwp', { value: formatQuantity(value) });
  const { rooftop } = result;
  return (
    <>
      <Facts
        title={t('rooftopTitle')}
        rows={[
          [t('neededKwp'), kwp(rooftop.neededKwp)],
          [t('roofKwp'), kwp(rooftop.roofKwp)],
          [t('sanctionedKwp'), kwp(rooftop.sanctionedKwp)],
          [t('moduleCount'), u('panels', { count: rooftop.moduleCount })],
        ]}
        total={[t('recommendedKwp'), kwp(rooftop.recommendedKwp)]}
      />
      <p className="text-text-muted text-body">{t(`boundBy.${rooftop.boundBy}`)}</p>
    </>
  );
}

/**
 * A recorded sizing as the panel shows it (docs/03-roadmap-appendix/phase1.md §6.7): whether it is within its
 * limits, why not in plain sentences, and each part of the result, the head part by part. The
 * figures are the server's; nothing is worked out here. One outside its limits that nobody was
 * there to review says so, at the save and every time it is opened again.
 */
export function SizingResult({ sizing }: { sizing: SizingDto }) {
  const t = useTranslations('sizing.result');
  return (
    <section aria-labelledby={`sizing-result-${sizing.id}`} className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={`sizing-result-${sizing.id}`} className="text-h3">
          {t('title')}
        </h4>
        <StatusBadge tone={sizing.inBounds ? 'success' : 'danger'}>
          {sizing.inBounds ? t('inBounds') : t('outOfBounds')}
        </StatusBadge>
      </header>
      <p className="text-text-muted text-body">
        {t.rich('savedAt', momentValues(sizing.createdAt))}
      </p>
      <Reasons reasons={sizing.reasons} />
      {sizing.kind === 'pump' && sizing.result.dutyPoint === null ? (
        <p role="status" className="border-warning bg-warning-soft rounded-lg border p-3">
          {t('needsPump')}
        </p>
      ) : null}
      {sizing.nobodyToReview === undefined ? null : (
        <p role="status" className="border-warning bg-warning-soft rounded-lg border p-3 text-body">
          {t(`nobodyToReview.${sizing.nobodyToReview}`)}
        </p>
      )}
      {sizing.kind === 'pump' ? (
        <PumpFacts result={sizing.result} />
      ) : (
        <RooftopFacts result={sizing.result} />
      )}
      <Advice advisories={sizing.result.advisories} />
    </section>
  );
}
