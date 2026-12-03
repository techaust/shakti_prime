import {
  hasGrant,
  type ExportInventoryReportInput,
  type InventoryReportExportDto,
} from '@shakti/contracts';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button, DateInput, Field, Select } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listHubs } from '../../../../../actions/inventory';
import {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../../../../actions/inventory-reports';
import type { ActionResult } from '../../../../../actions/result';
import { InventoryReportDownload } from '../../../../../components/inventory/reports-download';
import { InventoryReportGrid } from '../../../../../components/inventory/reports-grid';
import { reportWords } from '../../../../../components/inventory/reports-words';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import {
  BIN_KINDS,
  ITEM_CATEGORIES,
  PURCHASE_ORDER_REPORT_VIEWS,
  STOCK_REASONS,
} from '../../../../../screens/contract-values';
import { companyParam } from '../../../../../screens/customers';
import { formatDate } from '../../../../../screens/format';
import { homeCompanies } from '../../../../../screens/inventory-home';
import {
  cursorParam,
  reportFilters,
  reportHref,
  reportOfSlug,
  reportTable,
  type ReportFilters,
} from '../../../../../screens/inventory-reports';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ report: string }>;
}): Promise<Metadata> {
  const key = reportOfSlug((await params).report);
  if (key === undefined) return {};
  const t = await getTranslations('inventoryReports');
  return screenTitle(navRequires('inventory-home'), t(`entries.${key}.title`));
}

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

/**
 * One stock report (H4, `/inventory/reports/<report>`, docs/03-roadmap-appendix/phase3.md §8.2):
 * one company where the person reads stock, the report's filters as a form that reloads the
 * page, its rows fifty at a time (Next page and First page keep the filters), and, for a holder
 * of `reports.export` in the company, the audited Download file. Values show only with their
 * grant: the read leaves them out otherwise.
 */
