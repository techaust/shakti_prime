import type { StockValuationCheckDto, StockValuationCheckPageDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { readTallyWorkCounts } from '../../../../actions/reconciliation';
import {
  listStockValuationChecks,
  readStockValuationHistory,
} from '../../../../actions/stock-valuation';
import { ListPlace } from '../../../../components/finance/list-place';
import { MonthRecord, MonthsRecorded } from '../../../../components/finance/month-stock';
import { TallyWorkPage } from '../../../../components/finance/tally-work-page';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { formatCount } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { moneyCompany, type MoneyCompany } from '../../../../screens/money-company';
import { monthNamer } from '../../../../screens/month-name';
import { firstFailure } from '../../../../screens/result';
import { istMonth, monthIsOver, monthParam } from '../../../../screens/stock-valuation';
import { monthStockHref, recordStockHref } from '../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

/** The most months one read answers (`ListStockValuationChecksInput`). */
const READ_MAX = 60;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('stock-valuation-checks'),
    (await getTranslations('tallyWork'))('tabs.monthEndStock'),
  );
}

/**
 * Tally work, the month-end stock (docs/03-roadmap-appendix/phase5.md §7.3): the guard asks
 * `finance.recon.write` and `finance.cost.read`, so no value reaches a person without the cost
 * grant; recording and correcting also need `inventory.stock.read`, which our value is read with.
 * The months recorded, with the one still to record above them; `?month=` (`YYYY-MM`) opens one.
 */
export default async function StockValuationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('stock-valuation-checks'));
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const canRecord = screen.can('inventory.stock.read', 'entity');
  const month = monthParam(query.month);
  if (month !== undefined)
    return <OneMonth company={company} month={month} canRecord={canRecord} />;
  const steps = stepsParam(query.show);
  const [t, nameOf, counts, months] = await Promise.all([
    getTranslations('monthStock'),
    monthNamer(),
    readTallyWorkCounts({ entityId }),
    readGrown<StockValuationCheckDto, StockValuationCheckPageDto>(steps, ({ limit, cursor }) =>
      listStockValuationChecks({
        entityId,
        limit: Math.min(limit, READ_MAX),
        ...(cursor === undefined ? {} : { cursor }),
      }),
    ),
  ]);
  const failure = firstFailure(months);
  const data = months.ok ? months.data : undefined;
  const toRecord = counts.ok ? counts.data.monthsToRecord : null;
  const oldest = toRecord?.oldest ?? undefined;
  const others = Math.max(0, (toRecord?.months ?? 0) - 1);
  return (
    <TallyWorkPage
      company={company}
      tab="monthEndStock"
      months
      settles={screen.can('finance.payment.write', 'entity')}
      counts={counts}
    >
      {oldest === undefined ? null : (
        <WaitBand
          tone={canRecord ? 'you' : 'others'}
          title={t('toRecord', { month: nameOf(oldest) })}
          detail={
            others === 0
              ? t('toRecordNote')
              : t('toRecordMore', { count: others, shown: formatCount(others) })
          }
          {...(canRecord
            ? {
                action: (
                  <Button asChild>
                    <Link href={recordStockHref(company.param, oldest)}>{t('recordMonth')}</Link>
                  </Button>
                ),
              }
            : { who: t('whoRecords') })}
        />
      )}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {data === undefined ? null : (
        <ListPlace label={t('caption')}>
          {data.items.length === 0 ? (
            <EmptyState title={t('empty')} message={t('emptyNote')} />
          ) : (
            <MonthsRecorded rows={data.items} company={company.param} />
          )}
          <GrowList
            shown={data.items.length}
            steps={steps}
            more={data.nextCursor !== null}
            href={monthStockHref(company.param, { show: String(steps + 1) })}
          />
        </ListPlace>
      )}
    </TallyWorkPage>
  );
}

/** One month's record, or that it has none yet. */
async function OneMonth({
  company,
  month,
  canRecord,
}: {
  company: MoneyCompany;
  month: string;
  canRecord: boolean;
}) {
  const [t, tabs, nameOf, history] = await Promise.all([
    getTranslations('monthStock'),
    getTranslations('tallyWork.tabs'),
    monthNamer(),
    readStockValuationHistory({ entityId: company.entityId, month }),
  ]);
  const failure = firstFailure(history);
  const versions = history.ok ? history.data.versions : [];
  const over = monthIsOver(month, istMonth(new Date()));
  const button = (label: 'recordMonth' | 'correct') => (
    <Button asChild variant={label === 'correct' ? 'secondary' : 'primary'}>
      <Link href={recordStockHref(company.param, month)}>{t(label)}</Link>
    </Button>
  );
  return (
    <Page
      title={nameOf(month)}
      description={t('month.about', { company: company.name })}
      back={{ href: monthStockHref(company.param), label: tabs('monthEndStock') }}
      width="detail"
      // One month, reached from the list of them: the tabs of Tally work are the list's.
      tabs={false}
      secondary={versions.length > 0 && canRecord ? button('correct') : null}
    >
      {failure !== undefined ? (
        <ReadFailed title={t('month.failed')} failure={failure} />
      ) : versions.length === 0 ? (
        <EmptyState
          title={t('month.none')}
          message={t(over ? 'month.noneNote' : 'month.notOver')}
          {...(over && canRecord ? { action: button('recordMonth') } : {})}
        />
      ) : (
        <MonthRecord versions={versions} />
      )}
    </Page>
  );
}
