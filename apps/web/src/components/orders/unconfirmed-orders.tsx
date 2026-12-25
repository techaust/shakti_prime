'use client';

import type { SalesOrderBuilderDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { dayValues } from '../sales-lists/day';

/** Named at once; the others at a press, so the form stays near the top of a phone. */
const AT_ONCE = 3;

/**
 * The dealer's orders that are not confirmed yet, over the form of another one: the one just made
 * may be among them, when its answer was lost and the tab closed. Each has the way to open it, and
 * another order is still made at a press.
 */
export function UnconfirmedOrders({
  entityId,
  unconfirmed: { orders, more },
}: {
  entityId: number;
  unconfirmed: SalesOrderBuilderDto['unconfirmed'];
}) {
  const t = useTranslations('orders.builder');
  const [all, setAll] = useState(false);
  if (orders.length === 0) return null;
  const count = orders.length;
  return (
    <NoticeBand
      tone="plain"
      title={t(more ? 'unconfirmedMore' : 'unconfirmedTitle', { count })}
      detail={
        <>
          {t(count === 1 ? 'unconfirmedDetail' : 'unconfirmedDetailMany')}
          {(all ? orders : orders.slice(0, AT_ONCE)).map((order) => (
            <span key={order.id} className="block py-1 max-md:py-2">
              {t.rich('unconfirmedOrder', {
                number: order.soNo,
                total: formatRupees(order.grandTotal),
                ...dayValues(order.createdAt),
                open: (words) => (
                  <Link
                    href={orderHref(entityId, order.id)}
                    className="text-accent-text tabular-nums underline underline-offset-4"
                  >
                    {words}
                  </Link>
                ),
              })}
            </span>
          ))}
        </>
      }
      action={
        all || count <= AT_ONCE ? undefined : (
          <Button
            variant="secondary"
            onClick={() => {
              setAll(true);
            }}
          >
            {t('unconfirmedAll', { count })}
          </Button>
        )
      }
    />
  );
}
