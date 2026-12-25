import type {
  ExportInventoryReportInput,
  InventoryReportExportDto,
  LibraryReport,
} from '@shakti/contracts';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listHubs } from '../../actions/inventory';
import {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../actions/inventory-reports';
import type { ActionResult } from '../../actions/result';
import type { ScreenAccess } from '../../screens/access';
import {
  BIN_KINDS,
  ITEM_CATEGORIES,
  PURCHASE_ORDER_REPORT_VIEWS,
  STOCK_REASONS,
} from '../../screens/contract-values';
import { companyParam } from '../../screens/customers';
import { formatDate } from '../../screens/format';
import { homeCompanies } from '../../screens/inventory-home';
import {
  cursorParam,
  reportFilters,
  reportHref,
  reportTable,
  type InventoryReport,
  type ReportFilters,
} from '../../screens/inventory-reports';
import {
  periodAsked,
  type Chosen,
  type PeriodAsked,
  type Query,
} from '../../screens/report-choices';
import { opensReport } from '../../screens/report-library';
import { InventoryReportDownload } from '../inventory/reports-download';
import { InventoryReportGrid } from '../inventory/reports-grid';
import { reportWords } from '../inventory/reports-words';
import type { ReportSelect } from './report-choices';
import { companySelect, daysOf, periodChoices, ReportAbout, ReportPage } from './report-page';
import { ReportNote, ReportOf } from './report-parts';

const LISTED_AS: Record<InventoryReport, LibraryReport> = {
  stock_on_hand: 'stock_on_hand',
  movements: 'movements',
  ageing: 'stock_ageing',
  backorders: 'backorders',
  purchase_orders: 'purchase_orders',
};

/** The report's page of rows, read under the person's grants. */
function read(
  chosen: ReportFilters,
  entityId: number,
  cursor: string | undefined,
): Promise<ActionResult<InventoryReportExportDto>> {
  const page = { entityId, limit: 50, ...(cursor === undefined ? {} : { cursor }) };
  switch (chosen.report) {
    case 'stock_on_hand':
      return readStockOnHand({ ...page, ...chosen.filters });
    case 'movements':
      return readMovements({ ...page, ...chosen.filters });
    case 'ageing':
      return readStockAgeing({ ...page, ...chosen.filters });
    case 'backorders':
      return readBackorders(page);
    case 'purchase_orders':
      return readPurchaseOrderReport({ ...page, ...chosen.filters });
  }
}

/** The choices of one stock report, each a list whose first line is every one of them. */
async function ownSelects(
  report: InventoryReport,
  hubs: readonly { id: string; name: string }[],
): Promise<ReportSelect[]> {
  const t = await getTranslations('inventoryReports');
  const catalogue = await getTranslations('catalogue');
  const inventory = await getTranslations('inventory');
  const from = (param: string, label: string, all: string, options: ReportSelect['options']) => ({
    param,
    label,
    options: [{ value: '', label: all }, ...options],
  });
  switch (report) {
    case 'stock_on_hand':
      return [
        from(
          'hubId',
          t('hub'),
          t('allHubs'),
          hubs.map((hub) => ({ value: hub.id, label: hub.name })),
        ),
        from(
          'category',
          t('category'),
          t('allCategories'),
          ITEM_CATEGORIES.map((value) => ({ value, label: catalogue(`categories.${value}`) })),
        ),
        from(
          'binKind',
          t('binKind'),
          t('allBinKinds'),
          BIN_KINDS.map((value) => ({ value, label: inventory(`binKinds.${value}`) })),
        ),
        from('belowReorder', t('which'), t('allItems'), [
          { value: '1', label: t('belowReorderOnly') },
        ]),
      ];
    case 'ageing':
      return [
        from('noMovement', t('which'), t('allItems'), [
          {
            value: '1',
            label: t('noMovementOnly', { days: WORKSHOP_DEFAULTS.stock.noMovementDays }),
          },
        ]),
      ];
    case 'movements':
      return [
        from(
          'reason',
          t('reason'),
          t('allReasons'),
          STOCK_REASONS.map((value) => ({ value, label: inventory(`reasons.${value}`) })),
        ),
      ];
    case 'purchase_orders':
      return [
        {
          param: 'view',
          label: t('view'),
          first: true,
          options: PURCHASE_ORDER_REPORT_VIEWS.map((value) => ({
            // Each vendor is what the report opens with.
            value: value === 'vendors' ? '' : value,
            label: t(`views.${value}`),
          })),
        },
      ];
    case 'backorders':
      return [];
  }
}

/**
 * One of the five stock reports (docs/runs/phase7/vs-insight.md point 8) with the page of the other
 * reports: one company where the person reads the stock, the report's own choices, its rows fifty at
 * a time, and the audited download for whoever may take one there. What each figure means is as it
 * was; values show only with their grant, since the read leaves them out otherwise.
 */
export async function StockReportPage({
  report,
  screen: { principal, access },
  mayExport,
  query,
}: {
  report: InventoryReport;
  screen: ScreenAccess;
  /** Whether the person may take a company's stock report away as a file. */
  mayExport: (entityId: number) => boolean;
  query: Query;
}) {
  if (!opensReport(principal.permissions, LISTED_AS[report])) notFound();
  const stockCompanies = homeCompanies(principal.entityIds, access.entities);
  const named = companyParam(query.company);
  const company = stockCompanies.find((c) => c.entityId === (named ?? stockCompanies[0]?.entityId));
  if (company === undefined) notFound();
  const { entityId } = company;
  const overDays =
    report === 'movements' || (report === 'purchase_orders' && readView(query) === 'vendors');
  const asked: PeriodAsked = overDays
    ? periodAsked(query)
    : { period: 'this_month', from: '', to: '' };
  const now = new Date();
  const days = daysOf(asked, now);
  // The report's own query reads its dates from the address; a choice of period becomes its days.
  const chosen = reportFilters(report, {
    ...query,
    from: overDays ? days?.from : undefined,
    to: overDays ? days?.to : undefined,
  });
  const companies = stockCompanies.map((c) => ({ value: String(c.entityId), label: c.name }));
  const t = await getTranslations('reportPages');
  const words = await reportWords();
  const old = await getTranslations('inventoryReports');
  const title = t(`library.reports.${LISTED_AS[report]}.name`);
  const hubs = report === 'stock_on_hand' ? await listHubs({}) : undefined;
  const selects = [
    ...(await companySelect({ companies })),
    ...(await ownSelects(
      report,
      hubs?.ok === true ? hubs.data.hubs.filter((hub) => hub.archivedAt === null) : [],
    )),
  ];
  const own: Chosen = Object.fromEntries(
    Object.entries(chosen.filters)
      .filter(([name]) => name !== 'from' && name !== 'to')
      .map(([name, value]) => [
        name,
        typeof value === 'string' ? (value === 'vendors' ? '' : value) : value ? '1' : '',
      ]),
  );
  const chosenNow: Chosen = {
    company: companies.length < 2 ? '' : String(entityId),
    ...own,
    ...(overDays ? { period: asked.period, from: asked.from, to: asked.to } : {}),
  };
  return (
    <ReportPage
      title={title}
      about={
        overDays ? (
          <ReportAbout company={company.name} days={days} />
        ) : (
          t('aboutNow', { company: company.name })
        )
      }
      {...(mayExport(entityId) && days !== undefined
        ? {
            download: (
              <InventoryReportDownload
                input={
                  {
                    report,
                    entityId,
                    filters: chosen.filters,
                  } as ExportInventoryReportInput
                }
                words={words}
                fileName={old('fileName', { report: title, date: formatDate(now) })}
                label={old('download')}
                done={old('downloaded')}
              />
            ),
          }
        : {})}
      choices={{
        path: reportHref(report, {}),
        chosen: chosenNow,
        selects,
        ...(overDays ? { period: await periodChoices({ asked, days, now }) } : {}),
      }}
      usable={days !== undefined}
    >
      <Rows
        report={report}
        chosen={chosen}
        entityId={entityId}
        cursor={cursorParam(query)}
        kept={chosenNow}
        filtered={Object.entries(own).some(([name, value]) => name !== 'view' && value !== '')}
        title={title}
      />
    </ReportPage>
  );
}

const readView = (query: Query) => {
  const filters = reportFilters('purchase_orders', query);
  return filters.report === 'purchase_orders' ? filters.filters.view : undefined;
};

const emptyOf = (chosen: ReportFilters) =>
  chosen.report === 'purchase_orders' ? chosen.filters.view : chosen.report;

/** The report's rows, fifty at a time: the next ones and the first ones keep what was chosen. */
async function Rows({
  report,
  chosen,
  entityId,
  cursor,
  kept,
  filtered,
  title,
}: {
  report: InventoryReport;
  chosen: ReportFilters;
  entityId: number;
  cursor: string | undefined;
  kept: Chosen;
  /** A list was narrowed: a hub, a kind, only some of the items. */
  filtered: boolean;
  title: string;
}) {
  const t = await getTranslations('inventoryReports');
  const home = await getTranslations('inventoryHome');
  const words = await reportWords();
  return (
    <ReportOf answer={await read(chosen, entityId, cursor)}>
      {(data) => {
        const next = 'nextCursor' in data ? data.nextCursor : null;
        return (
          <div className="flex min-w-0 flex-col gap-4">
            {'hiddenByCount' in data && data.hiddenByCount ? (
              <ReportNote>{home('hiddenByCount')}</ReportNote>
            ) : null}
            <InventoryReportGrid
              table={reportTable(data, words)}
              caption={title}
              // With nothing narrowed there are no filters to change, so it says what is not there.
              empty={filtered ? t('empty') : t(`emptyOf.${emptyOf(chosen)}`)}
            />
            {cursor === undefined && next === null ? null : (
              <nav aria-label={t('pages')} className="flex flex-wrap gap-2">
                {cursor === undefined ? null : (
                  <Button asChild variant="secondary">
                    <Link href={reportHref(report, kept)}>{t('firstPage')}</Link>
                  </Button>
                )}
                {next === null ? null : (
                  <Button asChild variant="secondary">
                    <Link href={reportHref(report, { ...kept, cursor: next })}>
                      {t('nextPage')}
                    </Link>
                  </Button>
                )}
              </nav>
            )}
          </div>
        );
      }}
    </ReportOf>
  );
}
