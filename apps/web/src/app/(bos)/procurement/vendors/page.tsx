import { VENDOR_WORK_VIEWS, type ItemCategory, type VendorWorkView } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { listVendorWork, readVendorTabs } from '../../../../actions/buying';
import { AddVendorButton } from '../../../../components/procurement/add-vendor';
import { MoreRows } from '../../../../components/procurement/more-rows';
import { ReadAgain } from '../../../../components/procurement/read-again';
import { VendorList } from '../../../../components/procurement/vendor-list';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { PageMore } from '../../../../components/shell/page-more';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import {
  addressId,
  addressValue,
  buyingAddress,
  countOnTab,
  readSteps,
  stepsAsked,
} from '../../../../screens/buying-list';
import { ITEM_CATEGORIES } from '../../../../screens/contract-values';
import { VENDORS_PATH, vendorHref } from '../../../../screens/buying-links';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('procurement'),
    (await getTranslations('buying.vendors'))('title'),
  );
}

const oneOf = <T extends string>(list: readonly T[], value: string | undefined): T | undefined =>
  list.find((one) => one === value);

/**
 * Buying › Vendors (docs/03-roadmap-appendix/phase3.md §6.3): the group's vendors, whom to call at
 * each and what is open with them. Whoever reads stock or writes purchase orders opens it; adding
 * one needs `procurement.po.write`, and comparing quotes `procurement.rate.read`, as the commands
 * and queries check again. `?vendor=`, the address a vendor had before it had a page, leads there.
 */
export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { can } = await screenAccess(navRequires('procurement'));
  const query = await searchParams;
  const vendor = addressId(query.vendor);
  if (vendor !== undefined) redirect(vendorHref(vendor));

  const view = oneOf(VENDOR_WORK_VIEWS, addressValue(query.view)) ?? 'suppliers';
  const category =
    view === 'contractors' ? undefined : oneOf(ITEM_CATEGORIES, addressValue(query.kind));
  const q = addressValue(query.q)?.slice(0, 80);
  const steps = stepsAsked(query.show);
  const read = (
    what: { view: VendorWorkView; category?: ItemCategory },
    page: { limit: number; cursor?: string },
  ) => listVendorWork({ ...what, ...(q === undefined ? {} : { search: q }), ...page });

  const [t, kinds, tabs, list] = await Promise.all([
    getTranslations('buying.vendors'),
    getTranslations('procurement.categories'),
    readVendorTabs(),
    readSteps(steps, (page) =>
      read({ view, ...(category === undefined ? {} : { category }) }, page),
    ),
  ]);
  const rows = list.ok ? list.data.items : [];
  const failure = firstFailure(list);
  const add = can('procurement.po.write', 'entity') ? (
    <AddVendorButton kind={view === 'contractors' ? 'contractor' : 'supplier'} label={t('add')} />
  ) : undefined;
  const tabHref = (tab: VendorWorkView) =>
    buyingAddress(VENDORS_PATH, { view: tab === 'suppliers' ? undefined : tab, q }) as Route;
  const kept = { view: view === 'suppliers' ? undefined : view, kind: category, q };

  return (
    <Page
      title={t('title')}
      description={t('intro')}
      {...(add === undefined ? {} : { primary: add })}
      {...(can('procurement.rate.read', 'entity')
        ? {
            more: (
              <PageMore
                label={t('more')}
                items={[{ id: 'compare', label: t('compare'), href: '/procurement/compare' }]}
              />
            ),
          }
        : {})}
      tabs={
        <PageTabs label={t('views')}>
          {VENDOR_WORK_VIEWS.map((tab) => {
            const count = countOnTab(tabs.ok ? tabs.data[tab] : undefined);
            return (
              <PageTab
                key={tab}
                asChild
                current={tab === view}
                {...(count === undefined ? {} : { count })}
              >
                <Link href={tabHref(tab)}>{t(`tabs.${tab}`)}</Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.search'), least: 1 }}
        startsOver={['show']}
        filters={
          view === 'contractors'
            ? []
            : [
                {
                  param: 'kind',
                  label: t('filters.kind'),
                  all: t('filters.anyKind'),
                  options: ITEM_CATEGORIES.map((value) => ({ value, label: kinds(value) })),
                },
              ]
        }
      />
      {failure === undefined ? null : <ReadAgain title={t('failed')} failure={failure} />}
      {rows.length > 0 ? <VendorList rows={rows} view={view} /> : null}
      {list.ok && list.data.nextCursor !== null ? (
        <MoreRows steps={steps} href={buyingAddress(VENDORS_PATH, { ...kept, show: steps + 1 })} />
      ) : null}
      {list.ok && rows.length === 0 ? (
        <Nothing
          view={view}
          q={q}
          narrowed={category !== undefined}
          elsewhere={
            q === undefined
              ? []
              : (
                  await Promise.all(
                    VENDOR_WORK_VIEWS.filter((tab) => tab !== view).map(async (tab) => {
                      const found = await read({ view: tab }, { limit: 1 });
                      return found.ok && found.data.items.length > 0
                        ? [{ tab, href: tabHref(tab) }]
                        : [];
                    }),
                  )
                ).flat()
          }
        />
      ) : null}
    </Page>
  );
}

/** An empty tab says why it is, and what comes next. */
async function Nothing({
  view,
  q,
  narrowed,
  elsewhere,
}: {
  view: VendorWorkView;
  q: string | undefined;
  narrowed: boolean;
  elsewhere: readonly { tab: VendorWorkView; href: Route }[];
}) {
  const t = await getTranslations('buying.vendors');
  if (q === undefined && !narrowed) {
    return <EmptyState title={t(`empty.${view}.title`)} message={t(`empty.${view}.note`)} />;
  }
  const [other] = elsewhere;
  const all = buyingAddress(VENDORS_PATH, { view: view === 'suppliers' ? undefined : view });
  return (
    <EmptyState
      title={
        q === undefined
          ? t('empty.noMatch')
          : t('empty.notFound', { text: q, tab: t(`tabs.${view}`) })
      }
      message={
        other !== undefined
          ? t('empty.elsewhere', { tab: t(`tabs.${other.tab}`) })
          : q === undefined
            ? t('empty.noMatchNote')
            : t('empty.notFoundNote')
      }
      action={
        <Button asChild variant="secondary">
          <Link href={other?.href ?? all}>
            {other === undefined ? t('empty.showAll') : t('empty.openTab')}
          </Link>
        </Button>
      }
    />
  );
}
