import { cn } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listDispatches, listLapsingDispatches } from '../../../../actions/dispatch';
import { DispatchList } from '../../../../components/dispatch/dispatch-list';
import { DispatchTable } from '../../../../components/dispatch/dispatch-table';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { DISPATCH_VIEWS, type DispatchView } from '../../../../screens/dispatch';
import { dispatchCompanies } from './companies';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('title'),
  );
}

const listHref = (entityId: number, view: DispatchView) =>
  `/inventory/dispatch?company=${String(entityId)}&view=${view}` as Route;

/**
 * Inventory › Dispatch (docs/03-roadmap-appendix/phase3.md §8.1): one company's dispatches by
 * section (to pick, ready, in transit, delivered today), the dispatches on the road whose e-way bill
 * lapses soon or has lapsed on top. The company is the one asked for with `?company=`, else the
 * first the person reads dispatches in; `view` is a section, to pick when not given. A dispatch is
 * made from its order's Dispatch tab.
 */
export default async function DispatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-dispatch'));
  const query = await searchParams;
  const companies = dispatchCompanies(principal, access.entities);
  const entityId = companyParam(query.company) ?? Number(Object.keys(companies)[0]);
  if (!(entityId in companies)) notFound();
  const asked = typeof query.view === 'string' ? query.view : 'to_pick';
  const view: DispatchView = (DISPATCH_VIEWS as readonly string[]).includes(asked)
    ? (asked as DispatchView)
    : 'to_pick';
  const t = await getTranslations('dispatch');
  const [page, lapsing] = await Promise.all([
    listDispatches({ entityId, view, limit: 50 }),
    listLapsingDispatches({ entityId }),
  ]);
  return (
    <Page title={t('title')} description={t('intro')}>
      {Object.keys(companies).length > 1 ? (
        <nav aria-label={t('companies')} className="flex flex-wrap gap-2">
          {Object.entries(companies).map(([id, name]) => (
            <Link
              key={id}
              href={listHref(Number(id), view)}
              aria-current={Number(id) === entityId ? 'page' : undefined}
              className={cn(
                'border-border rounded-md border px-3 py-1.5 text-sm',
                Number(id) === entityId && 'border-accent text-text font-medium',
              )}
            >
              {name}
            </Link>
          ))}
        </nav>
      ) : null}
      {lapsing.ok && lapsing.data.length > 0 ? (
        <section
          aria-labelledby="lapsing-heading"
          className="border-warning/40 bg-warning-soft flex flex-col gap-2 rounded-lg border p-4"
        >
          <h2 id="lapsing-heading" className="text-h3">
            {t('lapsing.heading')}
          </h2>
          <p className="text-sm">{t('lapsing.intro')}</p>
          <DispatchTable rows={lapsing.data} caption={t('lapsing.caption')} empty="" />
        </section>
      ) : null}
      <nav aria-label={t('sections')} className="border-border flex flex-wrap gap-1 border-b">
        {DISPATCH_VIEWS.map((v) => (
          <Link
            key={v}
            href={listHref(entityId, v)}
            aria-current={v === view ? 'page' : undefined}
            className={cn(
              'text-text-muted hover:text-text -mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 font-medium',
              v === view && 'border-accent text-text',
            )}
          >
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>
      {page.ok ? (
        <DispatchList
          key={`${String(entityId)}-${view}-${page.data.items.map((d) => d.id).join(',')}`}
          initial={page.data}
          entityId={entityId}
          view={view}
        >
          <DispatchTable
            rows={page.data.items}
            caption={t(`views.${view}`)}
            empty={t(`empty.${view}`)}
          />
        </DispatchList>
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
