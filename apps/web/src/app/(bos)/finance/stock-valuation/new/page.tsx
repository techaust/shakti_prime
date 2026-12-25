import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readTallyWorkCounts } from '../../../../../actions/reconciliation';
import {
  readMonthStockValue,
  readStockValuationHistory,
} from '../../../../../actions/stock-valuation';
import { MonthStockForm } from '../../../../../components/finance/month-stock-form';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { moneyCompany } from '../../../../../screens/money-company';
import { monthNamer } from '../../../../../screens/month-name';
import { firstFailure } from '../../../../../screens/result';
import {
  istMonth,
  lastDayOf,
  monthIsOver,
  monthParam,
  offeredMonths,
  previousMonth,
} from '../../../../../screens/stock-valuation';
import { monthStockHref, recordStockHref } from '../../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('stock-valuation-checks'),
    (await getTranslations('monthStock'))('recordAMonth'),
  );
}

/**
 * Record a month's stock beside Tally's, or correct a month that is recorded (`finance.recon.write`
 * and `finance.cost.read`, and `inventory.stock.read`, which our value is read with). `?month=`
 * names the month; without one it is the oldest still to record, or the last that is over.
 */
export default async function RecordMonthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('stock-valuation-checks'));
  if (!screen.can('inventory.stock.read', 'entity')) notFound();
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const current = istMonth(new Date());
  const asked = monthParam(query.month);
  const [t, tabs, nameOf, counts] = await Promise.all([
    getTranslations('monthStock'),
    getTranslations('tallyWork.tabs'),
    monthNamer(),
    asked === undefined ? readTallyWorkCounts({ entityId }) : undefined,
  ]);
  const month =
    asked !== undefined && monthIsOver(asked, current)
      ? asked
      : ((counts?.ok === true ? counts.data.monthsToRecord?.oldest : undefined) ??
        previousMonth(current));
  const back = { href: monthStockHref(company.param), label: tabs('monthEndStock') };

  const history = await readStockValuationHistory({ entityId, month });
  const recorded = history.ok ? history.data.versions[0] : undefined;
  if (!history.ok) {
    return (
      <Page title={t('recordAMonth')} back={back} width="form">
        <ReadFailed
          title={t('formFailed')}
          failure={firstFailure(history) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const months = [...new Set([month, ...offeredMonths(current)])].sort().reverse();
  return (
    <DrawnFor>
      <MonthStockForm
        // Another month is another form, with nothing of the last one in it.
        key={`${String(entityId)}/${month}/${String(recorded?.version ?? 0)}`}
        entityId={entityId}
        company={company.name}
        month={{ key: month, name: nameOf(month), end: lastDayOf(month) }}
        months={months.map((key) => ({
          key,
          name: nameOf(key),
          href: recordStockHref(company.param, key),
        }))}
        // Our own value is added up over the whole stock ledger: the page does not wait for it, and a
        // month that is recorded has it already.
        value={recorded?.bosValue ?? readMonthStockValue({ entityId, month })}
        recorded={
          recorded === undefined
            ? undefined
            : {
                version: recorded.version,
                tallyValue: recorded.tallyValue,
                note: recorded.note ?? '',
              }
        }
        // A correction came from its month, and goes back there.
        back={
          recorded === undefined
            ? back
            : { href: monthStockHref(company.param, { month }), label: nameOf(month) }
        }
      />
    </DrawnFor>
  );
}
