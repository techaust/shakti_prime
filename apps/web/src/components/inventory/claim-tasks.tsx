'use client';

import type { CustomerProductDto, HubDto, VendorListRowDto } from '@shakti/contracts';
import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, use, useRef, useState, type ReactNode, type RefObject } from 'react';
import { rejectWarrantyClaim } from '../../actions/warranty';
import type { ClaimAct } from '../../screens/warranty';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { FailureWords } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useInBrowser } from './use-in-browser';

// Each form is fetched when it is first opened.
const forms = () => import('./claim-dialogs');
const loading = () => null;
const FindDialog = dynamic(() => forms().then((m) => m.FindDialog), { loading });
const ReplaceDialog = dynamic(() => forms().then((m) => m.ReplaceDialog), { loading });
const SendDialog = dynamic(() => forms().then((m) => m.SendDialog), { loading });
const AnswerDialog = dynamic(() => forms().then((m) => m.AnswerDialog), { loading });

/** The claim's facts its forms need, and what each chooses from. */
export interface ClaimFacts {
  id: string;
  entityId: number;
  claimNo: string;
  /** The customer, or that the reader may not know them. */
  customer: string;
  itemName: string | null;
  vendor: string | null;
  /** The faulty one is in a quarantine bin already. */
  faultyBack: boolean;
  /** Changes with every step, so that the keyboard finds its place again. */
  state: string;
  /** What the customer has from the company, while the faulty one is still to find. */
  products: readonly CustomerProductDto[];
  hubs: readonly HubDto[];
  vendors: readonly VendorListRowDto[];
}

type Task = ClaimAct | 'turn_down';

const TasksContext = createContext<{
  open: (task: Task, returnFocusTo: ReturnFocusTo) => void;
  place: RefObject<HTMLDivElement | null>;
}>({ open: () => undefined, place: { current: null } });

export interface ClaimAskProps {
  claim: ClaimFacts;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (message: string) => void;
}

/**
 * The forms of a claim's page, one open at a time, for the buttons anywhere on it: the faulty
 * product, its replacement, sending it to the vendor, the vendor's answer, and turning the claim
 * down. Each command checks again, and the page is read anew with what the claim now is. `start`
 * is the one the list's button asked for.
 */
export function ClaimTasks({
  claim,
  start,
  children,
}: {
  claim: ClaimFacts;
  start: ClaimAct | undefined;
  children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const { bar: place, acted } = useKeptPlace(claim);
  const [asked, setTask] = useState<Task | undefined>(start);
  const task = useInBrowser() ? asked : undefined;
  const [focus, setFocus] = useState<{ to: ReturnFocusTo }>({ to: () => [place.current] });
  const close = () => {
    // The address asked for the form once; the page read again does not open it again.
    if (window.location.search.includes('act=')) {
      window.history.replaceState(null, '', `${path}?company=${String(claim.entityId)}`);
    }
    setTask(undefined);
  };
  const ask: ClaimAskProps = {
    claim,
    returnFocusTo: focus.to,
    onClose: close,
    onDone: (message) => {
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
      }}
    >
      {children}
      {task === 'find' ? <FindDialog {...ask} /> : null}
      {task === 'replace' ? <ReplaceDialog {...ask} /> : null}
      {task === 'send' ? <SendDialog {...ask} /> : null}
      {task === 'answer' ? <AnswerDialog {...ask} /> : null}
      {task === 'turn_down' ? <TurnDownQuestion {...ask} /> : null}
    </TasksContext>
  );
}

function TurnDownQuestion({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const reject = useCommand(rejectWarrantyClaim);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('turnDownTitle')}
      detail={t('turnDownNote', { customer: claim.customer })}
      confirmLabel={t('turnDown')}
      keepLabel={t('keep')}
      serious
      pending={reject.pending}
      error={reject.failure === undefined ? undefined : <FailureWords failure={reject.failure} />}
      returnFocusTo={returnFocusTo}
      failed={t('notOpened')}
      reason={{
        label: t('why'),
        helper: t('whyNote'),
        required: true,
        maxLength: 300,
        missingText: t('whyMissing'),
      }}
      onConfirm={(rejectedReason) => {
        reject.run({ entityId: claim.entityId, claimId: claim.id, rejectedReason }, () => {
          onDone(t('turnedDown'));
        });
      }}
    />
  );
}

/** What waits for the person: the keyboard comes back here when a finished step takes its button. */
export function ClaimPlace({ label, children }: { label: string; children: ReactNode }) {
  const { place } = use(TasksContext);
  return (
    <div
      ref={place}
      role="group"
      aria-label={label}
      tabIndex={-1}
      // With nothing to wait for it takes no room, and still holds the keyboard's place.
      className="rounded-xl empty:absolute"
    >
      {children}
    </div>
  );
}

/** The band's button, which opens the form of its step. */
export function ClaimTaskButton({ task, children }: { task: ClaimAct; children: ReactNode }) {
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

/** Turning the claim down, under More: it cannot be opened again. */
export function ClaimMore({ label }: { label: string }) {
  const { open } = use(TasksContext);
  const t = useTranslations('warranty.ask');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MoreMenu
      label={label}
      failed={shell('moreFailed')}
      buttonRef={button}
      items={[
        {
          id: 'turn-down',
          label: t('turnDownThis'),
          serious: true,
          onSelect: () => {
            open('turn_down', () => [button.current]);
          },
        },
      ]}
    />
  );
}
