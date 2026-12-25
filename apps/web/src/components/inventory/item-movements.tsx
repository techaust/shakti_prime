import type { StockCardDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { withQuery } from '../../screens/grown-list';
import { stockCardHref } from '../../screens/inventory';
import { MovementsList } from './item-parts';

/** Every movement of an item, a page at a time from the newest back to the first. */
export async function ItemMovements({
  entityId,
  itemId,
  card,
  hubs,
  canReverse,
  later,
  counting,
  list,
}: {
  entityId: number;
  itemId: string;
  card: StockCardDto;
  hubs: ReadonlyMap<string, string>;
  canReverse: boolean;
  /** Whether newer movements stand before these. */
  later: boolean;
  /** A live count of a hub hides what moved there from the reader. */
  counting: boolean;
  /** The Stock list the item was opened from, for the way back. */
  list?: string | undefined;
}) {
  const t = await getTranslations('inventory.itemPage');
  const words = await getTranslations('inventory.movements');
  const here = stockCardHref(entityId, itemId);
  const to = (from?: string) => withQuery(here, { movements: 'all', from, list }) as Route;
  return (
    <>
      {card.hiddenByCount ? (
        <NoticeBand tone="plain" title={t('counted')} detail={t('countedNote')} />
      ) : null}
      {card.movements.length === 0 ? (
        card.hiddenByCount ? null : (
          <EmptyState
            title={words(counting ? 'emptyCounted' : 'empty')}
            message={words(counting ? 'emptyCountedNote' : 'emptyNote')}
          />
        )
      ) : (
        <MovementsList
          entityId={entityId}
          movements={card.movements}
          hubs={hubs}
          canReverse={canReverse}
        />
      )}
      {later || card.nextCursor !== null ? (
        <nav aria-label={words('pages')} className="flex flex-wrap gap-2">
          {later ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={to()}>{words('newest')}</Link>
            </Button>
          ) : null}
          {card.nextCursor === null ? null : (
            <Button asChild variant="secondary" size="sm">
              <Link href={to(card.nextCursor)}>{words('earlier')}</Link>
            </Button>
          )}
        </nav>
      ) : null}
    </>
  );
}
