import type { OrderDispatchesDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { MakeDispatch } from '../orders/order-parts';
import { DispatchTable } from './dispatch-table';

/**
 * An order's Dispatch tab (docs/03-roadmap-appendix/phase3.md §8.1): its dispatches, and, for a
 * holder of `inventory.dispatch.write`, a dispatch made from each hub that holds its stock with no
 * dispatch of the order still to leave from it. A split order is several dispatches, one a hub.
 */
export async function OrderDispatches({
  entityId,
  salesOrderId,
  data,
  canDispatch,
}: {
  entityId: number;
  salesOrderId: string;
  data: OrderDispatchesDto;
  canDispatch: boolean;
}) {
  const t = await getTranslations('dispatch.order');
  return (
    <section aria-labelledby="order-dispatches" className="flex flex-col gap-3">
      <h2 id="order-dispatches" className="text-h3">
        {t('heading')}
      </h2>
      <DispatchTable rows={data.dispatches} caption={t('caption')} empty={t('none')} />
      {canDispatch && data.hubs.length > 0 ? (
        <MakeDispatch entityId={entityId} salesOrderId={salesOrderId} hubs={data.hubs} />
      ) : null}
    </section>
  );
}
