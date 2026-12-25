'use client';

import type { PurchaseOrderDto, ReceiptMovedOnDto } from '@shakti/contracts';
import { Select, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  closePurchaseOrder,
  reverseGoodsReceipt,
  sendPurchaseOrder,
} from '../../actions/purchase-orders';
import { formatDate, formatRupees } from '../../screens/format';
import { quantityWords } from '../../screens/quantity-words';
import type { OrderQuestion } from '../../screens/order-question';
import { lastChangeWords, useAsRead } from '../screens/use-as-read';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useFailureWords } from './failure-words';

/** One of the vendor's people with an email address, whom the order may be emailed to. */
export interface EmailContact {
  id: string;
  name: string;
  email: string;
}

/** What the person is asked, and whether it is no longer what their page shows. */
export type AskedOrder = OrderQuestion & { kind: 'approve' | 'sent'; changed: boolean };

interface Asking {
  returnFocusTo: ReturnFocusTo;
  /** Closed without its answer; `refused` where a press was, so the page may be out of date. */
  onClose: (refused?: boolean) => void;
  /** It is done; `message` says what. */
  onDone: (message: string) => void;
}

interface AboutOrder extends Asking {
  orderId: string;
  poNo: string;
}

const onlyClose =
  (close: Asking['onClose'], failure: CommandFailure | undefined) => (open: boolean) => {
    if (!open) close(failure !== undefined);
  };

/**
 * Asks before an order is approved or marked sent, naming the vendor and, to a reader of rates, the
 * total, as the order was read when the question opened. An approval names that total and that
 * reading, so an order changed since is refused, and the page reads it again.
 */
export function OrderConfirm({
  orderId,
  poNo,
  asked,
  returnFocusTo,
  onClose,
  onDone,
  onMoved,
}: AboutOrder & {
  asked: AskedOrder;
  /** The order changed after the question was read, and nothing was done. */
  onMoved: () => void;
}) {
  const t = useTranslations('procurement.orderActions');
  const common = useTranslations('common');
  const words = useFailureWords();
  const approve = useCommand(approvePurchaseOrder);
  const send = useCommand(sendPurchaseOrder);
  const approving = asked.kind === 'approve';
  const { pending, failure } = approving ? approve : send;
  const { vendorName: vendor, updatedAt } = asked;
  const total = asked.total === null ? undefined : formatRupees(asked.total);
  const moved = failure?.error === 'concurrent_change';
  useEffect(() => {
    if (moved) onMoved();
  }, [moved, onMoved]);

  return (
    <Question
      open
      onOpenChange={onlyClose(onClose, failure)}
      title={
        approving
          ? t('approveTitle', { number: poNo, total: total ?? '' })
          : t('sentTitle', { number: poNo })
      }
      detail={
        <>
          {approving
            ? t('approveIntro', { vendor, total: total ?? '' })
            : total === undefined
              ? t('sentIntro', { vendor })
              : t('sentIntroTotal', { vendor, total })}
          {asked.changed ? (
            <span className="text-text mt-2 block font-medium">{t('changed')}</span>
          ) : null}
        </>
      }
      confirmLabel={approving ? t('approveConfirm') : t('sentConfirm')}
      keepLabel={common('notNow')}
      pending={pending}
      error={moved ? undefined : words(failure)}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={() => {
        if (approving) {
          approve.run(
            { purchaseOrderId: orderId, seenTotal: asked.total, seenUpdatedAt: updatedAt },
            () => {
              onDone(t('approved', { number: poNo }));
            },
          );
        } else {
          send.run({ purchaseOrderId: orderId, via: 'by_hand' }, () => {
            onDone(t('sent', { number: poNo }));
          });
        }
      }}
    />
  );
}

/** Send by email: to which of the vendor's people; the mailer sends the PDF after. */
export function EmailQuestion({
  orderId,
  poNo,
  contacts,
  returnFocusTo,
  onClose,
  onDone,
}: AboutOrder & { contacts: readonly EmailContact[] }) {
  const t = useTranslations('procurement.orderActions');
  const common = useTranslations('common');
  const words = useFailureWords();
  const send = useCommand(sendPurchaseOrder);
  const [to, setTo] = useState(contacts[0]?.id ?? '');
  return (
    <Question
      open
      onOpenChange={onlyClose(onClose, send.failure)}
      title={t('emailTitle', { number: poNo })}
      detail={t('emailIntro')}
      field={{
        label: t('emailTo'),
        control: (
          <Select
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
            }}
          >
            {contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {t('emailContact', { name: contact.name, email: contact.email })}
              </option>
            ))}
          </Select>
        ),
      }}
      confirmLabel={t('emailConfirm')}
      keepLabel={common('notNow')}
      pending={send.pending}
      error={words(send.failure)}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={() => {
        send.run({ purchaseOrderId: orderId, via: 'email', vendorContactId: to }, () => {
          onDone(t('emailed', { number: poNo }));
        });
      }}
    />
  );
}

