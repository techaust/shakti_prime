import type { OrderDealersDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { DealerCreditIcon } from '@shakti/ui/icons';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { dealerOrderHref } from '../../screens/orders';

/**
 * The dealers a new order may be for (`/orders/new` with no dealer), each with the price list it would
 * be priced from, or what is missing. One without a list still opens: the form says who mends it.
 */
export function OrderDealers({
  found,
  narrowed,
  companies,
  showOwner,
}: {
  found: OrderDealersDto;
  /** A search is on, so an empty list says that nothing matches. */
  narrowed: boolean;
  companies: Readonly<Record<number, string>> | undefined;
  /** Someone who sees only their own dealers is not told that each is theirs. */
  showOwner: boolean;
}) {
  const t = useTranslations('orders.dealers');
  if (found.dealers.length === 0) {
    return (
      <EmptyState
        title={t(narrowed ? 'nothingTitle' : 'emptyTitle')}
        message={t(narrowed ? 'nothingDetail' : 'emptyDetail')}
        {...(narrowed
          ? {}
          : {
              action: (
                <Button asChild variant="secondary">
                  <Link href="/customers">{t('openCustomers')}</Link>
                </Button>
              ),
            })}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <TodoList label={t('list')}>
        {found.dealers.map((dealer) => (
          <TodoItem
            key={`${String(dealer.entityId)} ${dealer.accountId}`}
            icon={<DealerCreditIcon />}
            title={
              dealer.village === null
                ? dealer.name
                : t('namePlace', { name: dealer.name, place: dealer.village })
            }
            detail={[
              dealer.tierName === null
                ? t('noTier')
                : t(dealer.listInUse ? 'priceList' : 'listNotInUse', { list: dealer.tierName }),
              ...(showOwner && dealer.ownerName !== null
                ? [t('with', { name: dealer.ownerName })]
                : []),
              ...(companies === undefined ? [] : [companies[dealer.entityId] ?? '']),
            ].join(', ')}
            action={
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={dealerOrderHref(dealer.entityId, dealer.accountId)}
                  aria-label={t('orderFor', { name: dealer.name })}
                >
                  {t('order')}
                </Link>
              </Button>
            }
          />
        ))}
      </TodoList>
      {found.more ? <p className="text-text-muted">{t('more')}</p> : null}
    </div>
  );
}
