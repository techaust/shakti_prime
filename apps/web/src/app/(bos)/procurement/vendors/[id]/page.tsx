import { executeQuery, requestCoversAllCompanies, UPLOAD_LIMITS } from '@shakti/domain';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listPurchaseWork, readPurchaseOrderWorth } from '../../../../../actions/buying';
import { getVendor } from '../../../../../actions/procurement';
import { ReadAgain } from '../../../../../components/procurement/read-again';
import {
  NewOrderButton,
  VendorArchived,
  VendorOrders,
  VendorPeople,
  VendorSupplies,
  VendorTerms,
} from '../../../../../components/procurement/vendor-page';
import {
  VendorMore,
  VendorTaskButton,
  VendorTasks,
  type VendorMoreItem,
} from '../../../../../components/procurement/vendor-tasks';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { addressId, buyingAddress } from '../../../../../screens/buying-list';
import { formatDate } from '../../../../../screens/format';
import { VENDORS_PATH } from '../../../../../screens/buying-links';
import { firstFailure } from '../../../../../screens/result';
import { endedRows, suppliedRows } from '../../../../../screens/vendor-supplies';
import { orderCompanies, quoteCompanies } from '../../companies';

export const dynamic = 'force-dynamic';

/** As many open orders as the page shows; the list of orders has the rest. */
const ORDERS_SHOWN = 10;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('procurement'), (await getTranslations('buying.vendor'))('title'));
}

