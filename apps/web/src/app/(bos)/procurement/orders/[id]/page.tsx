import { hasGrant } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { ChangeIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readPurchaseArrivals } from '../../../../../actions/buying';
import { getVendor } from '../../../../../actions/procurement';
import { getPurchaseOrder } from '../../../../../actions/purchase-orders';
import { listReceiptsToPutAway } from '../../../../../actions/stock-work';
import { ReceiptsToPutAway } from '../../../../../components/inventory/receipts-to-put-away';
import { ReadAgain } from '../../../../../components/procurement/read-again';
import {
  OrderBadge,
  OrderBand,
  ratesMissing,
} from '../../../../../components/procurement/order-band';
import { OrderSheet } from '../../../../../components/procurement/order-sheet';
import {
  OrderMore,
  OrderPlace,
  OrderTasks,
  PdfButton,
  type OrderMoreItem,
} from '../../../../../components/procurement/order-tasks';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { addressId, buyingAddress } from '../../../../../screens/buying-list';
import { istToday } from '../../../../../screens/ist';
import { purchaseHref } from '../../../../../screens/buying-links';
import { approvalNotes, hasRates, orderActions } from '../../../../../screens/purchase-orders';
import { firstFailure } from '../../../../../screens/result';
import { supplierReturnHref } from '../../../../../screens/returns';
import { orderCompanies } from '../../companies';

export const dynamic = 'force-dynamic';

const LIST = '/procurement/orders';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('procurement'), (await getTranslations('buying.order'))('title'));
}

/**
 * A purchase order (docs/03-roadmap-appendix/phase3.md §7.2): whom it goes to, the one thing it
 * waits for with its button, its lines, what came in, where it goes and whom to call. Its rates and
 * totals come only to a holder of `procurement.rate.read`. The address names no company; an order
 * the person may not read shows the not-found screen. `?ask=send` opens the question a button of the
 * list asked for.
 */
