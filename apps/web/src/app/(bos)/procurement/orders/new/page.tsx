import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { OrderForm } from '../../../../../components/procurement/order-form';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { addressId } from '../../../../../screens/buying-list';
import { companyParam } from '../../../../../screens/customers';
import { PURCHASES_PATH } from '../../../../../screens/buying-links';
import { orderWriterCompanies, startCompany } from '../../companies';
import { orderFormHubs, orderFormVendor } from '../order-form-data';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('procurement'),
    (await getTranslations('procurement'))('orderForm.createTitle'),
  );
}

/**
 * A new purchase order of a company the person writes orders in (`procurement.po.write`). With one
 * company in the top bar the order is that company's; with several, the form asks for it, starting
 * with the one `?company=` names. `?vendor=` and `?item=` start it with a vendor and with an item
 * that vendor supplies.
 */
export default async function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('procurement'));
  const query = await searchParams;
  const writable = orderWriterCompanies(principal, access.entities);
  const entityId = startCompany(writable, companyParam(query.company));
  if (entityId === null) notFound();
  const company = writable.find((c) => c.id === entityId);
  const [t, work, hubs, sheet] = await Promise.all([
    getTranslations('procurement.orderForm'),
    getTranslations('buying.work'),
    orderFormHubs(),
    orderFormVendor(addressId(query.vendor)),
  ]);
  return (
    <DrawnFor>
      <OrderForm
        title={t('createTitle')}
        description={
          writable.length === 1 && company !== undefined
            ? t('createIntro', { company: company.name })
            : undefined
        }
        back={{ href: PURCHASES_PATH, label: work('title') }}
        entityId={entityId}
        companies={writable.length > 1 ? writable : undefined}
        sheet={sheet?.vendor.isActive === true ? sheet : undefined}
        itemId={addressId(query.item)}
        hubs={hubs}
        canRate={company?.canRate ?? false}
      />
    </DrawnFor>
  );
}
