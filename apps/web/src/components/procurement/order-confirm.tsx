'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { approvePurchaseOrder, sendPurchaseOrder } from '../../actions/purchase-orders';
import { formatRupees } from '../../screens/format';
import type { OrderQuestion } from '../../screens/order-question';
import { useCommand } from '../screens/use-command';
import { ConfirmDialog } from './confirm-dialog';

/** What the person is asked, and whether it is no longer what their page shows. */
export type AskedOrder = OrderQuestion & { kind: 'approve' | 'sent'; changed: boolean };

/**
 * Asks before an order is approved or marked sent, naming the vendor and, to a reader of rates, the
 * total, as the order was read when the question opened. An approval names that total and that
 * reading, so an order changed since is refused, and the page reads it again. Rendered afresh for each question, so an
 * earlier refusal is not shown again as a new one.
 */
export function OrderConfirm({
  orderId,
  poNo,
  asked,
  returnFocusTo,
  onClose,
  onDone,
  onMoved,
}: {
  orderId: string;
  poNo: string;
  asked: AskedOrder;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
  /** The order changed after the question was read, and nothing was done. */
  onMoved: () => void;
}) {
  const t = useTranslations('procurement.orderActions');
  const approve = useCommand(approvePurchaseOrder);
  const send = useCommand(sendPurchaseOrder);
  const approving = asked.kind === 'approve';
  const { pending, failure } = approving ? approve : send;
  const { vendorName: vendor, total, updatedAt } = asked;
  const moved = failure?.error === 'concurrent_change';
  useEffect(() => {
    if (moved) onMoved();
  }, [moved, onMoved]);

  function confirm() {
    const done = (message: string) => () => {
      toast.success(message);
      onDone();
    };
    if (approving) {
      approve.run(
        { purchaseOrderId: orderId, seenTotal: total, seenUpdatedAt: updatedAt },
        done(t('approved', { number: poNo })),
      );
    } else {
      send.run({ purchaseOrderId: orderId, via: 'by_hand' }, done(t('sent', { number: poNo })));
    }
  }

  return (
    <ConfirmDialog
      title={t(approving ? 'approveTitle' : 'sentTitle', { number: poNo })}
      intro={t(approving ? 'approveIntro' : total === null ? 'sentIntro' : 'sentIntroTotal', {
        vendor,
        total: total === null ? '' : formatRupees(total),
      })}
      confirm={t(approving ? 'approveConfirm' : 'markSent')}
      pending={pending}
      failure={failure}
      returnFocusTo={returnFocusTo}
      onConfirm={confirm}
      onClose={onClose}
    >
      {asked.changed ? <p className="text-sm">{t('changed')}</p> : null}
    </ConfirmDialog>
  );
}
