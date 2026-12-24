import { cn } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listReturns } from '../../../../actions/returns';
import { ReturnList } from '../../../../components/returns/return-list';
import { ReturnTable } from '../../../../components/returns/return-table';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { RETURN_VIEWS, type ReturnView } from '../../../../screens/returns';
import { stockCompanies } from './companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('inventory-returns'), (await getTranslations('returns'))('title'));
}

const KINDS = ['all', 'customer', 'supplier'] as const;
type KindFilter = (typeof KINDS)[number];

const listHref = (entityId: number, view: ReturnView, kind: KindFilter) =>
  `/inventory/returns?company=${String(entityId)}&view=${view}${kind === 'all' ? '' : `&kind=${kind}`}` as Route;

/**
 * Inventory › Returns (docs/03-roadmap-appendix/phase3.md §9.1): one company's returns by section
 * (open, done, cancelled) and kind (from customers, to suppliers). A customer return is recorded
 * from a delivered dispatch's sheet or the order's Dispatch section, a supplier return from a
 * receipt in Procurement › Receipts.
 */
export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const entityId = companyParam(query.company) ?? Number(Object.keys(companies)[0]);
  if (!(entityId in companies)) notFound();
  const askedView = typeof query.view === 'string' ? query.view : 'open';
  const view: ReturnView = (RETURN_VIEWS as readonly string[]).includes(askedView)
    ? (askedView as ReturnView)
    : 'open';
  const askedKind = typeof query.kind === 'string' ? query.kind : 'all';
  const kind: KindFilter = (KINDS as readonly string[]).includes(askedKind)
    ? (askedKind as KindFilter)
    : 'all';
  const t = await getTranslations('returns');
  const page = await listReturns({
    entityId,
    view,
    ...(kind === 'all' ? {} : { kind }),
    limit: 50,
  });
  const tab = (active: boolean) =>
    cn(
      'text-text-muted hover:text-text -mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 font-medium',
      active && 'border-accent text-text',
    );
  return (
    <Page title={t('title')} description={t('intro')}>
      {Object.keys(companies).length > 1 ? (
        <nav aria-label={t('companies')} className="flex flex-wrap gap-2">
          {Object.entries(companies).map(([id, name]) => (
            <Link
              key={id}
              href={listHref(Number(id), view, kind)}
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
      <nav aria-label={t('sections')} className="border-border flex flex-wrap gap-1 border-b">
        {RETURN_VIEWS.map((v) => (
          <Link
            key={v}
            href={listHref(entityId, v, kind)}
            aria-current={v === view ? 'page' : undefined}
            className={tab(v === view)}
          >
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>
      <nav aria-label={t('kindFilter')} className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Link
            key={k}
            href={listHref(entityId, view, k)}
            aria-current={k === kind ? 'page' : undefined}
            className={cn(
              'border-border rounded-md border px-3 py-1.5 text-sm',
              k === kind && 'border-accent text-text font-medium',
            )}
          >
            {t(`kindFilters.${k}`)}
          </Link>
        ))}
      </nav>
      {page.ok ? (
        <ReturnList
          key={`${String(entityId)}-${view}-${kind}-${page.data.items.map((r) => r.id).join(',')}`}
          initial={page.data}
          entityId={entityId}
          view={view}
          kind={kind === 'all' ? undefined : kind}
        >
          <ReturnTable
            rows={page.data.items}
            caption={t(`views.${view}`)}
            empty={t(`empty.${view}`)}
          />
        </ReturnList>
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
