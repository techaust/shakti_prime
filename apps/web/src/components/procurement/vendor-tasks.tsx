'use client';

import type { ItemVendorDto, VendorContactDto, VendorDto, VendorQuoteDto } from '@shakti/contracts';
import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { setItemVendor } from '../../actions/procurement';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { useOpenFile } from '../files/use-open-file';
import { asked } from '../screens/asked';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import type { QuoteCompany } from './quote-form';
import type { OpenOrders } from './vendor-questions';

// The forms and the questions are fetched when the first one is opened, so the page carries none.
const VendorFormDialog = asked(() => import('./vendor-form').then((m) => m.VendorFormDialog));
const links = () => import('./vendor-links-form');
const ContactsDialog = asked(() => links().then((m) => m.ContactsDialog));
const ItemLinkDialog = asked(() => links().then((m) => m.ItemLinkDialog));
const QuoteFormDialog = asked(() => import('./quote-form').then((m) => m.QuoteFormDialog));
const questions = () => import('./vendor-questions');
const ArchiveQuestion = asked(() => questions().then((m) => m.ArchiveQuestion));
const WithdrawQuestion = asked(() => questions().then((m) => m.WithdrawQuestion));

/** What a button or a menu of the vendor's page does. */
export type VendorTask =
  | { do: 'details' | 'people' | 'item' | 'archive' | 'keepArchived' }
  | { do: 'quote'; itemId?: string }
  | { do: 'withdraw'; quote: Pick<VendorQuoteDto, 'id' | 'itemName'> }
  | { do: 'document'; fileId: string }
  | { do: 'addToList' | 'takeOff'; itemId: string; itemName: string };

interface Tasks {
  open: (task: VendorTask, returnFocusTo: ReturnFocusTo) => void;
  /** Why something without a form did not work. */
  trouble?: ReactNode;
  /** The list of what the vendor supplies, where the keyboard goes when a row has gone. */
  place: RefObject<HTMLDivElement | null>;
}

const TasksContext = createContext<Tasks>({
  open: () => undefined,
  place: { current: null },
});

/**
 * What the buttons of a vendor's page open, one at a time, wherever they stand on it: its details,
 * its people, an item it supplies, a quote and its document, and the questions before a quote is
 * withdrawn or the vendor archived. Each command checks again, and the page is then read anew. An
 * item is taken off without a question, since it can be added again, and one that only a quote names
 * is added so; the page and the keyboard keep their place. Both send the row as the page shows it:
 * where a colleague changed it meanwhile nothing is done, the place says what is new, and the page
 * is read again.
 */
