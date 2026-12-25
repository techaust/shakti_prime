'use client';

import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, use, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cancelReturn, receiveReturn } from '../../actions/returns';
import type { ReturnAct } from '../../screens/returns';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { AskedForm } from '../inventory/asked-form';
import { useInBrowser } from '../inventory/use-in-browser';
import { FailureWords } from '../screens/save-failure';
import { useCommand } from '../screens/use-command';
import { useReturnAsRead, type ShownLine } from './use-return-as-read';

// The form is fetched when it is first opened.
const loadSend = () => import('./send-dialog');

/** The return facts its questions need. */
export interface ReturnFacts {
  id: string;
  entityId: number;
  returnNo: number;
  kind: 'customer' | 'supplier';
  /** The customer it comes from, or the vendor it goes to. */
  party: string;
  /** What the page shows of the goods: a question is about these. */
  lines: readonly ShownLine[];
  /** Changes with every step, so that the keyboard finds its place again. */
  state: string;
}

type Task = ReturnAct | 'cancel';

const TasksContext = createContext<{
  open: (task: Task, returnFocusTo: ReturnFocusTo) => void;
  place: RefObject<HTMLDivElement | null>;
  acted: () => void;
}>({ open: () => undefined, place: { current: null }, acted: () => undefined });

/** Told when a step is done beside the questions: the keyboard then keeps its place on the page. */
export const useReturnActed = () => use(TasksContext).acted;

/**
 * The questions of a return's page, one open at a time, for the buttons anywhere on it: taking the
 * goods in, sending them to the vendor and cancelling. Each command checks again, and the page is
 * read anew with what the return now is. `start` is the one the list's button asked for.
 */
export function ReturnTasks({
  ret,
  start,
  children,
}: {
  ret: ReturnFacts;
  start: ReturnAct | undefined;
  children: ReactNode;
}) {
  const t = useTranslations('returns.ask');
  const router = useRouter();
  const path = usePathname();
  const { bar: place, acted } = useKeptPlace(ret);
  const [asked, setTask] = useState<Task | undefined>(start);
  const task = useInBrowser() ? asked : undefined;
  const [focus, setFocus] = useState<{ to: ReturnFocusTo }>({ to: () => [place.current] });
  const close = () => {
    // The address asked for the question once; the page read again does not open it again.
    if (window.location.search !== '') window.history.replaceState(null, '', path);
    setTask(undefined);
  };
  const ask = {
    ret,
    returnFocusTo: focus.to,
    onClose: close,
    onDone: (message: string) => {
      toast.success(message);
      acted();
      close();
      router.refresh();
    },
  };
  return (
    <TasksContext
      value={{
        open: (next, to) => {
          setFocus({ to });
          setTask(next);
        },
        place,
        acted,
      }}
    >
      {children}
      {task === 'receive' ? <ReceiveQuestion {...ask} /> : null}
      {task === 'send' ? (
        <AskedForm load={loadSend} coming={t('send')} failed={t('notOpened')} onClose={close}>
          {({ SendDialog }) => <SendDialog {...ask} />}
        </AskedForm>
      ) : null}
      {task === 'cancel' ? <CancelQuestion {...ask} /> : null}
    </TasksContext>
  );
}

export interface ReturnAskProps {
  ret: ReturnFacts;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (message: string) => void;
}

function ReceiveQuestion({ ret, returnFocusTo, onClose, onDone }: ReturnAskProps) {
  const t = useTranslations('returns.ask');
  const receive = useCommand(receiveReturn);
  const { seen, changed, otherFailure } = useReturnAsRead(ret.lines, receive.failure);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('receiveTitle')}
      detail={t('receiveNote')}
      confirmLabel={t('receive')}
      keepLabel={t('notYet')}
      pending={receive.pending}
      error={otherFailure === undefined ? undefined : <FailureWords failure={otherFailure} />}
      changed={changed}
      returnFocusTo={returnFocusTo}
      failed={t('notOpened')}
      onConfirm={() => {
        receive.run({ entityId: ret.entityId, returnId: ret.id, seen }, () => {
          onDone(t('received'));
        });
      }}
    />
  );
}

function CancelQuestion({ ret, returnFocusTo, onClose, onDone }: ReturnAskProps) {
  const t = useTranslations('returns.ask');
  const cancel = useCommand(cancelReturn);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('cancelTitle', { number: String(ret.returnNo) })}
      detail={t('cancelNote')}
      confirmLabel={t('cancel')}
      keepLabel={t('keep')}
      serious
      pending={cancel.pending}
      error={cancel.failure === undefined ? undefined : <FailureWords failure={cancel.failure} />}
      returnFocusTo={returnFocusTo}
      failed={t('notOpened')}
      reason={{
        label: t('cancelWhy'),
        required: true,
        maxLength: 300,
        missingText: t('whyMissing'),
      }}
      onConfirm={(reason) => {
        cancel.run({ entityId: ret.entityId, returnId: ret.id, kind: ret.kind, reason }, () => {
          onDone(t('cancelled', { number: String(ret.returnNo) }));
        });
      }}
    />
  );
}

/** What waits for the person: the keyboard comes back here when a finished step takes its button. */
export function ReturnPlace({ label, children }: { label: string; children: ReactNode }) {
  const { place } = use(TasksContext);
  return (
    <div
      ref={place}
      role="group"
      aria-label={label}
      tabIndex={-1}
      // With nothing to wait for it takes no room and draws no ring, and still holds the
      // keyboard's place.
      className="rounded-xl empty:absolute empty:outline-none"
    >
      {children}
    </div>
  );
}

/** The band's button, which opens a question. */
export function ReturnTaskButton({ task, children }: { task: ReturnAct; children: ReactNode }) {
  const { open } = use(TasksContext);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      onClick={() => {
        open(task, () => [button.current]);
      }}
    >
      {children}
    </Button>
  );
}

/** Cancelling, under More: nothing has moved yet, and it does not come back. */
export function ReturnMore({ label }: { label: string }) {
  const { open } = use(TasksContext);
  const t = useTranslations('returns.ask');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MoreMenu
      label={label}
      failed={shell('moreFailed')}
      buttonRef={button}
      items={[
        {
          id: 'cancel',
          label: t('cancelThis'),
          serious: true,
          onSelect: () => {
            open('cancel', () => [button.current]);
          },
        },
      ]}
    />
  );
}