export default async function InventoryReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-home'));
  const key = reportOfSlug((await params).report);
  if (key === undefined) notFound();
  const query = await searchParams;
  const companies = homeCompanies(principal.entityIds, access.entities);
  const asked = companyParam(query.company);
  const company = companies.find((c) => c.entityId === (asked ?? companies[0]?.entityId));
  if (company === undefined) notFound();
  const entityId = company.entityId;
  const chosen = reportFilters(key, query);
  const cursor = cursorParam(query);
  const t = await getTranslations('inventoryReports');
  const home = await getTranslations('inventoryHome');
  const catalogue = await getTranslations('catalogue');
  const inventory = await getTranslations('inventory');
  const days = WORKSHOP_DEFAULTS.stock.noMovementDays;
  const [answer, hubs, words] = await Promise.all([
    read(chosen, entityId, cursor),
    key === 'stock_on_hand' ? listHubs({}) : Promise.resolve(undefined),
    reportWords(),
  ]);
  const grants = access.entities.find((e) => e.entityId === entityId)?.grants ?? [];
  const canExport = hasGrant(grants, 'reports.export', 'entity');
  const title = t(`entries.${key}.title`);
  const filterQuery: Record<string, string> = {
    company: String(entityId),
    ...Object.fromEntries(
      Object.entries(chosen.filters).flatMap(([name, value]) =>
        typeof value === 'string' ? [[name, value]] : value === true ? [[name, '1']] : [],
      ),
    ),
  };
  const exportInput = {
    report: key,
    entityId,
    filters: chosen.filters,
  } as ExportInventoryReportInput;
  const data = answer.ok ? answer.data : undefined;
  const table = data === undefined ? undefined : reportTable(data, words);
  const period = data !== undefined && 'from' in data ? data : undefined;
  const nextCursor = data !== undefined && 'nextCursor' in data ? data.nextCursor : null;
  const hidden = data !== undefined && 'hiddenByCount' in data && data.hiddenByCount;
  const selected = (name: string) => {
    const value = query[name];
    return typeof value === 'string' ? value : '';
  };
  return (
    <Page
      title={title}
      description={t(`entries.${key}.line`)}
      actions={
        canExport && data !== undefined ? (
          <InventoryReportDownload
            input={exportInput}
            words={words}
            fileName={t('fileName', { report: title, date: formatDate(new Date()) })}
            label={t('download')}
            done={t('downloaded')}
          />
        ) : undefined
      }
    >
      <form method="get" aria-label={t('filters')} className="flex flex-col gap-3">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {companies.length > 1 ? (
            <Field id="report-company" label={t('company')}>
              <Select name="company" defaultValue={String(entityId)}>
                {companies.map((c) => (
                  <option key={c.entityId} value={c.entityId}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <input type="hidden" name="company" value={entityId} />
          )}
          {chosen.report === 'stock_on_hand' ? (
            <>
              <Field id="report-hub" label={t('hub')}>
                <Select name="hubId" defaultValue={chosen.filters.hubId ?? ''}>
                  <option value="">{t('allHubs')}</option>
                  {(hubs?.ok === true ? hubs.data.hubs : [])
                    .filter((h) => h.archivedAt === null)
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field id="report-category" label={t('category')}>
                <Select name="category" defaultValue={chosen.filters.category ?? ''}>
                  <option value="">{t('allCategories')}</option>
                  {ITEM_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {catalogue(`categories.${c}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="report-bin-kind" label={t('binKind')}>
                <Select name="binKind" defaultValue={chosen.filters.binKind ?? ''}>
                  <option value="">{t('allBinKinds')}</option>
                  {BIN_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {inventory(`binKinds.${k}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="report-which" label={t('which')}>
                <Select name="belowReorder" defaultValue={chosen.filters.belowReorder ? '1' : ''}>
                  <option value="">{t('allItems')}</option>
                  <option value="1">{t('belowReorderOnly')}</option>
                </Select>
              </Field>
            </>
          ) : null}
          {chosen.report === 'ageing' ? (
            <Field id="report-which" label={t('which')}>
              <Select name="noMovement" defaultValue={chosen.filters.noMovement ? '1' : ''}>
                <option value="">{t('allItems')}</option>
                <option value="1">{t('noMovementOnly', { days })}</option>
              </Select>
            </Field>
          ) : null}
          {chosen.report === 'purchase_orders' ? (
            <Field id="report-view" label={t('view')}>
              <Select name="view" defaultValue={chosen.filters.view}>
                {PURCHASE_ORDER_REPORT_VIEWS.map((v) => (
                  <option key={v} value={v}>
                    {t(`views.${v}`)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {chosen.report === 'movements' ||
          (chosen.report === 'purchase_orders' && chosen.filters.view === 'vendors') ? (
            <>
              <Field id="report-from" label={t('from')}>
                <DateInput name="from" defaultValue={period?.from ?? selected('from')} />
              </Field>
              <Field id="report-to" label={t('to')}>
                <DateInput name="to" defaultValue={period?.to ?? selected('to')} />
              </Field>
            </>
          ) : null}
          {chosen.report === 'movements' ? (
            <Field id="report-reason" label={t('reason')}>
              <Select name="reason" defaultValue={chosen.filters.reason ?? ''}>
                <option value="">{t('allReasons')}</option>
                {STOCK_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {inventory(`reasons.${r}`)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        <div>
          <Button type="submit">{t('apply')}</Button>
        </div>
      </form>
      {period === undefined ? null : (
        <p className="text-text-muted text-sm">
          {t('period', { from: formatDate(period.from), to: formatDate(period.to) })}
        </p>
      )}
      {hidden ? <p className="text-text-muted text-sm">{home('hiddenByCount')}</p> : null}
      {table === undefined ? (
        <FailureMessage failure={firstFailure(answer)} />
      ) : (
        <InventoryReportGrid table={table} caption={title} empty={t('empty')} />
      )}
      {cursor === undefined && nextCursor === null ? null : (
        <nav aria-label={t('pages')} className="flex flex-wrap gap-2">
          {cursor === undefined ? null : (
            <Button asChild variant="secondary">
              <Link href={reportHref(key, filterQuery)}>{t('firstPage')}</Link>
            </Button>
          )}
          {nextCursor === null ? null : (
            <Button asChild variant="secondary">
              <Link href={reportHref(key, { ...filterQuery, cursor: nextCursor }) as Route}>
                {t('nextPage')}
              </Link>
            </Button>
          )}
        </nav>
      )}
    </Page>
  );
}
