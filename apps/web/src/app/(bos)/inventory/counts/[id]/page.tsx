import type { StockCountDto, StockCountSheetRowDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getStockCountSheet } from '../../../../../actions/stock-counts';
import { CountTasks } from '../../../../../components/inventory/counts/count-tasks';
import { CountingScreen } from '../../../../../components/inventory/counts/counting-screen';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { ALL_BINS_UP_TO, countBins, shownBin } from '../../../../../screens/stock-counts';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-counts'),
    (await getTranslations('inventory.counts.sheet'))('title'),
  );
}

/**
 * The counting screen (`inventory.count.record`, docs/03-roadmap-appendix/phase3.md §7.3), made for
 * a phone held in one hand: one item in one bin at a time, and what the counter entered, never what
 * the records expect. It reads nothing that needs `inventory.stock.read`: the bins come with the
 * count's sheet. `?company=` names the count's company.
 */
export default async function CountingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, activeEntityId, can } = await screenAccess(navRequires('inventory-counts'));
  if (!can('inventory.count.record', 'entity')) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  const askedBin = typeof query.bin === 'string' && UUID.test(query.bin) ? query.bin : undefined;
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const sheet = await getStockCountSheet(entityId, { countId: id });
  if (!sheet.ok && sheet.error === 'stock_count_missing') notFound();
  if (!sheet.ok) {
    const t = await getTranslations('inventory.counts');
    return (
      <Page
        width="form"
        title={t('sheet.title')}
        back={{ href: '/inventory/counts', label: t('title') }}
      >
        <ReadFailed
          title={t('sheet.failed')}
          failure={firstFailure(sheet) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const { rows, bins, count } = sheet.data;
  // Most sheets have no serial numbers and carry none of the scanning; one that has some brings it
  // along, so that it is there for the first item and needs no signal between two.
  const serial = rows.some((row) => row.isSerialTracked)
    ? await import('../../../../../components/inventory/counts/serial-count')
    : undefined;
  return (
    <CountTasks entityId={entityId} countId={count.id} state={count.state}>
      <CountingScreen
        sheet={{ ...sheet.data, rows: shownRows(rows, askedBin) }}
        binChoices={countBins(rows)}
        shownBin={shownBin(rows, askedBin)}
        allBins={rows.length <= ALL_BINS_UP_TO}
        bins={bins}
        canReview={can('inventory.stock.adjust', 'entity')}
        serialForm={serial?.SerialCount}
        ended={<CountEnded count={count} />}
      />
    </CountTasks>
  );
}

/** What became of a count that is no longer counted. */
async function CountEnded({ count }: { count: Pick<StockCountDto, 'state' | 'cancelReason'> }) {
  const { state, cancelReason } = count;
  if (state === 'open' || state === 'counting') return null;
  const t = await getTranslations('inventory.counts.sheet.ended');
  return (
    <NoticeBand
      tone={state === 'cancelled' ? 'plain' : 'done'}
      title={t(state === 'cancelled' || state === 'posted' ? state : 'sent')}
      {...(cancelReason === null ? {} : { detail: cancelReason })}
    />
  );
}

/** The rows of the bin the screen shows, or every row when it shows every bin. */
function shownRows(
  rows: StockCountSheetRowDto[],
  askedBin: string | undefined,
): StockCountSheetRowDto[] {
  const bin = shownBin(rows, askedBin);
  return bin === null ? rows : rows.filter((r) => r.binId === bin);
}
