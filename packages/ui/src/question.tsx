'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from 'react';
import type { ChangedFactsProps } from './changed-facts';
import type { ReturnFocusTo } from './return-focus';
import { toast } from './toast';

/** The box for the reason, when the record must keep one. */
export interface QuestionReason {
  label: ReactNode;
  helper?: ReactNode;
  required: boolean;
  maxLength: number;
  /** What stands in the box when the question opens: a reason typed before, which was not kept. */
  typed?: string | undefined;
  /** Said under the box when it is needed and empty. */
  missingText: string;
}

/** One thing the act needs, which the caller keeps: a weight, a day, a month, one of a list. */
export interface QuestionField {
  label: ReactNode;
  helper?: ReactNode;
  /** One control of the kit that takes its name from a `Field`: `Input`, `DateInput`, `Select`. */
  control: ReactElement;
  /**
   * What is wrong with it as it stands, from the first drawing on; nothing when it is right. It is
   * said after a try, and the act does not run while there is one.
   */
  problem?: ReactNode;
}

export interface QuestionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question itself, naming the thing: "Cancel order SO-1184?". */
  title: ReactNode;
  /** What happens, and what does not come back. */
  detail: ReactNode;
  /** The act in its own words, "Cancel the order", never "Yes". */
  confirmLabel: ReactNode;
  /** The way out, "Keep the order"; it has the focus when the question opens, unless `field` does. */
  keepLabel: ReactNode;
  /** The act cannot be taken back: its button is in the danger colour. */
  serious?: boolean;
  /** The act is on its way: the question stays until it has an answer. */
  pending?: boolean;
  /** Why the act was refused; the question stays open. */
  error?: ReactNode;
  /**
   * What the question is about changed since it was opened: what is different now. What was written
   * stays, and the next press is of the facts shown here. It stands until then, so a press after it
   * that fails for another reason says that in `error` beside it.
   */
  changed?: ChangedFactsProps | undefined;
  /** Runs the act, with the reason without the spaces around it (empty when none is asked). */
  onConfirm: (reason: string) => void;
  /** Stands above the reason. The question opens on it, unless the act is serious. */
  field?: QuestionField;
  reason?: QuestionReason;
  /**
   * Where the focus goes after, when what opened the question has gone by then, as a menu's item
   * has (`return-focus.ts`): the menu's button.
   */
  returnFocusTo?: ReturnFocusTo;
  /**
   * Where the focus goes after, before what opened the question: when that is about to go with what
   * was done, or when the answer is a box to put right. Nowhere from here, it goes as always.
   */
  focusAfter?: ReturnFocusTo;
  /** The sentence for a question that could not be fetched. */
  failed: string;
}

const loadDialog = () => import('./question-dialog');

/** Runs `then` once the page has nothing else to do; the answer calls it off. */
function whenIdle(then: () => void): () => void {
  // Safari has no idle callback; by a second after the page is drawn its own work is done.
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(then, 1000);
    return () => {
      clearTimeout(timer);
    };
  }
  const idle = requestIdleCallback(then);
  return () => {
    cancelIdleCallback(idle);
  };
}

/**
 * A question before a serious action (docs/08-design-system.md §6). A page that may ask one carries
 * only these few lines; its dialog is fetched once the page is idle, so that it is there when it
 * is asked. One asked before that darkens the page at once and says that it is coming, and Escape
 * calls it off.
 */
export function Question(props: QuestionProps) {
  const { open, onOpenChange, title, failed } = props;
  const [Loaded, setLoaded] = useState<ComponentType<QuestionProps>>();
  const coming = open && Loaded === undefined;
  useEffect(
    () =>
      whenIdle(() => {
        // Nobody asked yet, so a failure is kept quiet; the next opening tries again.
        loadDialog().catch(() => undefined);
      }),
    [],
  );
  useEffect(() => {
    if (!coming) return undefined;
    let current = true;
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('keydown', leave);
    loadDialog().then(
      (m) => {
        if (current) setLoaded(() => m.QuestionDialog);
      },
      () => {
        if (!current) return;
        toast.error(failed);
        onOpenChange(false);
      },
    );
    return () => {
      current = false;
      document.removeEventListener('keydown', leave);
    };
  }, [coming, failed, onOpenChange]);
  if (Loaded !== undefined) return <Loaded {...props} />;
  return coming ? (
    <div role="status" className="bg-bg/70 fixed inset-0 z-50 grid place-items-center">
      <LoaderCircle
        aria-hidden
        className="text-text size-6 animate-spin motion-reduce:animate-none"
      />
      <span className="sr-only">{title}</span>
    </div>
  ) : null;
}
