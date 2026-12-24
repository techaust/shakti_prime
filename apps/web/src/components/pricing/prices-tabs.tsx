import { getTranslations } from 'next-intl/server';
import { kindHref, PRICE_LISTS, PRICES } from '../../screens/prices';
import { ViewTabs } from '../sales-lists/view-tabs';

/** The three views of Prices and items, each at an address of its own. */
export async function PricesTabs({ open }: { open: 'items' | 'kits' | 'lists' }) {
  const t = await getTranslations('priceMaster.views');
  return (
    <ViewTabs
      label={t('label')}
      open={open}
      views={[
        { id: 'items', name: t('items'), href: kindHref(PRICES, 'items') },
        { id: 'kits', name: t('kits'), href: kindHref(PRICES, 'kits') },
        { id: 'lists', name: t('lists'), href: PRICE_LISTS },
      ]}
    />
  );
}
