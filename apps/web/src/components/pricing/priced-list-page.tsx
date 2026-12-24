import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listPricedItems, listPricedKits, readPriceLists } from '../../actions/pricing';
import { ITEM_CATEGORIES, SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { pricesAccess } from '../../screens/items-access';
import { newHref, PRICES, pricedFilters, type CatalogueKind } from '../../screens/prices';
import { firstFailure } from '../../screens/result';
import type { AddressParams } from '../../screens/sales-lists';
import { GroupNote } from '../catalogue/group-note';
import { ListFailed } from '../sales-lists/list-failed';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { DraftBand, draftsWaiting } from './draft-band';
import { PricesMore } from './new-list';
import { PricedItems } from './priced-items';
import { PricedKits } from './priced-kits';
import { PricesTabs } from './prices-tabs';

const PAGE_SIZE = 50;

/**
 * Prices and items (docs/01-blueprint.md §8.3): what every item or kit costs on each
 * price list today and whether it is there. Selling prices only: nothing here reads a cost. The
 * search and the filters stand in the address.
 */
export async function PricedListPage({
  kind,
  searchParams,
}: {
  kind: CatalogueKind;
  searchParams: Promise<AddressParams>;
}) {
  const params = await searchParams;
  const { can, activeEntityId, companies, setsPrices, forEveryCompany, write } = await pricesAccess(
    kind === 'items' ? '' : '/kits',
    params,
  );
  const t = await getTranslations('priceMaster');
  const words = await getTranslations('catalogue');
  const { category, ...filters } = pricedFilters(params);
  const asked = {
    ...filters,
    limit: PAGE_SIZE,
    ...(activeEntityId === undefined ? {} : { entityId: activeEntityId }),
  };
  const itemsAsked = { ...asked, ...(category === undefined ? {} : { category }) };
  const [page, lists] = await Promise.all([
    kind === 'items'
      ? listPricedItems(itemsAsked).then((answer) => ({ kind, answer }))
      : listPricedKits(asked).then((answer) => ({ kind, answer })),
    setsPrices
      ? readPriceLists(activeEntityId === undefined ? {} : { entityId: activeEntityId })
      : undefined,
  ]);
  const drafts = lists?.ok === true ? draftsWaiting(lists.data.lists) : [];
  const own = page.answer.ok ? page.answer.data.ownListEntityIds : [];
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      primary={
        write === 'now' && (
          // While a list waits for this person, Review the list is what the page asks of them.
          <Button asChild variant={drafts.length === 0 ? 'primary' : 'secondary'}>
            <Link href={newHref(PRICES, kind)}>
              <AddIcon aria-hidden />
              {words(kind === 'items' ? 'addItem' : 'addKit')}
            </Link>
          </Button>
        )
      }
      more={
        <PricesMore
          newList={setsPrices ? { companies, forEveryCompany } : undefined}
          importItems={kind === 'items' && write === 'now' && can('imports.write', 'entity')}
        />
      }
      tabs={<PricesTabs open={kind} />}
    >
      <DraftBand drafts={drafts} companies={companies} />
      <GroupNote write={write} />
      <ListFilters
        label={words(`find.${kind}`)}
        search={{
          param: 'q',
          label: words(kind === 'items' ? 'find.item' : 'find.kit'),
          least: SEARCH_MIN_CHARS,
        }}
        filters={[
          ...(kind === 'items'
            ? [
                {
                  param: 'category',
                  label: words('find.category'),
                  all: words('find.allCategories'),
                  options: ITEM_CATEGORIES.map((c) => ({
                    value: c,
                    label: words(`categories.${c}`),
                  })),
                },
              ]
            : []),
          { param: 'unpriced', label: t('filters.notPriced') },
          { param: 'stopped', label: t('filters.stopped') },
        ]}
      />
      {own.length === 0 ? null : (
        <p className="text-text-muted">
          {t('ownLists', {
            count: own.length,
            companies: new Intl.ListFormat('en-IN').format(
              own.map((id) => companies[id] ?? String(id)),
            ),
          })}
        </p>
      )}
      {!page.answer.ok ? (
        <ListFailed
          title={words(`failed.${kind}`)}
          detail={words('failed.detail')}
          failure={firstFailure(page.answer)}
        />
      ) : page.kind === 'items' ? (
        <PricedItems first={page.answer.data} input={itemsAsked} />
      ) : (
        <PricedKits first={page.answer.data} input={asked} />
      )}
    </Page>
  );
}
