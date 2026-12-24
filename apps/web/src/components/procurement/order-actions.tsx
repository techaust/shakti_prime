'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  cancelPurchaseOrder,
  closePurchaseOrder,
  getPurchaseOrder,
  requestPurchaseOrderPdf,
  sendPurchaseOrder,
} from '../../actions/purchase-orders';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { waitForFile } from '../files/wait-for-file';
import { orderQuestion } from '../../screens/order-question';
import type { ApprovalNote, OrderActions as Allowed } from '../../screens/purchase-orders';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import type { AskedOrder, OrderConfirm } from './order-confirm';

/** One of the vendor's people with an email address, whom the order may be emailed to. */
export interface EmailContact {
  id: string;
  name: string;
  email: string;
}

/**
 * What a person may do with the order in its state (`orderActions()`): approve, send by email to
 * one of the vendor's people (the PDF goes by the mailer) or mark sent by hand, receive
 * goods, cancel or close with a reason, change a draft; and, for a reader of rates, download its
 * PDF once it prints (from its approval on), as the render worker stored it. Approve and Mark sent
 * read the order again and ask first, naming the vendor and, to a reader of rates, the total; a draft the person may not
 * approve says who can. Each command checks again; the screen reloads with what the order now is.
 */
export function OrderActionsBar({
  orderId,
  poNo,
  vendorName,
  updatedAt,
  allowed,
  notes,
  emailContacts,
}: {
  orderId: string;
  poNo: string;
  vendorName: string;
  /** When the order the page shows was last written. */
  updatedAt: string | null;
  allowed: Allowed;
  /** What a draft's approval still needs, and from whom (`approvalNotes()`). */
  notes: readonly ApprovalNote[];
  /** The vendor's people with an email address; Send by email shows when there is one. */
  emailContacts: EmailContact[];
}) {
  const t = useTranslations('procurement.orderActions');
  const router = useRouter();
  const [reasonFor, setReasonFor] = useState<'cancel' | 'close' | undefined>();
  const [emailing, setEmailing] = useState(false);
  const [confirming, setConfirming] = useState<AskedOrder | undefined>();
  // The question's code, loaded with the first one asked, so the sheet carries none of it before.
  const [question, setQuestion] = useState<{ Dialog: typeof OrderConfirm } | undefined>();
  const reread = useQuery<PurchaseOrderDto | PurchaseOrderWithRatesDto>();
  const [askingFor, setAskingFor] = useState<'approve' | 'sent' | undefined>();
  const { bar, acted } = useKeptPlace(allowed);
  const approveButton = useRef<HTMLButtonElement>(null);
  const sentButton = useRef<HTMLButtonElement>(null);
  const emailButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const pdf = useCommand(requestPurchaseOrderPdf);
  const [preparing, setPreparing] = useState(false);
  const [pdfSlow, setPdfSlow] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Download PDF: the render worker prints the order's PDF on approval, so it is usually stored
   * already; if not, the worker is asked now and the sheet waits for the file (in this process
   * when no queue is configured, so often at once). The download leaves the sheet where it is.
   */
  function downloadPdf() {
    if (pdf.pending || preparing) return;
    setPdfSlow(false);
    // The stored file: the address answers it as a download, so the browser saves it and the sheet
    // stays. Without the link's own `download`, which would save the sign-in page as the file when
    // the sign-in has ended; as it is, that page opens and brings the person back.
    const save = () => {
      const link = document.createElement('a');
      link.href = `/procurement/orders/${orderId}/pdf?download=1`;
      link.click();
    };
    pdf.run({ purchaseOrderId: orderId }, (answer) => {
      if (answer.ready) {
        save();
        return;
      }
      setPreparing(true);
      void waitForFile(answer.fileId, () => mounted.current).then((outcome) => {
        if (!mounted.current) return;
        setPreparing(false);
        if (outcome === 'ready') save();
        else setPdfSlow(true);
      });
    });
  }

  /** The order is not what was asked about any more: nothing was done, and the page reads it again. */
  function movedOn() {
    toast.error(t('movedOn'));
    acted();
    setConfirming(undefined);
    router.refresh();
  }

  /**
   * Reads the order again before it asks, so the question names the present vendor and total. An
   * order that can no longer be approved or sent is shown as it stands, with no question.
   */
  function ask(kind: 'approve' | 'sent') {
    setAskingFor(kind);
    reread.load(
      async () => {
        const [order, { OrderConfirm: Dialog }] = await Promise.all([
          getPurchaseOrder({ purchaseOrderId: orderId }),
          import('./order-confirm'),
        ]);
        setQuestion({ Dialog });
        return order;
      },
      (order) => {
        const about = orderQuestion(kind, order);
        if (about === undefined) {
          movedOn();
          return;
        }
        const changed = about.vendorName !== vendorName || about.updatedAt !== updatedAt;
        setConfirming({ ...about, kind, changed });
        if (changed) router.refresh();
      },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={bar}
        role="group"
        aria-label={t('bar', { number: poNo })}
        tabIndex={-1}
        className="flex flex-wrap gap-2"
      >
        {allowed.approve ? (
          <Button
            ref={approveButton}
            pending={reread.pending && askingFor === 'approve'}
            onClick={() => {
              ask('approve');
            }}
          >
            {t('approve')}
          </Button>
        ) : null}
        {allowed.send && emailContacts.length > 0 ? (
          <Button
            ref={emailButton}
            onClick={() => {
              setEmailing(true);
            }}
          >
            {t('sendByEmail')}
          </Button>
        ) : null}
        {allowed.send ? (
          <Button
            variant={emailContacts.length > 0 ? 'secondary' : 'primary'}
            ref={sentButton}
            pending={reread.pending && askingFor === 'sent'}
            onClick={() => {
              ask('sent');
            }}
          >
            {t('markSent')}
          </Button>
        ) : null}
        {allowed.receive ? (
          <Button asChild>
            <Link href={`/procurement/orders/${orderId}/receive` as Route}>{t('receive')}</Link>
          </Button>
        ) : null}
        {allowed.edit ? (
          <Button asChild variant="secondary">
            <Link href={`/procurement/orders/${orderId}/edit` as Route}>{t('edit')}</Link>
          </Button>
        ) : null}
        {allowed.pdf ? (
          <Button
            variant="secondary"
            pending={pdf.pending || preparing}
            onClick={() => {
              downloadPdf();
            }}
          >
            {t('pdf')}
          </Button>
        ) : null}
        {allowed.cancel ? (
          <Button
            ref={cancelButton}
            variant="secondary"
            onClick={() => {
              setReasonFor('cancel');
            }}
          >
            {t('cancel')}
          </Button>
        ) : null}
        {allowed.close ? (
          <Button
            ref={closeButton}
            variant="secondary"
            onClick={() => {
              setReasonFor('close');
            }}
          >
            {t('close')}
          </Button>
        ) : null}
      </div>
      {notes.map((note) => (
        <p key={note} className="text-text-muted text-sm">
          {t(note)}
        </p>
      ))}
      <FailureMessage failure={reread.failure} />
      {pdf.failure === undefined ? null : <FailureMessage failure={pdf.failure} />}
      {pdfSlow ? (
        <p role="status" className="text-text-muted text-sm">
          {t('pdfSlow')}
        </p>
      ) : null}
      {confirming === undefined || question === undefined ? null : (
        <question.Dialog
          orderId={orderId}
          poNo={poNo}
          asked={confirming}
          returnFocusTo={() => [
            confirming.kind === 'approve' ? approveButton.current : sentButton.current,
          ]}
          onClose={() => {
            setConfirming(undefined);
          }}
          onDone={() => {
            acted();
            setConfirming(undefined);
            router.refresh();
          }}
          onMoved={movedOn}
        />
      )}
      {emailing ? (
        <EmailDialog
          orderId={orderId}
          poNo={poNo}
          contacts={emailContacts}
          returnFocusTo={() => [emailButton.current]}
          onClose={() => {
            setEmailing(false);
          }}
          onDone={() => {
            acted();
            setEmailing(false);
            router.refresh();
          }}
        />
      ) : null}
      {reasonFor === undefined ? null : (
        <ReasonDialog
          kind={reasonFor}
          orderId={orderId}
          poNo={poNo}
          returnFocusTo={() => [
            reasonFor === 'cancel' ? cancelButton.current : closeButton.current,
          ]}
          onClose={() => {
            setReasonFor(undefined);
          }}
          onDone={() => {
            acted();
            setReasonFor(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Send by email: to which of the vendor's people; the mailer sends the PDF after. */
function EmailDialog({
  orderId,
  poNo,
  contacts,
  returnFocusTo,
  onClose,
  onDone,
}: {
  orderId: string;
  poNo: string;
  contacts: EmailContact[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('procurement.orderActions');
  const common = useTranslations('common');
  const send = useCommand(sendPurchaseOrder);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const vendorContactId = formText(new FormData(e.currentTarget), 'contactId');
    send.run({ purchaseOrderId: orderId, via: 'email', vendorContactId }, () => {
      toast.success(t('emailed', { number: poNo }));
      onDone();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('emailTitle', { number: poNo })}</DialogTitle>
            <DialogDescription>{t('emailIntro')}</DialogDescription>
          </DialogHeader>
          <Field id="order-email-contact" label={t('emailTo')}>
            <Select name="contactId" required defaultValue={contacts[0]?.id ?? ''}>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {t('emailContact', { name: c.name, email: c.email })}
                </option>
              ))}
            </Select>
          </Field>
          {send.failure === undefined ? null : <FailureMessage failure={send.failure} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button type="submit" pending={send.pending}>
              {t('emailConfirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({
  kind,
  orderId,
  poNo,
  returnFocusTo,
  onClose,
  onDone,
}: {
  kind: 'cancel' | 'close';
  orderId: string;
  poNo: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('procurement.orderActions');
  const common = useTranslations('common');
  const cancel = useCommand(cancelPurchaseOrder);
  const close = useCommand(closePurchaseOrder);
  const command = kind === 'cancel' ? cancel : close;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = formText(new FormData(e.currentTarget), 'reason').trim();
    command.run({ purchaseOrderId: orderId, reason }, () => {
      toast.success(
        kind === 'cancel' ? t('cancelled', { number: poNo }) : t('closed', { number: poNo }),
      );
      onDone();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {kind === 'cancel'
                ? t('cancelTitle', { number: poNo })
                : t('closeTitle', { number: poNo })}
            </DialogTitle>
            <DialogDescription>
              {kind === 'cancel' ? t('cancelIntro') : t('closeIntro')}
            </DialogDescription>
          </DialogHeader>
          <Field id="order-reason" label={t('reason')}>
            <Textarea name="reason" required maxLength={300} rows={3} />
          </Field>
          {command.failure === undefined ? null : <FailureMessage failure={command.failure} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button
              type="submit"
              variant={kind === 'cancel' ? 'danger' : 'primary'}
              pending={command.pending}
            >
              {kind === 'cancel' ? t('cancelConfirm') : t('closeConfirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
