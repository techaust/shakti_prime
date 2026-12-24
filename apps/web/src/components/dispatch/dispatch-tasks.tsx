'use client';

import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DispatchAct } from '../../screens/dispatch';
import type { UploadLimitView } from '../companies/branding-dialog';
import { useOpenFile } from '../files/use-open-file';
import { useInBrowser } from '../inventory/use-in-browser';
import { FailureMessage } from '../screens/failure';
import type { DispatchFacts } from './dispatch-dialogs';
import { useKeptPlace } from './use-kept-place';

// Each form is fetched when it is first opened.
const forms = () => import('./dispatch-dialogs');
const ReadyDialog = dynamic(() => forms().then((m) => m.ReadyDialog));
const EwayDialog = dynamic(() => forms().then((m) => m.EwayDialog));
const DepartDialog = dynamic(() => forms().then((m) => m.DepartDialog));
const DeliverDialog = dynamic(() => forms().then((m) => m.DeliverDialog));
const CancelDialog = dynamic(() => forms().then((m) => m.CancelDialog));
const LabelsDialog = dynamic(() =>
  import('../inventory/labels-dialog').then((m) => m.LabelsDialog),
);

type Task = DispatchAct | 'cancel' | 'labels';

interface Tasks {
  open: (task: Task, returnFocusTo: ReturnFocusTo) => void;
  openFile: (fileId: string) => void;
  openingFile: boolean;
  /** Why a file did not open, for the place to say. */
  fileFailure?: ReactNode;
  /** What waits for the person, where the keyboard goes when its button goes with what it did. */
  place: RefObject<HTMLDivElement | null>;
}

const TasksContext = createContext<Tasks>({
  open: () => undefined,
  openFile: () => undefined,
  openingFile: false,
  place: { current: null },
});

/**
 * The forms of a dispatch's page, one open at a time, for the buttons anywhere on it: marking it
 * ready, its e-way bill, sending it off, its arrival, its labels and cancelling it. Each command
 * checks again, and the page is read anew with what the dispatch now is. `start` is the form the
 * list's own button asked for.
 */
export function DispatchTasks({
  dispatch,
  packageIds,
  photoLimit,
  start,
  children,
}: {
  dispatch: DispatchFacts;
  /** The packages it was packed in, for their labels (INV-07). */
  packageIds: string[];
  photoLimit: UploadLimitView;
  start: DispatchAct | undefined;
  children: ReactNode;
}) {
  const labels = useTranslations('inventory.labels');
  const router = useRouter();
  const path = usePathname();
  const file = useOpenFile();
  const { bar: place, acted } = useKeptPlace(dispatch);
  const [asked, setTask] = useState<Task | undefined>(start);
  // A form the address asks for opens in the browser alone: a dialog is not in the server's page.
  const task = useInBrowser() ? asked : undefined;
  const [returnFocusTo, setReturnFocusTo] = useState<{ to: ReturnFocusTo }>({
    to: () => [place.current],
  });
  /** The address asked for the form once; the page read again does not open it again. */
  const forget = () => {
    if (window.location.search !== '') window.history.replaceState(null, '', path);
  };
  const close = () => {
    forget();
    setTask(undefined);
  };
  const done = (message: string) => {
    toast.success(message);
    acted();
    close();
    router.refresh();
  };
  const form = { dispatch, returnFocusTo: returnFocusTo.to, onClose: close, onDone: done };
  const packages = packageIds.length;
  return (
    <TasksContext
      value={{
        open: (next, to) => {
          setReturnFocusTo({ to });
          setTask(next);
        },
        openFile: file.open,
        openingFile: file.opening,
        fileFailure:
          file.failure === undefined ? undefined : <FailureMessage failure={file.failure} />,
        place,
      }}
    >
      {children}
      {task === 'ready' ? <ReadyDialog {...form} /> : null}
      {task === 'eway' ? <EwayDialog {...form} /> : null}
      {task === 'depart' ? <DepartDialog {...form} /> : null}
      {task === 'deliver' ? <DeliverDialog {...form} limit={photoLimit} /> : null}
      {task === 'cancel' ? <CancelDialog {...form} /> : null}
      {task === 'labels' ? (
        <LabelsDialog
          mode="either"
          entityId={dispatch.entityId}
          labelKind="package"
          ids={packageIds}
          title={labels('printPackagesTitle', { number: dispatch.dispatchNo })}
          intro={labels('printPackagesIntro', { count: packages })}
          returnFocusTo={returnFocusTo.to}
          onClose={close}
        />
      ) : null}
    </TasksContext>
  );
}

/** What waits for the person: the keyboard comes back here when a finished step takes its button. */
export function DispatchPlace({ label, children }: { label: string; children: ReactNode }) {
  const { place, fileFailure } = use(TasksContext);
  return (
    <div
      ref={place}
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-xl"
    >
      {children}
      {fileFailure}
    </div>
  );
}

/** A button that opens one of the dispatch's forms. */
export function TaskButton({
  task,
  variant = 'primary',
  children,
}: {
  task: DispatchAct;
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

/** A button that opens a file kept with the dispatch: its challan. */
export function OpenFileButton({ fileId, children }: { fileId: string; children: ReactNode }) {
  const { openFile, openingFile } = use(TasksContext);
  return (
    <Button
      variant="secondary"
      pending={openingFile}
      onClick={() => {
        openFile(fileId);
      }}
    >
      {children}
    </Button>
  );
}

/** One line of the dispatch's More: a form, a file or another page. */
export type DispatchMoreItem = { id: string; label: string; serious?: boolean } & (
  { task: Task } | { fileId: string } | { href: string }
);

/** The rest of what a person may do with the dispatch. */
export function DispatchMore({
  label,
  items,
}: {
  label: string;
  items: readonly DispatchMoreItem[];
}) {
  const { open, openFile } = use(TasksContext);
  const t = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MoreMenu
      label={label}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      buttonRef={button}
      items={items.map((item): MoreItem => {
        const { id, label: name, serious } = item;
        const base = { id, label: name, ...(serious === undefined ? {} : { serious }) };
        if ('href' in item) return { ...base, href: item.href };
        return {
          ...base,
          onSelect: () => {
            if ('fileId' in item) openFile(item.fileId);
            else open(item.task, () => [button.current]);
          },
        };
      })}
    />
  );
}