export function VendorTasks({
  vendor,
  contacts,
  items,
  quoteCompanies,
  uploadLimit,
  openOrders,
  children,
}: {
  vendor: VendorDto;
  contacts: readonly VendorContactDto[];
  items: readonly ItemVendorDto[];
  /** The companies a quote may be recorded for; none for whoever records none. */
  quoteCompanies: readonly QuoteCompany[];
  uploadLimit: { contentTypes: readonly string[]; maxBytes: number };
  openOrders: OpenOrders;
  children: ReactNode;
}) {
  const t = useTranslations('procurement.vendorPage');
  const router = useRouter();
  const [task, setTask] = useState<VendorTask | undefined>();
  const [returnFocusTo, setReturnFocusTo] = useState<{ to: ReturnFocusTo }>({ to: () => [] });
  const link = useCommand(setItemVendor);
  /** What a colleague changed of a row before it was pressed; null while its words are fetched. */
  const [moved, setMoved] = useState<ReactNode>();
  const doc = useOpenFile();
  const { bar: place, acted } = useKeptPlace(items);

  const onClose = () => {
    setTask(undefined);
  };
  const onDone = (message: string) => {
    toast.success(message);
    onClose();
    router.refresh();
  };
  const opened = { returnFocusTo: returnFocusTo.to, onClose, onDone };
  const failure = link.failure ?? doc.failure;
  return (
    <TasksContext
      value={{
        open: (next, to) => {
          if (next.do === 'document') {
            doc.open(next.fileId);
            return;
          }
          if (next.do === 'addToList' || next.do === 'takeOff') {
            if (link.pending) return;
            const { itemId, itemName } = next;
            const supplies = next.do === 'addToList';
            const row = supplies ? undefined : items.find((item) => item.itemId === itemId);
            const seen = {
              supplies: row !== undefined,
              vendorItemCode: row?.vendorItemCode ?? null,
              isPreferred: row?.isPreferred ?? false,
            };
            link.run(
              { vendorId: vendor.id, itemId, supplies, seen },
              () => {
                acted();
                toast.success(t(supplies ? 'added' : 'takenOff', { item: itemName }));
                router.refresh();
              },
              {
                subject: `${next.do}:${itemId}`,
                onFailed: (failed) => {
                  if (failed.asRead === undefined) return;
                  setMoved(null);
                  router.refresh();
                  void import('./link-moved').then(
                    ({ LinkMoved }) => {
                      setMoved(<LinkMoved itemName={itemName} seen={seen} failure={failed} />);
                    },
                    () => {
                      setMoved(undefined);
                    },
                  );
                },
              },
            );
            return;
          }
          setReturnFocusTo({ to });
          setTask(next);
        },
        place,
        ...(failure === undefined
          ? {}
          : {
              trouble:
                failure.asRead !== undefined && moved !== undefined ? (
                  moved
                ) : (
                  <FailureMessage failure={failure} />
                ),
            }),
      }}
    >
      {children}
      {task?.do === 'details' ? <VendorFormDialog {...opened} vendor={vendor} /> : null}
      {task?.do === 'people' ? (
        <ContactsDialog
          {...opened}
          vendorId={vendor.id}
          vendorName={vendor.name}
          contacts={contacts}
        />
      ) : null}
      {task?.do === 'item' ? (
        <ItemLinkDialog
          {...opened}
          vendorId={vendor.id}
          vendorName={vendor.name}
          exclude={items.map((item) => item.itemId)}
        />
      ) : null}
      {task?.do === 'quote' ? (
        <QuoteFormDialog
          {...opened}
          vendor={vendor}
          items={items}
          itemId={task.itemId}
          companies={quoteCompanies}
          uploadLimit={uploadLimit}
        />
      ) : null}
      {task?.do === 'archive' ? (
        <ArchiveQuestion {...opened} vendor={vendor} openOrders={openOrders} />
      ) : null}
      {task?.do === 'keepArchived' ? <ArchiveQuestion {...opened} vendor={vendor} undone /> : null}
      {task?.do === 'withdraw' ? <WithdrawQuestion {...opened} quote={task.quote} /> : null}
    </TasksContext>
  );
}

/** A button of the page that opens one of its forms. */
export function VendorTaskButton({
  task,
  variant = 'secondary',
  children,
}: {
  task: VendorTask;
  variant?: 'primary' | 'secondary';
  children: ReactNode;
}) {
  const { open } = use(TasksContext);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      variant={variant}
      onClick={() => {
        open(task, () => [button.current]);
      }}
    >
      {children}
    </Button>
  );
}

/** One line of a menu of the page: a task, or another page. */
export type VendorMoreItem = { id: string; label: string; serious?: boolean } & (
  { task: VendorTask } | { href: string }
);

/** What else can be done, with the vendor or with one row of what it supplies. */
export function VendorMore({ label, items }: { label: string; items: readonly VendorMoreItem[] }) {
  const { open, place } = use(TasksContext);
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
            open(item.task, () => [button.current, place.current]);
          },
        };
      })}
    />
  );
}

/** What the vendor supplies: the keyboard stays here when a row is taken off it. */
export function SuppliesPlace({ label, children }: { label: string; children: ReactNode }) {
  const { place, trouble } = use(TasksContext);
  return (
    <div
      ref={place}
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-3 rounded-md"
    >
      {trouble}
      {children}
    </div>
  );
}
