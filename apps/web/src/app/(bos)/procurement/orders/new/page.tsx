import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { OrderForm } from '../../../../../components/procurement/order-form';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { orderWriterCompanies, startCompany } from '../../companies';
import { orderFormChoices } from '../order-form-data';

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
 * with the one `?company=` names and with none when it names none.
 */
export default async function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('procurement'));
  const query = await searchParams;
  const writable = orderWriterCompanies(principal, access.entities);
  const entityId = startCompany(writable, companyParam(query.company));
  if (entityId === null) notFound();
  const company = writable.find((c) => c.id === entityId);
  const t = await getTranslations('procurement.orderForm');
  const { vendors, hubs } = await orderFormChoices();
  return (
    <Page
      title={t('createTitle')}
      description={
        activeEntityId === undefined
          ? t('createIntroAll')
          : t('createIntro', { company: company?.name ?? '' })
      }
    >
      <OrderForm
        {...(entityId === undefined ? {} : { entityId })}
        {...(activeEntityId === undefined ? { companies: writable } : {})}
        vendors={vendors}
        hubs={hubs}
        canRate={company?.canRate ?? false}
      />
    </Page>
  );
}
