import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { ItemCategory } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ITEM_CATEGORIES, SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { catalogueAccess } from '../../screens/items-access';
import {
  CATALOGUE,
  kindHref,
  newHref,
  pricedFilters,
  type CatalogueKind,
} from '../../screens/prices';
import type { ActionResult } from '../../actions/result';
import { firstFailure } from '../../screens/result';
import type { AddressParams } from '../../screens/sales-lists';
import { ListFailed } from '../sales-lists/list-failed';
import { ViewTabs } from '../sales-lists/view-tabs';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { GroupNote } from './group-note';

const PAGE_SIZE = 50;

/** What the address asks of a list; a kit has no category. */
interface KeptAsked {
  limit: number;
  includeArchived: boolean;
  q?: string;
  category?: ItemCategory;
}

/**
 * The items or the kits for whoever keeps the catalogue and reads no selling price: the same page
 * as Prices and items, with what each is and whether it is still sold. Each page brings its own
 * list, so that it downloads no other.
 */
export async function KeptListPage<First>({
  kind,
  searchParams,
  read,
  list,
}: {
  kind: CatalogueKind;
  searchParams: Promise<AddressParams>;
  read: (asked: KeptAsked) => Promise<ActionResult<First>>;
  list: (first: First, asked: KeptAsked) => ReactNode;
}) {
  const params = await searchParams;
  const { can, write } = await catalogueAccess(kind === 'items' ? '' : '/kits', params);
  const t = await getTranslations('catalogue');
  const { q, category, notSold } = pricedFilters(params);
  const asked: KeptAsked = {
    limit: PAGE_SIZE,
    includeArchived: notSold,
    ...(q === undefined ? {} : { q }),
    ...(kind === 'kits' || category === undefined ? {} : { category }),
  };
  const answer = await read(asked);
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
      {answer.ok ? (
        list(answer.data, asked)
      ) : (
        <ListFailed
          title={t(`failed.${kind}`)}
          detail={t('failed.detail')}
          failure={firstFailure(answer)}
        />
      )}
    </Page>
  );
}
