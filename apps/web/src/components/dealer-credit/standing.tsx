import type { DealerStandingRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { STANDING_TONE, standingOf } from '../../screens/dealer-credit';
import { formatRupees } from '../../screens/format';

/** How a dealer stands, in one badge. */
export function StandingBadge({ dealer }: { dealer: DealerStandingRowDto }) {
  const t = useTranslations('dealerCredit.badge');
  const standing = standingOf(dealer);
  return <StatusBadge tone={STANDING_TONE[standing]}>{t(standing)}</StatusBadge>;
}

/** The figure behind the badge, and the orders that wait when that is not the badge itself. */
export function StandingWhy({ dealer }: { dealer: DealerStandingRowDto }) {
  const t = useTranslations('dealerCredit.why');
  const standing = standingOf(dealer);
  const waiting = dealer.heldOrders - dealer.readyOrders;
  const held = t('order_held', { count: waiting });
  const why =
    standing === 'over_limit' && dealer.overBy !== null
      ? t('over_limit', { amount: formatRupees(dealer.overBy) })
      : standing === 'overdue' && dealer.lateDays !== null
        ? t('overdue', { invoice: dealer.oldestUnpaidInvoiceNo ?? '', days: dealer.lateDays })
        : standing === 'order_held'
          ? held
          : standing === 'no_limit'
            ? t('no_limit')
            : // Dues that nobody entered are not known to be nothing.
              standing === 'none' && dealer.outstanding !== null
              ? t('none')
              : undefined;
  if (why === undefined) return null;
  return (
    <span className="text-text-muted text-body-dense block font-normal">
      {why}
      {standing !== 'order_held' && waiting > 0 ? `. ${held}` : ''}
    </span>
  );
}
