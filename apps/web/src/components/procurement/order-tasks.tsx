'use client';

import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { getPurchaseOrder, requestPurchaseOrderPdf } from '../../actions/purchase-orders';
import { orderQuestion } from '../../screens/order-question';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { waitForFile } from '../files/wait-for-file';
import { asked } from '../screens/asked';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import type { AskedOrder, EmailContact } from './order-questions';

// The questions are fetched when the first one is asked, so the page carries none of them.
const questions = () => import('./order-questions');
const OrderConfirm = asked(() => questions().then((m) => m.OrderConfirm));
const EmailQuestion = asked(() => questions().then((m) => m.EmailQuestion));
const EndQuestion = asked(() => questions().then((m) => m.EndQuestion));
const ReverseQuestion = asked(() => questions().then((m) => m.ReverseQuestion));

/** What a button of the page does; each one asks first. */
export type OrderTask =
  | { do: 'approve' | 'sent' | 'email' | 'cancel' | 'close' }
  | { do: 'reverse'; receiptId: string; grnNo: string };

interface Tasks {
  open: (task: OrderTask, returnFocusTo: ReturnFocusTo) => void;
  /** The order is being read again before the question about it. */
  asking: 'approve' | 'sent' | undefined;
  downloadPdf: () => void;
  preparingPdf: boolean;
  /** Why something did not work, for the place to say. */
  trouble?: ReactNode;
  /** What waits for the person, where the keyboard goes when its button goes with what it did. */
  place: RefObject<HTMLDivElement | null>;
}

const TasksContext = createContext<Tasks>({
  open: () => undefined,
  asking: undefined,
  downloadPdf: () => undefined,
  preparingPdf: false,
  place: { current: null },
});

export interface OrderFacts {
  id: string;
  poNo: string;
  vendorName: string;
  state: PurchaseOrderDto['state'];
  /** What the page calls each state, for a question that says it moved meanwhile. */
  states: Record<PurchaseOrderDto['state'], string>;
  /** When the order the page shows was last written. */
  updatedAt: string | null;
}

/**
 * What the buttons of an order's page open, one at a time, wherever they stand on it: approving,
 * sending by email or by hand, cancelling, closing, and reversing a receipt; and its PDF. Approve
 * and Mark as sent read the order again before they ask, so the question names the vendor and the
 * total of now. Each command checks again, and the page is read anew with what the order now is.
 * `start` is what a button of the list asked for.
 */
export function OrderTasks({
  order,
  emailContacts,
  start,
  children,
}: {
  order: OrderFacts;
  emailContacts: readonly EmailContact[];
  start: 'email' | 'sent' | undefined;
  children: ReactNode;
}) {
  const t = useTranslations('procurement.orderActions');
  const router = useRouter();
  const path = usePathname();
  const { bar: place, acted } = useKeptPlace(order);
  const [task, setTask] = useState<OrderTask | undefined>(
    start === 'email' ? { do: 'email' } : undefined,
  );
  const [confirming, setConfirming] = useState<AskedOrder | undefined>();
  const [asking, setAsking] = useState<'approve' | 'sent' | undefined>();
  const [returnFocusTo, setReturnFocusTo] = useState<{ to: ReturnFocusTo }>({
    to: () => [place.current],
  });
  const reread = useQuery<PurchaseOrderDto | PurchaseOrderWithRatesDto>();
  const pdf = usePdf(order.id);

  /** The address asked for the question once; the page read again does not ask it again. */
  const forget = () => {
    if (window.location.search !== '') window.history.replaceState(null, '', path);
  };
  const close = () => {
    forget();
    setTask(undefined);
    setConfirming(undefined);
  };
  const done = (message: string) => {
    toast.success(message);
    acted();
    close();
    router.refresh();
  };
  /** The order is not what was asked about any more: nothing was done, and the page reads it again. */
  const movedOn = () => {
    toast.error(t('movedOn'));
    acted();
    close();
    router.refresh();
  };
  /** An order that can no longer be approved or sent is shown as it stands, with no question. */
  const ask = (kind: 'approve' | 'sent') => {
    setAsking(kind);
    reread.load(
      async () => {
        const [now] = await Promise.all([
          getPurchaseOrder({ purchaseOrderId: order.id }),
          questions(),
        ]);
        return now;
      },
      (now) => {
        const about = orderQuestion(kind, now);
        if (about === undefined) {
          movedOn();
          return;
        }
        const changed =
          about.vendorName !== order.vendorName || about.updatedAt !== order.updatedAt;
        setConfirming({ ...about, kind, changed });
        if (changed) router.refresh();
      },
    );
  };
  const askAtStart = useEffectEvent(() => {
    if (start === 'sent') ask('sent');
  });
  useEffect(() => {
    const asked = setTimeout(askAtStart, 0);
    return () => {
      clearTimeout(asked);
    };
  }, []);

  const about = {
    orderId: order.id,
    poNo: order.poNo,
    returnFocusTo: returnFocusTo.to,
    onClose: (refused: boolean) => {
      close();
      // What refused the press may be on the page behind, which is as it was read before.
      if (refused) router.refresh();
    },
    onDone: done,
  };
  return (
    <TasksContext
      value={{
        open: (next, to) => {
          setReturnFocusTo({ to });
          if (next.do === 'approve' || next.do === 'sent') ask(next.do);
          else setTask(next);
        },
        asking: reread.pending ? asking : undefined,
        downloadPdf: pdf.download,
        preparingPdf: pdf.preparing,
        trouble:
          reread.failure !== undefined ? (
            <FailureMessage failure={reread.failure} />
          ) : (
            (pdf.trouble ?? undefined)
          ),
        place,
      }}
    >
      {children}
      {confirming === undefined ? null : (
        <OrderConfirm {...about} asked={confirming} onMoved={movedOn} />
      )}
      {task?.do === 'email' ? <EmailQuestion {...about} contacts={emailContacts} /> : null}
      {task?.do === 'cancel' || task?.do === 'close' ? (
        <EndQuestion {...about} kind={task.do} state={order.state} states={order.states} />
      ) : null}
      {task?.do === 'reverse' ? (
        <ReverseQuestion {...about} receiptId={task.receiptId} grnNo={task.grnNo} />
      ) : null}
    </TasksContext>
  );
}

