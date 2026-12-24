import type { IncentiveStatementDto, IncentiveStatementLineDto } from '@shakti/contracts';
import { Figure, Figures } from '@shakti/ui/figure';
import { Fold } from '@shakti/ui/fold';
import { LimitBar } from '@shakti/ui/limit-bar';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import { monthName } from '../../screens/calendar-days';
import { formatRupees } from '../../screens/format';
import {
  incentiveResults,
  isNothing,
  rupeesTogether,
  stuckCommissions,
  unitsText,
  waitingOrders,
} from '../../screens/incentives';
import { IncentiveLines } from './incentive-lines';

/**
 * One person's or partner's incentives of a month (docs/runs/phase7/vs-people.md point 19): what
 * will never be released by itself first, then what it came to, how it was worked out against the
 * target, and which orders still wait. An order goes by its number: never the customer's name nor
 * what is owed.
 */
export async function IncentiveStatement({
  statement,
  confirms,
}: {
  statement: IncentiveStatementDto;
  /** The reader confirms months and cancels commissions. */
  confirms: boolean;
}) {
  const t = await getTranslations('incentiveMonth.one');
  const words = await getTranslations('incentiveMonth');
  const { lines, totals, payee, confirmed } = statement;
  const month = monthName(statement.month);
  if (lines.length === 0) return <p className="text-text-muted">{t('nothing')}</p>;
  const stuck = stuckCommissions(lines);
  const waiting = waitingOrders(lines);
  const forMonth = lines.some(
    (l) => l.outcome === 'earned' && l.state === 'accrued' && l.releaseOn === 'month_confirmed',
  );
  const waitsFor = [
    forMonth && words(confirms ? 'forYou' : 'forHr'),
    waiting.length > 0 &&
      t('waitingOrders', { count: new Set(waiting.map((l) => l.orderId)).size }),
    stuck.length > 0 && words('forSettled', { count: stuck.length }),
  ].filter((part) => part !== false);
  return (
    <>
      {stuck.length === 0 ? null : (
        <WaitBand
          tone="you"
          title={t('stuckTitle', {
            amount: formatRupees(rupeesTogether(stuck.map((l) => l.amount))),
          })}
          detail={t('stuckNote', {
            count: stuck.length,
            orders: new Intl.ListFormat('en-IN').format(stuck.map((l) => l.orderNo ?? '')),
            canCancel: confirms ? 'yes' : 'no',
          })}
        />
      )}
      <Figures>
        <Figure
          label={words('earned')}
          value={formatRupees(totals.earned)}
          comparison={{ text: t('earnedIn', { month }), sense: 'same' }}
        />
        <Figure
          label={words('released')}
          value={formatRupees(totals.released)}
          comparison={{
            text: words(confirmed ? 'releasedConfirmed' : 'releasedNot'),
            sense: 'same',
          }}
        />
        <Figure
          label={words('waiting')}
          value={formatRupees(totals.waiting)}
          comparison={{
            text: isNothing(totals.waiting)
              ? words('waitingNone')
              : waitsFor.join(words('separator')),
            sense: 'same',
          }}
        />
        {isNothing(totals.withdrawn) ? null : (
          <Figure
            label={words('withdrawn')}
            value={formatRupees(totals.withdrawn)}
            comparison={{ text: words('withdrawnNote'), sense: 'worse' }}
          />
        )}
      </Figures>
      {payee.kind === 'partner' ? (
        <Section title={t('commission')}>
          <IncentiveLines statement={statement} caption={t('allCaption', { month })} />
        </Section>
      ) : (
        <>
          <WorkedOut lines={lines} />
          {waiting.length === 0 ? null : <StillWaits lines={waiting} />}
          <Fold title={t('all')} count={lines.length}>
            <IncentiveLines statement={statement} caption={t('allCaption', { month })} />
          </Fold>
        </>
      )}
    </>
  );
}

/** Each result against its target, as a bar and in a sentence. */
async function WorkedOut({ lines }: { lines: readonly IncentiveStatementLineDto[] }) {
  const t = await getTranslations('incentiveMonth.one');
  const metrics = await getTranslations('incentives.metric');
  return (
    <Section title={t('how')}>
      <ul className="grid gap-x-9 gap-y-6 md:grid-cols-2">
        {incentiveResults(lines).map(({ metric, target, actual, outcome, steps }) => (
          <li key={metric} className="flex min-w-0 flex-col gap-1.5">
            {target === null || actual === null || isNothing(target) ? (
              <span className="font-medium">{metrics(metric)}</span>
            ) : (
              <LimitBar
                label={metrics(metric)}
                text={t('target', { actual: unitsText(actual), target: unitsText(target) })}
                value={Number(actual)}
                goal={Number(target)}
                metText={t('metText')}
              />
            )}
            {outcome === 'earned' ? (
              steps.map((step) => (
                <p key={`${step.slabPct}/${step.rate}`} className="text-text-muted">
                  {t('step', {
                    metric,
                    pct: unitsText(step.slabPct),
                    rate: formatRupees(step.rate),
                    amount: formatRupees(step.earned),
                  })}{' '}
                  {isNothing(step.released)
                    ? null
                    : t('stepPaid', { amount: formatRupees(step.released) })}
                </p>
              ))
            ) : (
              <p className="text-text-muted">
                {t(outcome === 'no_target' ? 'noTarget' : 'belowSlab')}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The orders whose payment pays out the rest. */
async function StillWaits({ lines }: { lines: readonly IncentiveStatementLineDto[] }) {
  const t = await getTranslations('incentiveMonth.one');
  const words = await getTranslations('incentiveMonth');
  const metrics = await getTranslations('incentives.metric');
  return (
    <Section title={t('still')} note={t('stillNote')}>
      <PlainTable
        caption={t('stillCaption')}
        columns={[
          {
            id: 'order',
            header: t('order'),
            primary: true,
            cell: (l) => <span className="font-medium">{l.orderNo ?? ''}</span>,
          },
          {
            id: 'for',
            header: t('forWhat'),
            phoneLabel: null,
            cell: (l) => (l.metric === null ? '' : metrics(l.metric)),
          },
          ...(lines.some((l) => l.metric === 'kw')
            ? [
                {
                  id: 'kw',
                  header: t('kw'),
                  align: 'end' as const,
                  numeric: true,
                  cell: (l: IncentiveStatementLineDto) =>
                    l.metric === 'kw' && l.measure !== null ? unitsText(l.measure) : '',
                },
              ]
            : []),
          {
            id: 'then',
            header: t('then'),
            align: 'end',
            numeric: true,
            cell: (l) => formatRupees(l.amount),
          },
        ]}
        rows={lines}
        rowKey={(l) => l.accrualId}
        {...(lines.length > 1
          ? {
              foot: {
                label: words('together'),
                values: { then: formatRupees(rupeesTogether(lines.map((l) => l.amount))) },
              },
            }
          : {})}
      />
    </Section>
  );
}
