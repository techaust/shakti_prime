import type { TallyWorkCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { readTallyLastRead, readTallyWorkCounts } from '../../actions/reconciliation';
import type { ActionResult } from '../../actions/result';
import { SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { formatCount, formatDateTime, formatTime } from '../../screens/format';
import { istDay } from '../../screens/ist';
import type { MoneyCompany } from '../../screens/money-company';
import { dailyChecksHref, monthStockHref, recordsHref } from '../../screens/tally-work';
import { momentValues } from '../date-time';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { CompaniesWaiting } from './companies-waiting';

export type TallyWorkTab = 'toMatch' | 'dailyCheck' | 'monthEndStock' | 'matched';

/**
 * Tally work (docs/runs/phase7/vs-money.md point 8): the four screens on Tally's records under one
 * title, as tabs with what waits on each, and when Tally was last read. A tab a person may not open
 * is not there (`readTallyWorkCounts` holds the stock's months back). Counts that cannot be read
 * leave the tabs without them.
 */
export async function TallyWorkPage({
  company,
  tab,
  months,
  counts: given,
  search,
  children,
}: {
  company: MoneyCompany;
  tab: TallyWorkTab;
  /** The reader may see the month-end stock (`finance.cost.read`). */
  months: boolean;
  /** The counts, for a page that has read them for itself. */
  counts?: ActionResult<TallyWorkCountsDto>;
  /**
   * The tab's records are found by the party's name or the record's number (`?q=`), and what is
   * searched for now: the two tabs of records count what it finds in each, and keep it.
   */
  search?: { q: string | undefined };
  children: ReactNode;
}) {
  const { entityId, param } = company;
  const q = search?.q;
  const [t, money, counts, read] = await Promise.all([
    getTranslations('tallyWork'),
    getTranslations('money'),
    given ?? readTallyWorkCounts({ entityId, ...(q === undefined ? {} : { q }) }),
    readTallyLastRead({ entityId }),
  ]);
  const data = counts.ok ? counts.data : undefined;
  const tabs: { id: TallyWorkTab; href: Route; count: number | undefined; urgent: boolean }[] = [
    {
      id: 'toMatch',
      href: recordsHref(param, 'waiting', { q }),
      count: data?.toMatch,
      urgent: true,
    },
    { id: 'dailyCheck', href: dailyChecksHref(param), count: data?.heldChecks, urgent: true },
    ...(months
      ? [
          {
            id: 'monthEndStock' as const,
            href: monthStockHref(param),
            count: data?.monthsToRecord?.months,
            urgent: true,
          },
        ]
      : []),
    {
      id: 'matched',
      href: recordsHref(param, 'matched', { q }),
      count: data?.matched,
      urgent: false,
    },
  ];
  return (
    <Page
      title={t('title')}
      description={
        <>
          {read.ok ? (
            <LastRead at={read.data.lastReadAt} book={read.data.book} company={company.name} />
          ) : null}{' '}
          {t('nothingChanges')}
        </>
      }
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {tabs.map(({ id, href, count, urgent }) => (
            <PageTab
              key={id}
              asChild
              current={id === tab}
              {...(count === undefined ? {} : { count: formatCount(count) })}
              {...(urgent && (count ?? 0) > 0 ? { urgentText: t('waiting') } : {})}
            >
              <Link href={href}>{t(`tabs.${id}`)}</Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      {company.choice === undefined && search === undefined ? null : (
        <ListFilters
          label={t(search === undefined ? 'chooseCompany' : 'filters.label')}
          startsOver={['show', 'month']}
          {...(search === undefined
            ? {}
            : { search: { param: 'q', label: t('filters.searchBy'), least: SEARCH_MIN_CHARS } })}
          filters={
            company.choice === undefined
              ? []
              : [{ param: 'company', label: money('company'), ...company.choice }]
          }
        />
      )}
      <CompaniesWaiting
        company={company}
        count={async (other) => {
          const read = await readTallyWorkCounts({ entityId: other });
          if (!read.ok) return undefined;
          return tab === 'dailyCheck'
            ? read.data.heldChecks
            : tab === 'monthEndStock'
              ? read.data.monthsToRecord?.months
              : read.data.toMatch;
        }}
        href={(other) =>
          tab === 'dailyCheck'
            ? dailyChecksHref(other)
            : tab === 'monthEndStock'
              ? monthStockHref(other)
              : recordsHref(other)
        }
      />
      {children}
    </Page>
  );
}

/**
 * When Tally was last read: the hour for today, the day with it for before. Of several books it is
 * the one furthest behind, by its name, since a payment in it may only be unread.
 */
async function LastRead({
  at,
  book,
  company,
}: {
  at: string | null;
  book: string | null;
  company: string;
}) {
  const t = await getTranslations('tallyWork');
  if (at === null) {
    return book === null ? t('neverRead', { company }) : t('neverReadBook', { company, book });
  }
  const today = istDay(new Date(at)) === istDay(new Date());
  const values = {
    when: today ? formatTime(at) : formatDateTime(at),
    time: momentValues(at).time,
  };
  return book === null
    ? t.rich(today ? 'readToday' : 'readOn', values)
    : t.rich(today ? 'readTodayBook' : 'readOnBook', { ...values, company, book });
}
