import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { orderHref } from '../../screens/orders';

/** An order by its number, which opens it where the reader may, and its customer after it. */
export async function OrderName({
  entityId,
  order,
  customer,
  opens,
}: {
  entityId: number;
  /** Its number is null when the reader does not read the order. */
  order: { id: string; soNo: string | null };
  /** Left out where the row already names the customer; null for one the reader may not see. */
  customer?: string | null;
  opens: boolean;
}) {
  const t = await getTranslations('tallyWork');
  if (order.soNo === null) return <span className="text-text-muted">{t('orderHidden')}</span>;
  return (
    <span>
      {opens ? (
        <Link
          href={orderHref(entityId, order.id)}
          prefetch={false}
          className="text-accent-text font-medium hover:underline"
        >
          {order.soNo}
        </Link>
      ) : (
        <span className="font-medium">{order.soNo}</span>
      )}
      {customer === undefined ? null : `, ${customer ?? t('customerHidden')}`}
    </span>
  );
}
