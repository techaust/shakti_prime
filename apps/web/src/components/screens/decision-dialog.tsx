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

/** What a question asks: the decision in words and the button that takes it. */
export interface DecisionQuestion {
  title: string;
  intro: string;
  confirm: string;
}

/**
 * The question a single key opens before it decides anything (WCAG 2.2, 2.1.4): a stray press asks,
 * and only a second, deliberate one decides. Cancel holds the keyboard first, so the same key again,
 * or Enter pressed too soon, changes nothing.
 */
export function DecisionDialog({
  question,
  returnFocusTo,
  onConfirm,
  onClose,
}: {
  question: DecisionQuestion;
  returnFocusTo?: ReturnFocusTo;
  onConfirm: () => void;
  onClose: () => void;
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
          <DialogDescription>{question.intro}</DialogDescription>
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