/** A supplier quote's document limits, from `UPLOAD_LIMITS`. */
function quoteDocumentLimit() {
  const found = UPLOAD_LIMITS.vendor_quote;
  if (found === undefined) throw new Error('no upload limits for vendor_quote');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

/**
 * A vendor (docs/03-roadmap-appendix/phase3.md §6.3): the orders open with it, what it supplies,
 * whom to call and its terms. The vendors are the group's, so the address names no company; the
 * orders are those of the companies of the top bar. The rates come only to a holder of
 * `procurement.rate.read`, who is also told when one has ended; for anyone else nothing says that
 * there is more.
 */
export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access, can } = await screenAccess(navRequires('procurement'));
  const id = addressId((await params).id);
  if (id === undefined) notFound();
  const companies = orderCompanies(principal, access.entities);
  const several = Object.keys(companies).length > 1;
  const [t, words, result, work] = await Promise.all([
    getTranslations('buying'),
    getTranslations('procurement'),
    getVendor({ vendorId: id }),
    Object.keys(companies).length === 0
      ? undefined
      : listPurchaseWork({ view: 'open', vendorId: id, limit: ORDERS_SHOWN }),
  ]);
  const back = { href: VENDORS_PATH, label: t('vendors.title') };
  if (!result.ok && result.error === 'vendor_missing') notFound();
  if (!result.ok) {
    return (
      <Page title={t('vendor.title')} back={back}>
        <ReadAgain
          title={t('vendor.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const { vendor, contacts, items, takenOffByUndo } = result.data;
  // The quotes arrive only for a reader of rates.
  const quotes = 'quotes' in result.data ? result.data.quotes : undefined;
  const writes = vendor.isActive && can('procurement.po.write', 'entity');
  // Off the list by the undo of an import, which a later file may reverse until a person says no.
  const mayKeep = takenOffByUndo && can('procurement.po.write', 'entity');
  const coversGroup =
    quotes !== undefined && writes
      ? await executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
          name: 'procurement.vendors.coversAll',
        })
      : false;
  const quoteFor =
    quotes !== undefined && writes
      ? quoteCompanies(principal, access.entities, coversGroup, words('wholeGroup'))
      : [];
  const rights = { writes, quotes: quoteFor.length > 0 };

  const orders = work?.ok ? work.data.items : [];
  const totals =
    can('procurement.rate.read', 'entity') && orders.length > 0
      ? await readPurchaseOrderWorth({ purchaseOrderIds: orders.map((order) => order.id) })
      : undefined;
  const worth = totals?.ok ? new Map(totals.data.items.map((item) => [item.id, item])) : undefined;

  const { rows, earlier } = suppliedRows(items, quotes ?? []);
  const ended = rights.quotes ? endedRows(rows) : [];
  const [first] = ended;
  const person = contacts[0]?.name;
  const names = Object.fromEntries(access.entities.map((e) => [e.entityId, e.entityName]));
  const quotedTo = (entityId: number | null) =>
    entityId === null
      ? several
        ? t('vendor.supplies.forAll')
        : undefined
      : several
        ? (names[entityId] ?? t('vendor.supplies.forOne'))
        : undefined;
  const supplier = vendor.kind === 'supplier';
  const { city } = vendor.address;

  const more: VendorMoreItem[] = [
    ...(writes
      ? [
          { id: 'details', label: t('vendor.more.details'), task: { do: 'details' as const } },
          { id: 'people', label: t('vendor.more.people'), task: { do: 'people' as const } },
          ...(supplier
            ? []
            : [
                {
                  id: 'order',
                  label: t('vendor.newOrder'),
                  href: `/procurement/orders/new?vendor=${vendor.id}`,
                },
              ]),
          {
            id: 'archive',
            label: t('vendor.more.archive'),
            serious: true,
            task: { do: 'archive' as const },
          },
        ]
      : []),
  ];
  const kind = supplier ? 'supplier' : 'contractor';

  return (
    <VendorTasks
      vendor={vendor}
      contacts={contacts}
      items={items}
      quoteCompanies={quoteFor}
      uploadLimit={quoteDocumentLimit()}
      openOrders={{
        numbers: orders.map((order) => order.poNo),
        more: work?.ok === true && work.data.nextCursor !== null,
      }}
    >
      <Page
        title={vendor.name}
        back={back}
        description={city === undefined ? t(`vendor.${kind}`) : t(`vendor.${kind}In`, { city })}
        {...(rights.quotes
          ? {
              secondary: (
                <VendorTaskButton task={{ do: 'quote' }}>{t('vendor.addQuote')}</VendorTaskButton>
              ),
            }
          : {})}
        {...(writes && supplier
          ? {
              primary: <NewOrderButton vendorId={vendor.id}>{t('vendor.newOrder')}</NewOrderButton>,
            }
          : {})}
        {...(more.length === 0
          ? {}
          : {
              more: (
                <VendorMore label={t('vendor.more.label', { name: vendor.name })} items={more} />
              ),
            })}
      >
        {vendor.isActive ? null : <VendorArchived mayKeep={mayKeep} />}
        {first?.quote === undefined ? null : (
          <WaitBand
            tone="you"
            title={t('vendor.ended.title', { count: ended.length })}
            detail={t(person === undefined ? 'vendor.ended.note' : 'vendor.ended.noteAsk', {
              item: first.name,
              date: formatDate(first.quote.validUntil),
              count: ended.length,
              person: person ?? '',
            })}
            action={
              <VendorTaskButton
                task={{ do: 'quote', ...(ended.length === 1 ? { itemId: first.itemId } : {}) }}
              >
                {t('vendor.ended.add')}
              </VendorTaskButton>
            }
          />
        )}
        <div className="@container min-w-0">
          <div className="grid min-w-0 gap-x-9 gap-y-8 @3xl:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-8">
              {work === undefined ? null : work.ok ? (
                <VendorOrders
                  rows={orders}
                  worth={worth}
                  companies={several ? companies : undefined}
                  more={work.data.nextCursor !== null}
                  all={buyingAddress('/procurement/orders', {
                    view: work.data.nextCursor === null ? 'received' : 'open',
                    vendor: vendor.id,
                  })}
                />
              ) : (
                <ReadAgain
                  title={t('vendor.orders.failed')}
                  failure={firstFailure(work) ?? { error: 'internal', attempt: 0 }}
                />
              )}
              <VendorSupplies
                rows={rows}
                earlier={earlier}
                rates={quotes !== undefined}
                rights={rights}
                quotedTo={quotedTo}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-8">
              <VendorPeople contacts={contacts} rights={rights} />
              <VendorTerms vendor={vendor} />
            </div>
          </div>
        </div>
      </Page>
    </VendorTasks>
  );
}
