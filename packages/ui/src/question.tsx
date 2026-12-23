'use client';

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

/**
 * A question before a serious action (docs/08-design-system.md §6). Its dialog is fetched when it
 * first opens, so a page that may ask one carries only these few lines.
 */
export function Question(props: QuestionProps) {
  const { open, onOpenChange, failed } = props;
  const [Loaded, setLoaded] = useState<ComponentType<QuestionProps>>();
  useEffect(() => {
    if (!open || Loaded !== undefined) return undefined;
    let current = true;
    import('./question-dialog').then(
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
    };
  }, [open, Loaded, failed, onOpenChange]);
  return Loaded === undefined ? null : <Loaded {...props} />;
}
