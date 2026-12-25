import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { quantityWords } from '../../screens/quantity-words';
import { purchaseHref } from '../../screens/buying-links';
import {
  daysBetween,
  hasRates,
  ORDER_STATE_TONE,
  outstanding,
  type ApprovalNote,
  type OrderActions,
} from '../../screens/purchase-orders';
import { OrderTaskButton } from './order-tasks';

type Order = PurchaseOrderDto | PurchaseOrderWithRatesDto;

/** Whether a reader of rates finds one missing; nobody else is told that there is anything to miss. */
export const ratesMissing = (order: Order): boolean =>
  order.state === 'draft' && hasRates(order) && order.totals === null;

/** The order's lines with something still to come, each with how much. */
export const stillToCome = (order: Pick<Order, 'lines'>) =>
  order.lines.flatMap((line) => {
    const qty = outstanding(line.qty, line.qtyReceived);
    return qty === '0' ? [] : [{ line, qty }];
  });

/** Whether the order is a draft to a vendor nothing more can be ordered from. */
export const vendorGone = (order: Order): boolean =>
  order.state === 'draft' && order.vendorArchived;

/** How many days late the goods are; none before the order is sent, since nobody was to bring them. */
const daysLate = (order: Order, today: string): number =>
  order.overdue && order.expectedAt !== null && order.state !== 'approved'
    ? Math.max(daysBetween(order.expectedAt, today), 1)
    : 0;

/** Where the order stands, beside its title. */
export async function OrderBadge({ order, today }: { order: Order; today: string }) {
  const t = await getTranslations('buying');
  const late = daysLate(order, today);
  if (late > 0) return <StatusBadge tone="danger">{t('work.late', { days: late })}</StatusBadge>;
  if (vendorGone(order)) {
    return <StatusBadge tone="danger">{t('work.vendorArchived')}</StatusBadge>;
  }
  if (ratesMissing(order)) {
    return <StatusBadge tone="warning">{t('work.ratesMissing')}</StatusBadge>;
  }
  return (
    <StatusBadge tone={ORDER_STATE_TONE[order.state]}>
      {t(`order.states.${order.state}`)}
    </StatusBadge>
  );
}

/**
 * The one thing an order waits for (docs/03-roadmap-appendix/phase3.md §7.2), with its button for a
 * person who may do it, or who does: its rates, its approval, sending it, the goods, the rest of
 * them. The approval's button names the total, which only a reader of rates is ever offered. A draft
 * to a vendor archived since can only be cancelled. One that has ended says how, and what was
 * written down about it.
 */
export async function OrderBand({
  order,
  allowed,
  notes,
  emails,
  today,
}: {
  order: Order;
  allowed: OrderActions;
  /** What a draft's approval still needs, and from whom (`approvalNotes()`). */
  notes: readonly ApprovalNote[];
  /** The vendor has somebody with an email address. */
  emails: boolean;
  today: string;
}) {
  const t = await getTranslations('buying.order.band');
  const words = quantityWords(await getTranslations('procurement.qty'));
  const band = (
    title: string,
    detail: string,
    action: ReactNode | undefined,
    who: string,
  ): ReactNode => (
    <WaitBand
      tone={action === undefined ? 'others' : 'you'}
      title={title}
      detail={detail}
      {...(action === undefined ? { who } : { action })}
    />
  );
  switch (order.state) {
    case 'draft': {
      const day = formatDate(order.createdAt);
      const drafted =
        order.source === 'reorder'
          ? t('draftedForStock', { date: day })
          : order.draftedByName === null
            ? t('draftedOn', { date: day })
            : t('draftedBy', { name: order.draftedByName, date: day });
      if (vendorGone(order)) {
        return band(
          t('vendorArchived'),
          t(allowed.cancel ? 'vendorArchivedCancel' : 'vendorArchivedNote', {
            vendor: order.vendorName,
          }),
          allowed.cancel ? (
            <OrderTaskButton task="cancel">{t('cancelOrder')}</OrderTaskButton>
          ) : undefined,
          t('vendorArchivedWho'),
        );
      }
      if (ratesMissing(order)) {
        return band(
          t('rates'),
          t('ratesNote'),
          allowed.edit ? (
            <Button asChild>
              <Link href={purchaseHref(order.id, 'edit')}>{t('addRates')}</Link>
            </Button>
          ) : undefined,
          t('ratesWho'),
        );
      }
      const total = hasRates(order) ? order.totals?.grandTotal : undefined;
      if (allowed.approve && total !== undefined) {
        return band(
          t('approve'),
          drafted,
          <OrderTaskButton task="approve">
            {t('approveFor', { total: formatRupees(total) })}
          </OrderTaskButton>,
          '',
        );
      }
      const overLimit = notes.includes('needsExecutive');
      return band(
        t('approval'),
        overLimit ? t('overLimit') : notes.includes('needsOther') ? t('ownDraft') : drafted,
        undefined,
        overLimit ? t('executiveApproves') : t('approverApproves'),
      );
    }
    case 'approved':
      return band(
        t('send', { vendor: order.vendorName }),
        allowed.send && !emails
          ? t('sendNoEmail')
          : t('approvedOn', { date: formatDate(order.approvedAt ?? order.createdAt) }),
        allowed.send ? (
          emails ? (
            <OrderTaskButton task="email">{t('sendByEmail')}</OrderTaskButton>
          ) : (
            <OrderTaskButton task="sent">{t('markSent')}</OrderTaskButton>
          )
        ) : undefined,
        t('sendWho'),
      );
    case 'sent': {
      const late = daysLate(order, today);
      return band(
        late > 0
          ? t('late', { days: late })
          : order.expectedAt === null
            ? t('noDay')
            : t('due', { date: formatDate(order.expectedAt) }),
        allowed.receive
          ? late > 0
            ? t('lateNote')
            : t('receiveNote')
          : late > 0
            ? t('lateCall')
            : t('sentOn', { date: formatDate(order.sentAt ?? order.createdAt) }),
        allowed.receive ? (
          <Button asChild>
            <Link href={purchaseHref(order.id, 'receive')}>{t('receive')}</Link>
          </Button>
        ) : undefined,
        t('receiveWho'),
      );
    }
    case 'partially_received': {
      const left = stillToCome(order);
      const [only] = left;
      return band(
        left.length === 1 && only !== undefined
          ? t('restOne', { qty: words(only.qty, only.line.purchaseUnit), item: only.line.itemName })
          : t('rest', { count: left.length }),
        allowed.close ? t('restNoteClose') : t('restNote'),
        allowed.receive ? (
          <Button asChild>
            <Link href={purchaseHref(order.id, 'receive')}>{t('receiveRest')}</Link>
          </Button>
        ) : undefined,
        t('receiveWho'),
      );
    }
    case 'received':
      return <NoticeBand tone="done" title={t('received')} />;
    case 'closed':
    case 'cancelled': {
      const why = order.state === 'closed' ? order.closeReason : order.cancelReason;
      return (
        <NoticeBand
          tone="plain"
          title={t(order.state)}
          {...(why === null ? {} : { detail: why })}
        />
      );
    }
  }
}