/**
 * Download the PDF: the render worker prints it on approval, so it is usually stored already; if
 * not, the worker is asked now and the page waits for the file. The download leaves the page where
 * it is.
 */
function usePdf(orderId: string) {
  const t = useTranslations('procurement.orderActions');
  const request = useCommand(requestPurchaseOrderPdf);
  const [waiting, setWaiting] = useState(false);
  const [slow, setSlow] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const preparing = request.pending || waiting;

  const download = () => {
    if (preparing) return;
    setSlow(false);
    // The stored file, saved by the browser (the address answers it as a download).
    const save = () => {
      const link = document.createElement('a');
      link.href = `/procurement/orders/${orderId}/pdf?download=1`;
      link.download = '';
      link.click();
    };
    request.run({ purchaseOrderId: orderId }, (answer) => {
      if (answer.ready) {
        save();
        return;
      }
      setWaiting(true);
      void waitForFile(answer.fileId, () => mounted.current).then((outcome) => {
        if (!mounted.current) return;
        setWaiting(false);
        if (outcome === 'ready') save();
        else setSlow(true);
      });
    });
  };
  return {
    download,
    preparing,
    trouble:
      request.failure !== undefined ? (
        <FailureMessage failure={request.failure} />
      ) : slow ? (
        <p role="status" className="text-text-muted">
          {t('pdfSlow')}
        </p>
      ) : undefined,
  };
}

/** What waits for the person: the keyboard comes back here when a finished step takes its button. */
export function OrderPlace({ label, children }: { label: string; children: ReactNode }) {
  const { place, trouble } = use(TasksContext);
  return (
    <div
      ref={place}
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-xl empty:hidden"
    >
      {children}
      {trouble}
    </div>
  );
}

/** The band's button: it asks, and then does it. */
export function OrderTaskButton({
  task,
  children,
}: {
  task: 'approve' | 'sent' | 'email' | 'cancel';
  children: ReactNode;
}) {
  const { open, asking } = use(TasksContext);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      pending={asking === task}
      onClick={() => {
        open({ do: task }, () => [button.current]);
      }}
    >
      {children}
    </Button>
  );
}

/** Download the PDF, beside the order's title. */
export function PdfButton({ children }: { children: ReactNode }) {
  const { downloadPdf, preparingPdf } = use(TasksContext);
  return (
    <Button variant="secondary" pending={preparingPdf} onClick={downloadPdf}>
      <DownloadIcon aria-hidden />
      {children}
    </Button>
  );
}

/** One line of the order's More: something it asks about first, or another page. */
export type OrderMoreItem = { id: string; label: string; serious?: boolean } & (
  { task: OrderTask } | { href: string }
);

/** The rest of what a person may do with the order. */
export function OrderMore({ label, items }: { label: string; items: readonly OrderMoreItem[] }) {
  const { open } = use(TasksContext);
  const t = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MoreMenu
      label={label}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      buttonRef={button}
      items={items.map((item): MoreItem => {
        const { id, label: name, serious = false } = item;
        const line = { id, label: name, serious };
        if ('href' in item) return { ...line, href: item.href };
        return {
          ...line,
          onSelect: () => {
            open(item.task, () => [button.current]);
          },
        };
      })}
    />
  );
}
