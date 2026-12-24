import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getReceiveGoods } from '../../../../../../actions/purchase-orders';
import { ReceiveScreen } from '../../../../../../components/procurement/receive-screen';
import { ReadAgain } from '../../../../../../components/procurement/read-again';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { addressId } from '../../../../../../screens/buying-list';
import { purchaseHref } from '../../../../../../screens/purchase-orders';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('procurement'),
    (await getTranslations('procurement'))('receive.title'),
  );
}

/**
 * Receive goods (docs/03-roadmap-appendix/phase3.md §7.2): for a holder of
 * `procurement.grn.write` in the order's company, against an order that has been sent.
 */
export default async function ReceiveGoodsPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await screenAccess(navRequires('procurement'));
  const id = addressId((await params).id);
  if (id === undefined) notFound();
  const result = await getReceiveGoods({ purchaseOrderId: id });
  if (!result.ok && result.error === 'purchase_order_missing') notFound();
  if (!result.ok) {
    const [t, order] = await Promise.all([
      getTranslations('procurement.receive'),
      getTranslations('buying.order'),
    ]);
    return (
      <Page
        width="form"
        title={t('title')}
        back={{ href: purchaseHref(id), label: order('title') }}
      >
        <ReadAgain
          title={order('failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const { order } = result.data;
  const grants = access.entities.find((e) => e.entityId === order.entityId)?.grants ?? [];
  if (
    !hasGrant(grants, 'procurement.grn.write', 'entity') ||
    (order.state !== 'sent' && order.state !== 'partially_received')
  ) {
    notFound();
  }
  return <ReceiveScreen data={result.data} />;
}
