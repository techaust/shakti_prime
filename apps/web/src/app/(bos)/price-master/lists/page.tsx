import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { readPriceLists } from '../../../../actions/pricing';
import { DraftBand, draftsWaiting } from '../../../../components/pricing/draft-band';
import { NewListButton } from '../../../../components/pricing/new-list';
import { PriceLists } from '../../../../components/pricing/price-lists';
import { PricesTabs } from '../../../../components/pricing/prices-tabs';
import { ListFailed } from '../../../../components/sales-lists/list-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenTitle } from '../../../../screens/access';
import { pricesAccess } from '../../../../screens/items-access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('priceMaster'))('views.lists'),
  );
}

/**
 * Prices and items, the price lists: the drafts first, then those to come, in use and ended. An
 * Executive starts one and approves it on its own page.
 */
export default async function PriceListsPage() {
  const { activeEntityId, companies, setsPrices, forEveryCompany } = await pricesAccess('/lists');
  const t = await getTranslations('priceMaster');
  const lists = await readPriceLists(
    activeEntityId === undefined ? {} : { entityId: activeEntityId },
  );
  const drafts = setsPrices && lists.ok ? draftsWaiting(lists.data.lists) : [];
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      primary={
        setsPrices && (
          <NewListButton
            companies={companies}
            forEveryCompany={forEveryCompany}
            quiet={drafts.length > 0}
          />
        )
      }
      tabs={<PricesTabs open="lists" />}
    >
      {!lists.ok ? (
        <ListFailed
          title={t('failed.lists')}
          detail={t('failed.detail')}
          failure={firstFailure(lists)}
        />
      ) : lists.data.lists.length === 0 ? (
        <EmptyState message={t(setsPrices ? 'listsPage.emptyStart' : 'listsPage.empty')} />
      ) : (
        <>
          <DraftBand drafts={drafts} companies={companies} />
          <PriceLists lists={lists.data.lists} companies={companies} />
          {lists.data.more ? <p className="text-text-muted">{t('listsPage.more')}</p> : null}
        </>
      )}
    </Page>
  );
}
