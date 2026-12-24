'use client';

import type { CompositeRuleRow, TaxRateListRowDto, TaxSettingsDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatDate } from '../../screens/format';
import { byForce, type TaxView } from '../../screens/tax';
import { Page } from '../shell/page';
import { onDemand } from '../companies/on-demand';

/** The two forms, fetched when first opened rather than with the page. */
const RateDialog = onDemand(
  () => import('./rate-dialog').then((m) => m.RateDialog),
  (props) => {
    props.onClose();
  },
);
const RuleDialog = onDemand(
  () => import('./rule-dialog').then((m) => m.RuleDialog),
  (props) => {
    props.onClose();
  },
);

/**
 * Settings › Prices and tax: the GST rates, and how solar is split between goods and services, each
 * on a tab of its own with what applies now first. Both belong to every company, so the button
 * that adds shows only while the person acts for all of them; otherwise the page says to choose
 * All companies first, or, to someone who has no such choice, who can change them.
 */
export function TaxSettingsScreen({
  settings,
  view,
  today,
  canChooseAll,
}: {
  settings: TaxSettingsDto;
  view: TaxView;
  /** The day in India, as `YYYY-MM-DD`. */
  today: string;
  /** Whether the person is showing one company of several, and may choose All companies. */
  canChooseAll: boolean;
}) {
  const t = useTranslations('taxSettings');
  const activity = useTranslations('activity');
  const common = useTranslations('common');
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const canChange = settings.coversAllCompanies;
  const rates = view === 'rates';

  const percent = (value: string) => t('percent', { value: String(Number(value)) });
  const until = (to: string | null) => (to === null ? t('openEnded') : formatDate(to));

  const rateColumns: PlainTableColumn<TaxRateListRowDto>[] = [
    {
      id: 'target',
      header: t('columns.target'),
      primary: true,
      cell: (r) =>
        r.hsn === null
          ? t('itemTarget', { name: r.itemName ?? '', sku: r.itemSku ?? '' })
          : t('hsnTarget', { hsn: r.hsn }),
    },
    {
      id: 'rate',
      header: t('columns.rate'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.ratePct),
    },
    { id: 'from', header: t('columns.from'), cell: (r) => formatDate(r.effectiveFrom) },
    { id: 'to', header: t('columns.to'), cell: (r) => until(r.effectiveTo) },
    {
      id: 'source',
      header: t('columns.source'),
      cell: (r) => r.sourceRef ?? <span className="text-text-muted">{common('notSet')}</span>,
    },
  ];
  const ruleColumns: PlainTableColumn<CompositeRuleRow>[] = [
    {
      id: 'segment',
      header: t('columns.segment'),
      primary: true,
      cell: (r) => activity(`values.segment.${r.segment}`),
    },
    {
      id: 'goodsShare',
      header: t('columns.goodsShare'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.goodsSharePct),
    },
    {
      id: 'servicesShare',
      header: t('columns.servicesShare'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.servicesSharePct),
    },
    {
      id: 'goodsRate',
      header: t('columns.goodsRate'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.goodsRatePct),
    },
    {
      id: 'servicesRate',
      header: t('columns.servicesRate'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.servicesRatePct),
    },
    { id: 'from', header: t('columns.from'), cell: (r) => formatDate(r.effectiveFrom) },
    { id: 'to', header: t('columns.to'), cell: (r) => until(r.effectiveTo) },
  ];

  const dialog = {
    returnFocusTo: () => [addButton.current],
    onClose: () => {
      setAdding(false);
    },
    onSaved: () => {
      setAdding(false);
      router.refresh();
    },
  };
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        canChange ? (
          <Button
            ref={addButton}
            onClick={() => {
              setAdding(true);
            }}
          >
            <AddIcon aria-hidden />
            {rates ? t('addRate') : t('addRule')}
          </Button>
        ) : undefined
      }
      tabs={
        <PageTabs label={t('views')}>
          <PageTab current={rates} asChild>
            <Link href="/settings/tax">{t('ratesHeading')}</Link>
          </PageTab>
          <PageTab current={!rates} asChild>
            <Link href="/settings/tax?view=split">{t('rulesHeading')}</Link>
          </PageTab>
        </PageTabs>
      }
    >
      {canChange ? null : (
        <div role="note">
          <NoticeBand
            tone="plain"
            title={t('groupTitle')}
            detail={canChooseAll ? t('groupNote') : t('groupAsk')}
          />
        </div>
      )}
      {rates ? (
        <RowsByForce
          rows={settings.rates}
          columns={rateColumns}
          today={today}
          caption={t('ratesCaption')}
          none={t('ratesEmpty')}
          noneNow={t('ratesNoneNow')}
          earlier={t('earlierRates')}
          earlierCaption={t('earlierRatesCaption')}
        />
      ) : (
        <RowsByForce
          rows={settings.compositeRules}
          columns={ruleColumns}
          today={today}
          caption={t('rulesCaption')}
          none={t('rulesEmpty')}
          noneNow={t('rulesNoneNow')}
          earlier={t('earlierRules')}
          earlierCaption={t('earlierRulesCaption')}
        />
      )}
      {!adding ? null : rates ? <RateDialog {...dialog} /> : <RuleDialog {...dialog} />}
    </Page>
  );
}

/** What applies now or soon, as the page's table, and what has ended, folded under it. */
function RowsByForce<T extends TaxRateListRowDto | CompositeRuleRow>({
  rows,
  columns,
  today,
  caption,
  none,
  noneNow,
  earlier,
  earlierCaption,
}: {
  rows: readonly T[];
  columns: readonly PlainTableColumn<T>[];
  today: string;
  caption: string;
  none: string;
  noneNow: string;
  earlier: string;
  earlierCaption: string;
}) {
  const split = byForce(rows, today);
  return (
    <>
      {split.inForce.length === 0 ? (
        <EmptyState message={rows.length === 0 ? none : noneNow} />
      ) : (
        <PlainTable
          caption={caption}
          columns={columns}
          rows={split.inForce}
          rowKey={(row) => row.id}
        />
      )}
      {split.earlier.length === 0 ? null : (
        <Fold title={earlier} count={split.earlier.length}>
          <PlainTable
            caption={earlierCaption}
            columns={columns}
            rows={split.earlier}
            rowKey={(row) => row.id}
          />
        </Fold>
      )}
    </>
  );
}
