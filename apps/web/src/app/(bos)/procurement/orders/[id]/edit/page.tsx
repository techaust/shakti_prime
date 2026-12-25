import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { getPurchaseOrder } from '../../../../../../actions/purchase-orders';
import { ReadAgainLater } from '../../../../../../components/procurement/read-again-later';
import { OrderForm } from '../../../../../../components/procurement/order-form';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { addressId } from '../../../../../../screens/buying-list';
import { savedLine } from '../../../../../../screens/order-draft';
import { purchaseHref } from '../../../../../../screens/buying-links';
import { hasRates } from '../../../../../../screens/purchase-orders';
import { firstFailure } from '../../../../../../screens/result';
import { orderFormHubs, orderFormVendor } from '../../order-form-data';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('procurement'),
    (await getTranslations('procurement'))('orderForm.editTitle'),
  );
}

/**
 * A draft purchase order changed by a person who writes orders in its company; an old link to one that
 * can no longer be changed leads to the order.
 */
export default async function EditPurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { access } = await screenAccess(navRequires('procurement'));
  const id = addressId((await params).id);
  if (id === undefined) notFound();
  const result = await getPurchaseOrder({ purchaseOrderId: id });
  if (!result.ok && result.error === 'purchase_order_missing') notFound();
  if (!result.ok) {
    const [t, order] = await Promise.all([
      getTranslations('procurement.orderForm'),
      getTranslations('buying.order'),
    ]);
    return (
      <Page
        width="form"
        title={t('editTitle')}
        back={{ href: purchaseHref(id), label: order('title') }}
      >
        <ReadAgainLater
          title={order('failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const order = result.data;
  const entity = access.entities.find((e) => e.entityId === order.entityId);
  const grants = entity?.grants ?? [];
  if (!hasGrant(grants, 'procurement.po.write', 'entity')) notFound();
  // Approved by now, or to a vendor who was archived: the order's page says where it stands.
  if (order.state !== 'draft' || order.vendorArchived) redirect(purchaseHref(id));
  const [t, hubs, sheet] = await Promise.all([
    getTranslations('procurement.orderForm'),
    orderFormHubs(),
    orderFormVendor(order.vendorId),
  ]);
  const rates = new Map(hasRates(order) ? order.lines.map((l) => [l.id, l.unitRate]) : []);
  return (
    <DrawnFor>
      <OrderForm
        title={t('editHeading', { number: order.poNo })}
        description={t('editIntro', {
          company: entity?.entityName ?? '',
          vendor: order.vendorName,
        })}
        back={{ href: purchaseHref(order.id), label: order.poNo }}
        entityId={order.entityId}
        sheet={sheet}
        hubs={hubs}
        canRate={hasGrant(grants, 'procurement.rate.read', 'entity')}
        draft={{
          id: order.id,
          vendor: { id: order.vendorId, name: order.vendorName },
          hubId: order.deliverToWarehouseId,
          expectedAt: order.expectedAt,
          notes: order.notes,
          lines: order.lines.map((line) => savedLine(line, rates.get(line.id))),
        }}
      />
    </DrawnFor>
  );
}
