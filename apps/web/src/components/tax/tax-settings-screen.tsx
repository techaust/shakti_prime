'use client';

import type {
  CompositeRuleListRowDto,
  Segment,
  TakeBackDto,
  TaxRateListRowDto,
  TaxSettingsDto,
} from '@shakti/contracts';
import { Button, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatDate } from '../../screens/format';
import type { TaxView } from '../../screens/tax';
import { Page } from '../shell/page';
import { onDemand } from '../companies/on-demand';
import { RowsByForce } from './rows-by-force';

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
const TakeBackQuestion = onDemand(
  () => import('./take-back-question').then((m) => m.TakeBackQuestion),
  (props) => {
    props.onClose();
  },
);

/** The rate or the split somebody takes back, in the words of its question. */
interface Taken {
  kind: 'rate' | 'rule';
  id: string;
  title: string;
  detail: string;
}

/**
 * Settings › Prices and tax: the GST rates, and how solar is split between goods and services, each
 * on a tab of its own with what applies now first. One that no paper carries can be taken back.
 * Both belong to every company, so the button
 * that adds shows only while the person acts for all of them; otherwise the page says to choose
 * All companies first, or, to someone who has no such choice, who can change them.
 */
export function TaxSettingsScreen({
  settings,
  splitWork,
  view,
  today,
  canChooseAll,
}: {
  settings: TaxSettingsDto;
  /** The business lines a split is offered for: every other is taxed item by item. */
  splitWork: readonly Segment[];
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
  const [taken, setTaken] = useState<Taken | undefined>();
  const takeButtons = useFocusTargets<string>();
  const addButton = useRef<HTMLButtonElement>(null);
  const canChange = settings.coversAllCompanies;
  const rates = view === 'rates';

  const percent = (value: string) => t('percent', { value: String(Number(value)) });
  const until = (to: string | null) => (to === null ? t('openEnded') : formatDate(to));

  const targetOf = (r: TaxRateListRowDto) =>
    r.hsn === null
      ? t('itemTarget', { name: r.itemName ?? '', sku: r.itemSku ?? '' })
      : t('hsnTarget', { hsn: r.hsn });
  /** What applies on the days of the one taken back: the one before it, or nothing. */
  const after = (row: { effectiveFrom: string }, left: TakeBackDto, before: string | undefined) => {
    const from = formatDate(row.effectiveFrom);
    if (before === undefined) return t('takeBack.nothing', { from });
    return left.goesOnLastDay === null
      ? t('takeBack.goesOn', { from, before })
      : t('takeBack.goesOnUntil', { from, before, last: formatDate(left.goesOnLastDay) });
  };

  const rateColumns: PlainTableColumn<TaxRateListRowDto>[] = [
    {
      id: 'target',
      header: t('columns.target'),
      primary: true,
      cell: targetOf,
    },
    {
      id: 'rate',
      header: t('columns.rate'),
      align: 'end',
      numeric: true,
      cell: (r) => percent(r.ratePct),
    },
    { id: 'from', header: t('columns.from'), cell: (r) => formatDate(r.effectiveFrom) },
    { id: 'to', header: t('columns.to'), cell: (r) => until(r.lastDay) },
    {
      id: 'source',
      header: t('columns.source'),
      cell: (r) => r.sourceRef ?? <span className="text-text-muted">{common('notSet')}</span>,
    },
  ];
  const ruleColumns: PlainTableColumn<CompositeRuleListRowDto>[] = [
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
    { id: 'to', header: t('columns.to'), cell: (r) => until(r.lastDay) },
  ];

  /** The button of a row somebody may take back, whose question `words` says. */
  function takeBack<T extends TaxRateListRowDto | CompositeRuleListRowDto>(
    words: (row: T, left: TakeBackDto) => Taken,
  ) {
    return {
      label: t('columns.action'),
      cell: (row: T) => {
        const left = row.takeBack;
        if (left === null) return null;
        const asked = words(row, left);
        return (
          <Button
            ref={takeButtons.ref(row.id)}
            variant="secondary"
            size="sm"
            aria-label={t('takeBack.openLabel', {
              what: asked.title,
              from: formatDate(row.effectiveFrom),
            })}
            onClick={() => {
              setTaken(asked);
            }}
          >
            {t('takeBack.open')}
          </Button>
        );
      },
    };
  }

  const dialog = {
    today,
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
          takeBack={takeBack<TaxRateListRowDto>((r, left) => {
            const before = settings.rates.find((b) => b.id === left.goesOnId);
            return {
              kind: 'rate',
              id: r.id,
              title: t('takeBack.rateTitle', { rate: percent(r.ratePct), target: targetOf(r) }),
              detail: after(
                r,
                left,
                before && t('takeBack.beforeRate', { rate: percent(before.ratePct) }),
              ),
            };
          })}
          today={today}
          caption={t('ratesCaption')}
          none={t('ratesEmpty')}
          noneNow={t('ratesNoneNow')}
          now={t('now')}
          toCome={t('toCome')}
          toComeCaption={t('ratesToComeCaption')}
          earlier={t('earlierRates')}
          earlierCaption={t('earlierRatesCaption')}
        />
      ) : (
        <RowsByForce
          rows={settings.compositeRules}
          columns={ruleColumns}
          takeBack={takeBack<CompositeRuleListRowDto>((r, left) => {
            const before = settings.compositeRules.find((b) => b.id === left.goesOnId);
            return {
              kind: 'rule',
              id: r.id,
              title: t('takeBack.ruleTitle', { segment: activity(`values.segment.${r.segment}`) }),
              detail: after(
                r,
                left,
                before &&
                  t('takeBack.beforeRule', {
                    goods: percent(before.goodsSharePct),
                    services: percent(before.servicesSharePct),
                  }),
              ),
            };
          })}
          today={today}
          caption={t('rulesCaption')}
          none={t('rulesEmpty')}
          noneNow={t('rulesNoneNow')}
          now={t('now')}
          toCome={t('toCome')}
          toComeCaption={t('rulesToComeCaption')}
          earlier={t('earlierRules')}
          earlierCaption={t('earlierRulesCaption')}
        />
      )}
      {!adding ? null : rates ? (
        <RateDialog {...dialog} />
      ) : (
        <RuleDialog segments={splitWork} {...dialog} />
      )}
      {taken === undefined ? null : (
        <TakeBackQuestion
          key={taken.id}
          {...taken}
          focusAfter={() => [addButton.current]}
          returnFocusTo={() => [takeButtons.get(taken.id), addButton.current]}
          onDone={() => {
            setTaken(undefined);
            router.refresh();
          }}
          onClose={() => {
            setTaken(undefined);
          }}
        />
      )}
    </Page>
  );
}