/** The states an order may be cancelled in, as its machine has them. */
const CANCELLABLE: ReadonlySet<PurchaseOrderDto['state']> = new Set(['draft', 'approved', 'sent']);

/**
 * Cancel or close, each with its reason for the record. Cancelling says where the order stood when
 * the question was opened: one approved or sent meanwhile is told first, and the reason stays. One
 * that has goods in, or is closed or cancelled by now, can't be cancelled, and that is said instead.
 */
export function EndQuestion({
  kind,
  orderId,
  poNo,
  state,
  states,
  returnFocusTo,
  onClose,
  onDone,
}: AboutOrder & {
  kind: 'cancel' | 'close';
  state: PurchaseOrderDto['state'];
  states: Record<PurchaseOrderDto['state'], string>;
}) {
  const t = useTranslations('procurement.orderActions');
  const common = useTranslations('common');
  const words = useFailureWords();
  const changedWords = useTranslations('common.changed');
  const cancel = useCommand(cancelPurchaseOrder);
  const close = useCommand(closePurchaseOrder);
  const cancelling = kind === 'cancel';
  const { pending, failure } = cancelling ? cancel : close;
  const [opened] = useState({ state });
  const { seen, changed, otherFailure } = useAsRead(opened, cancel.failure, {
    state: { label: t('standing'), show: (stands) => states[stands] },
  });
  const asRead = cancel.failure?.asRead;
  const over = asRead !== undefined && !CANCELLABLE.has(seen.state);
  return (
    <Question
      open
      onOpenChange={onlyClose(onClose, failure)}
      title={t(cancelling ? 'cancelTitle' : 'closeTitle', { number: poNo })}
      detail={t(cancelling ? 'cancelIntro' : 'closeIntro')}
      reason={{
        label: t('reason'),
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      serious={cancelling}
      confirmLabel={t(cancelling ? 'cancelConfirm' : 'closeConfirm')}
      keepLabel={t('keep')}
      pending={pending}
      changed={
        changed === undefined || !over
          ? changed
          : {
              ...changed,
              detail: [...lastChangeWords(changedWords, asRead), t('cancelOver')].join(' '),
            }
      }
      error={words(cancelling ? otherFailure : close.failure)}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={(reason) => {
        const done = () => {
          onDone(t(cancelling ? 'cancelled' : 'closed', { number: poNo }));
        };
        if (cancelling) cancel.run({ purchaseOrderId: orderId, reason, seen }, done);
        else close.run({ purchaseOrderId: orderId, reason }, done);
      }}
    />
  );
}

/** Which movement keeps a receipt from being reversed, and what to do about it. */
function useMovedOnWords(): (movedOn: ReceiptMovedOnDto) => string {
  const t = useTranslations('procurement.receipts.movedOn');
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  return ({ item, unit, qty, serialNo, from, to, movedAt, byHand }) => {
    const way = from === null ? 'in' : to === null ? 'out' : 'between';
    const what = t(way, {
      goods:
        serialNo === null
          ? t('goods', { qty: qtyWords(qty, unit), item })
          : t('serial', { item, serial: serialNo }),
      from: from ?? '',
      to: to ?? '',
      date: formatDate(movedAt),
    });
    return `${what} ${t(byHand ? 'byHand' : 'byAdjustment')}`;
  };
}

/**
 * Reverse a whole receipt, with a reason; refused once any of its stock has moved on, with the
 * movement named.
 */
export function ReverseQuestion({
  receiptId,
  grnNo,
  returnFocusTo,
  onClose,
  onDone,
}: Asking & { receiptId: string; grnNo: string }) {
  const t = useTranslations('procurement.receipts');
  const common = useTranslations('common');
  const words = useFailureWords();
  const movedOnWords = useMovedOnWords();
  const reverse = useCommand(reverseGoodsReceipt);
  const movedOn = reverse.failure?.movedOn;
  return (
    <Question
      open
      onOpenChange={onlyClose(onClose, reverse.failure)}
      title={t('reverseTitle', { number: grnNo })}
      detail={t('reverseIntro')}
      reason={{
        label: t('reason'),
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      serious
      confirmLabel={t('reverseConfirm')}
      keepLabel={t('keep')}
      pending={reverse.pending}
      error={movedOn === undefined ? words(reverse.failure) : movedOnWords(movedOn)}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={(reason) => {
        reverse.run({ receiptId, reason }, () => {
          onDone(t('reversedToast', { number: grnNo }));
        });
      }}
    />
  );
}
