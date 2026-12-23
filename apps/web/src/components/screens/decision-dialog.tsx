'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** What a question asks: the decision in words and the button that takes it. */
export interface DecisionQuestion {
  title: string;
  intro: string;
  confirm: string;
}

/**
 * The question a single key opens before it decides anything (WCAG 2.2, 2.1.4): a stray press asks,
 * and only a second, deliberate one decides. Cancel holds the keyboard first, so the same key again,
 * or Enter pressed too soon, changes nothing. `children` are the facts that tell what is decided apart
 * from another of its kind, read out with the question.
 */
export function DecisionDialog({
  question,
  returnFocusTo,
  onConfirm,
  onClose,
  children,
}: {
  question: DecisionQuestion;
  returnFocusTo?: ReturnFocusTo;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        closeLabel={common('close')}
        {...(returnFocusTo === undefined ? {} : { returnFocusTo })}
      >
        <DialogHeader>
          <DialogTitle>{question.title}</DialogTitle>
          <DialogDescription asChild className="text-text flex flex-col gap-3">
            <div>
              <p className="text-text-muted">{question.intro}</p>
              {children}
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button onClick={onConfirm}>{question.confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
