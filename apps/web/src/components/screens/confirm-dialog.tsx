'use client';

// The questions a screen asks before it does what cannot be taken back. A screen fetches one when
// it is first asked, with `dynamic(..., { loading: () => null })`: without that empty loading
// state the part of the screen that asks is hidden while the question is fetched, and the button
// or box pressed loses the keyboard's place.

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
import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { FailureMessage } from './failure';
import { useCommand, type CommandFailure } from './use-command';

interface Question {
  title: string;
  /** What stops or is lost, and whether it can be put back. */
  body: string;
  /** The button that does it, named as the button that asked. */
  confirm: string;
  /** Where focus goes when the question closes; without it, back to what had it. */
  returnFocusTo?: ReturnFocusTo;
  onClose: () => void;
}

/** A question before a strong action, with the way out first in the tab order. */
function QuestionDialog({
  title,
  body,
  confirm,
  cancel,
  pending = false,
  failure,
  returnFocusTo,
  onConfirm,
  onClose,
}: Question & {
  cancel: string;
  pending?: boolean;
  failure?: CommandFailure | undefined;
  onConfirm: () => void;
}) {
  const common = useTranslations('common');
  // The dialog has no trigger of its own to go back to, so what held focus is read as it opens.
  const [asker] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo ?? (() => [asker])}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <FailureMessage failure={failure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {cancel}
          </Button>
          <Button variant="danger" pending={pending} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks before a command that cannot be taken back runs. Each opening has its own idempotency key
 * and shows only its own failure, so a double press acts once and an old refusal never greets the
 * next question.
 */
export function ConfirmCommand<I, T>({
  action,
  input,
  onDone,
  ...question
}: Question & {
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  input: I;
  onDone: (data: T) => void;
}) {
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(action);
  return (
    <QuestionDialog
      {...question}
      cancel={common('cancel')}
      pending={pending}
      failure={failure}
      onConfirm={() => {
        if (!pending) run(input, onDone);
      }}
    />
  );
}

/** Asks before changes nobody has saved are thrown away. */
export function LeaveQuestion({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const t = useTranslations('common.unsaved');
  return (
    <QuestionDialog
      title={t('title')}
      body={t('body')}
      confirm={t('leave')}
      cancel={t('keep')}
      onConfirm={onLeave}
      onClose={onStay}
    />
  );
}
