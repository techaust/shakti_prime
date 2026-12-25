import type { StockValuationCheckDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatRupees } from '../../screens/format';
import { monthNamer } from '../../screens/month-name';
import { stockDifference } from '../../screens/stock-valuation';
import { monthStockHref } from '../../screens/tally-work';
import { DateTime, momentValues } from '../date-time';
import { BesideFacts } from './beside-facts';

/** How our value stands to Tally's, in words, since a colour or a sign alone would not say it. */
export async function Difference({ check }: { check: StockValuationCheckDto }) {
  const t = await getTranslations('monthStock.stands');
  const { stands, by } = stockDifference(check.bosValue, check.tallyValue);
  if (stands === 'same') return <span className="text-success">{t('same')}</span>;
  return (
    <span className="flex flex-col @md:items-end">
      <span className="font-semibold">{formatRupees(by)}</span>
      <span className="text-text-muted text-body-dense">{t(stands)}</span>
    </span>
  );
}

const agrees = (check: StockValuationCheckDto) =>
  stockDifference(check.bosValue, check.tallyValue).stands === 'same';

/** A moment in a narrow column: its time may go below its date, so it never widens the table. */
const inCell = (at: string) => ({
  when: momentValues(at).when,
  time: () => <DateTime value={at} />,
});

/** The months recorded, the newest first; one that differs with no reason noted is marked. */
export async function MonthsRecorded({
  rows,
  company,
}: {
  rows: readonly StockValuationCheckDto[];
  /** The company as the address holds it. */
  company: string | undefined;
}) {
  const [t, nameOf] = await Promise.all([getTranslations('monthStock'), monthNamer()]);
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={(check) => check.id}
      columns={[
        {
          id: 'month',
          header: t('columns.month'),
          primary: true,
          cell: (check) => (
            <span className="flex flex-col">
              <Link
                href={monthStockHref(company, { month: check.month })}
                className="font-semibold hover:underline"
              >
                {nameOf(check.month)}
              </Link>
              <span className="text-text-muted text-body-dense font-normal">
                {check.version > 1
                  ? t.rich('correctedOn', inCell(check.recordedAt))
                  : t.rich('recordedOn', inCell(check.recordedAt))}
              </span>
            </span>
          ),
        },
        {
          id: 'here',
          header: t('columns.here'),
          align: 'end',
          numeric: true,
          cell: (check) => formatRupees(check.bosValue),
        },
        {
          id: 'tally',
          header: t('columns.tally'),
          align: 'end',
          numeric: true,
          cell: (check) => formatRupees(check.tallyValue),
        },
        {
          id: 'difference',
          header: t('columns.difference'),
          align: 'end',
          numeric: true,
          cell: (check) => <Difference check={check} />,
        },
        {
          id: 'reason',
          header: t('columns.reason'),
          cell: (check) =>
            check.note !== null ? (
              <span className="break-words">{check.note}</span>
            ) : agrees(check) ? (
              <span className="text-text-muted">{t('noneNeeded')}</span>
            ) : (
              <StatusBadge tone="warning">{t('noReason')}</StatusBadge>
            ),
        },
      ]}
    />
  );
}

/** One month: its figures beside each other, what explains the difference, and every version. */
export async function MonthRecord({ versions }: { versions: readonly StockValuationCheckDto[] }) {
  const t = await getTranslations('monthStock');
  const [current] = versions;
  if (current === undefined) return null;
  const { stands, by } = stockDifference(current.bosValue, current.tallyValue);
  return (
    <BesideFacts
      label={t('month.facts')}
      facts={
        <Facts
          items={[
            {
              id: 'here',
              label: t('columns.here'),
              value: formatRupees(current.bosValue),
              numeric: true,
            },
            {
              id: 'tally',
              label: t('columns.tally'),
              value: formatRupees(current.tallyValue),
              numeric: true,
            },
            {
              id: 'difference',
              label: t('columns.difference'),
              value: t(`month.stands.${stands}`, { by: formatRupees(by) }),
              numeric: true,
            },
            { id: 'source', label: t('month.source'), value: t(`source.${current.tallySource}`) },
          ]}
        />
      }
    >
      <Section title={t('month.explains')}>
        <p className={current.note === null ? 'text-text-muted' : 'break-words'}>
          {current.note ?? t(agrees(current) ? 'noneNeeded' : 'noReason')}
        </p>
      </Section>
      <Section title={t('month.history')} note={t('month.historyNote')}>
        <PlainTable
          caption={t('month.history')}
          rows={versions}
          rowKey={(check) => check.id}
          columns={[
            {
              id: 'when',
              header: t('month.when'),
              primary: true,
              cell: (check) => (
                <span className="flex flex-col">
                  <DateTime value={check.recordedAt} />
                  <span className="text-text-muted text-body-dense font-normal">
                    {t(check.version === 1 ? 'month.recordedBy' : 'month.correctedBy', {
                      name: check.recordedByName ?? t('month.someone'),
                    })}
                  </span>
                </span>
              ),
            },
            {
              id: 'tally',
              header: t('columns.tally'),
              align: 'end',
              numeric: true,
              cell: (check) => formatRupees(check.tallyValue),
            },
            {
              id: 'difference',
              header: t('columns.difference'),
              align: 'end',
              numeric: true,
              cell: (check) => <Difference check={check} />,
            },
            {
              id: 'why',
              header: t('month.why'),
              cell: (check) => (
                <span className="flex flex-col break-words">
                  {check.reviseReason ?? (
                    <span className="text-text-muted">{t('month.firstRecord')}</span>
                  )}
                  {check.note === null ? null : (
                    <span className="text-text-muted text-body-dense">
                      {t('month.note', { note: check.note })}
                    </span>
                  )}
                </span>
              ),
            },
          ]}
        />
      </Section>
    </BesideFacts>
  );
}
