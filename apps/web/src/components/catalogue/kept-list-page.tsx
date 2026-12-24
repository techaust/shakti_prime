import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listItems, listKits } from '../../actions/catalogue';
import { ITEM_CATEGORIES, SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { catalogueAccess } from '../../screens/items-access';
import {
  CATALOGUE,
  kindHref,
  newHref,
  pricedFilters,
  type CatalogueKind,
} from '../../screens/prices';
import { firstFailure } from '../../screens/result';
import type { AddressParams } from '../../screens/sales-lists';
import { ListFailed } from '../sales-lists/list-failed';
import { ViewTabs } from '../sales-lists/view-tabs';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { GroupNote } from './group-note';
import { KeptItems } from './kept-items';
import { KeptKits } from './kept-kits';

const PAGE_SIZE = 50;

/**
 * The items or the kits for whoever keeps the catalogue and reads no selling price: the same page
 * as Prices and items, with what each is and whether it is still sold.
 */
export async function KeptListPage({
  kind,
  searchParams,
}: {
  kind: CatalogueKind;
  searchParams: Promise<AddressParams>;
}) {
  const params = await searchParams;
  const { can, write } = await catalogueAccess(kind === 'items' ? '' : '/kits', params);
  const t = await getTranslations('catalogue');
  const { q, category, notSold } = pricedFilters(params);
  const asked = { limit: PAGE_SIZE, includeArchived: notSold, ...(q === undefined ? {} : { q }) };
  const itemsAsked = { ...asked, ...(category === undefined ? {} : { category }) };
  const page =
    kind === 'items'
      ? { kind, answer: await listItems(itemsAsked) }
      : { kind, answer: await listKits(asked) };
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      primary={
        write === 'now' && (
          <Button asChild>
            <Link href={newHref(CATALOGUE, kind)}>
              <AddIcon aria-hidden />
              {t(kind === 'items' ? 'addItem' : 'addKit')}
            </Link>
          </Button>
        )
      }
      more={
        // An items file goes through the imports, which need `imports.write` as well.
        kind === 'items' && write === 'now' && can('imports.write', 'entity') ? (
          <PageMore
            label={t('more')}
            items={[
              {
                id: 'import',
                label: t('importItems'),
                href: '/imports/new?kind=items',
              },
            ]}
          />
        ) : undefined
      }
      tabs={
        <ViewTabs
          label={t('views.label')}
          open={kind}
          views={(['items', 'kits'] as const).map((id) => ({
            id,
            name: t(`views.${id}`),
            href: kindHref(CATALOGUE, id),
          }))}
        />
      }
    >
      <GroupNote write={write} />
      <ListFilters
        label={t(`find.${kind}`)}
        search={{
          param: 'q',
          label: t(kind === 'items' ? 'find.item' : 'find.kit'),
          least: SEARCH_MIN_CHARS,
        }}
        filters={[
          ...(kind === 'items'
            ? [
                {
                  param: 'category',
                  label: t('find.category'),
                  all: t('find.allCategories'),
                  options: ITEM_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) })),
                },
              ]
            : []),
          { param: 'stopped', label: t('find.withStopped') },
        ]}
      />
      {!page.answer.ok ? (
        <ListFailed
          title={t(`failed.${kind}`)}
          detail={t('failed.detail')}
          failure={firstFailure(page.answer)}
        />
      ) : page.kind === 'items' ? (
        <KeptItems first={page.answer.data} input={itemsAsked} />
      ) : (
        <KeptKits first={page.answer.data} input={asked} />
      )}
    </Page>
  );
}