export default async function PurchaseOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('procurement'));
  const id = addressId((await params).id);
  if (id === undefined) notFound();
  const [t, putAway, result, arrivals, query] = await Promise.all([
    getTranslations('buying'),
    getTranslations('putAway'),
    getPurchaseOrder({ purchaseOrderId: id }),
    readPurchaseArrivals({ purchaseOrderId: id }),
    searchParams,
  ]);
  if (!result.ok && result.error === 'purchase_order_missing') notFound();
  if (!result.ok) {
    return (
      <Page title={t('order.title')} back={{ href: LIST, label: t('work.title') }}>
        <ReadAgain
          title={t('order.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const order = result.data;
  // The company's own grants decide what the page offers in it.
  const grants =
    access.entities.find((e) => e.entityId === order.entityId)?.grants ?? principal.permissions;
  const powers = {
    canWrite: hasGrant(grants, 'procurement.po.write', 'entity'),
    canApprove:
      hasGrant(grants, 'procurement.po.approve', 'entity') &&
      hasGrant(grants, 'procurement.rate.read', 'entity'),
    canReceive: hasGrant(grants, 'procurement.grn.write', 'entity'),
    readsRates: hasGrant(grants, 'procurement.rate.read', 'entity'),
  };
  // What keeps the person from approving arrives only for a reader of rates.
  const holds = hasRates(order) ? order.approvalHolds : undefined;
  const allowed = orderActions(order.state, powers, order.approvedAt, holds, order.vendorArchived);
  // The vendor's people with an email address, for Send by email.
  const vendor = allowed.send ? await getVendor({ vendorId: order.vendorId }) : undefined;
  const emails = vendor?.ok
    ? vendor.data.contacts.flatMap((c) =>
        c.email === null ? [] : [{ id: c.id, name: c.name, email: c.email }],
      )
    : [];
  const today = istToday(new Date());
  const receipts = powers.canReceive && arrivals.ok ? arrivals.data.receipts : [];
  const inStock = receipts.filter((receipt) => receipt.state === 'posted');
  // W8: what came in and still stands in receiving, where no order can have it.
  const cameIn = arrivals.ok && arrivals.data.receipts.some((r) => r.state === 'posted');
  const toPutAway =
    cameIn && hasGrant(grants, 'inventory.stock.read', 'entity')
      ? await listReceiptsToPutAway({ entityId: order.entityId, purchaseOrderId: order.id })
      : undefined;
  // With no rates yet the band itself leads to the draft.
  const changes = allowed.edit && !ratesMissing(order);

  const more: OrderMoreItem[] = [
    ...(allowed.send && emails.length > 0
      ? [{ id: 'sent', label: t('order.more.markSent'), task: { do: 'sent' as const } }]
      : []),
    // R2: goods sent back to the supplier from the receipt they came with, on its own screen.
    ...inStock.map((receipt) => ({
      id: `return-${receipt.id}`,
      label: t('order.more.return', { number: receipt.grnNo }),
      href: supplierReturnHref(order.entityId, receipt.id),
    })),
    ...(allowed.close
      ? [{ id: 'close', label: t('order.more.close'), task: { do: 'close' as const } }]
      : []),
    ...inStock.map((receipt) => ({
      id: `reverse-${receipt.id}`,
      label: t('order.more.reverse', { number: receipt.grnNo }),
      serious: true,
      task: { do: 'reverse' as const, receiptId: receipt.id, grnNo: receipt.grnNo },
    })),
    ...(allowed.cancel
      ? [
          {
            id: 'cancel',
            label: t('order.more.cancel'),
            serious: true,
            task: { do: 'cancel' as const },
          },
        ]
      : []),
  ];
  const tab =
    order.state === 'sent' || order.state === 'partially_received'
      ? { view: 'due' }
      : order.state === 'received' || order.state === 'closed'
        ? { view: 'received' }
        : order.state === 'cancelled'
          ? { view: 'received', cancelled: '1' }
          : { view: 'attention' };
  const company = orderCompanies(principal, access.entities)[order.entityId];

  return (
    <OrderTasks
      order={{
        id: order.id,
        poNo: order.poNo,
        vendorName: order.vendorName,
        updatedAt: order.updatedAt,
      }}
      emailContacts={emails}
      start={
        query.ask === 'send' && allowed.send ? (emails.length > 0 ? 'email' : 'sent') : undefined
      }
    >
      <Page
        title={order.vendorName}
        badge={<OrderBadge order={order} today={today} />}
        description={
          company === undefined
            ? t('order.number', { number: order.poNo })
            : t('order.numberIn', { number: order.poNo, company })
        }
        back={{ href: buyingAddress(LIST, tab), label: t('work.title') }}
        {...(changes
          ? {
              secondary: (
                <Button asChild variant="secondary">
                  <Link href={purchaseHref(order.id, 'edit')}>
                    <ChangeIcon aria-hidden />
                    {t('order.change')}
                  </Link>
                </Button>
              ),
            }
          : allowed.pdf
            ? { secondary: <PdfButton>{t('order.pdf')}</PdfButton> }
            : {})}
        {...(more.length === 0
          ? {}
          : {
              more: (
                <OrderMore label={t('order.more.label', { number: order.poNo })} items={more} />
              ),
            })}
      >
        <OrderPlace label={t('order.place', { number: order.poNo })}>
          <OrderBand
            order={order}
            allowed={allowed}
            notes={approvalNotes(order.state, powers, holds)}
            emails={emails.length > 0}
            today={today}
          />
        </OrderPlace>
        {toPutAway === undefined ? null : toPutAway.ok ? (
          <ReceiptsToPutAway
            receipts={toPutAway.data.receipts}
            more={toPutAway.data.more}
            canMove={hasGrant(grants, 'inventory.stock.move', 'entity')}
          />
        ) : (
          <ReadAgain
            title={putAway('failed')}
            failure={firstFailure(toPutAway) ?? { error: 'internal', attempt: 0 }}
          />
        )}
        <OrderSheet order={order} arrivals={arrivals.ok ? arrivals.data : undefined}>
          {arrivals.ok ? null : (
            <ReadAgain
              title={t('order.arrivals.failed')}
              failure={firstFailure(arrivals) ?? { error: 'internal', attempt: 0 }}
            />
          )}
        </OrderSheet>
      </Page>
    </OrderTasks>
  );
}
