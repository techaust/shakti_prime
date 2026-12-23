'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type { ReturnFocusTo } from './return-focus';
import { toast } from './toast';

/** The box for the reason, when the record must keep one. */
export interface QuestionReason {
  label: ReactNode;
  helper?: ReactNode;
  required: boolean;
  maxLength: number;
  /** Said under the box when it is needed and empty. */
  missingText: string;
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
  /** The way out, "Keep the order"; it has the focus when the question opens. */
  keepLabel: ReactNode;
  /** The act cannot be taken back: its button is in the danger colour. */
  serious?: boolean;
  /** The act is on its way: the question stays until it has an answer. */
  pending?: boolean;
  /** Why the act was refused; the question stays open. */
  error?: ReactNode;
  /** Runs the act, with the reason without the spaces around it (empty when none is asked). */
  onConfirm: (reason: string) => void;
  reason?: QuestionReason;
  /**
   * Where the focus goes after, when what opened the question has gone by then, as a menu's item
   * has (`return-focus.ts`): the menu's button.
   */
  returnFocusTo?: ReturnFocusTo;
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
