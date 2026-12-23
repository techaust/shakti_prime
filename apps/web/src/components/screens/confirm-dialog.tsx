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
import { useEffect, useEffectEvent, useState, type ReactNode, type SyntheticEvent } from 'react';
import type { ActionResult } from '../../actions/result';
import { FailureMessage } from './failure';
import { useCommand, type CommandFailure } from './use-command';

/**
 * The question before a step that changes much on one press: what it is about and what follows,
 * the way back first, then the step. It stays open while the step runs, which a second press does
 * not start again and Cancel, the corner button and Escape no longer stop, so no question is put
 * away as if its step had not happened; and it shows why the step failed. Its words come from the
 * screen that asks. A screen that fetches it on first use does so with `loading: () => null`:
 * without it the page's grey outline would show in place of the page while the question arrives.
 */
export function ConfirmDialog({
  title,
  children,
  submitLabel,
  cancelLabel,
  closeLabel,
  danger = false,
  pending = false,
  failure,
  returnFocusTo,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  submitLabel: string;
  cancelLabel: string;
  /** The corner button's name, another word than `cancelLabel`: the two are read out apart. */
  closeLabel: string;
  /** Whether the step takes something away. */
  danger?: boolean;
  pending?: boolean;
  failure?: CommandFailure | undefined;
  returnFocusTo: ReturnFocusTo;
  onConfirm: () => void;
  onClose: () => void;
}) {
  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    // React hands the event on to a form this is shown in, which would save itself.
    e.stopPropagation();
    if (!pending) onConfirm();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{children}</DialogDescription>
          </DialogHeader>
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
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
  title,
  body,
  confirm,
  action,
  input,
  returnFocusTo,
  onDone,
  onRefused,
  onClose,
}: {
  title: string;
  /** What stops or is lost, and whether it can be put back. */
  body: string;
  /** The button that does it, named as the button that asked. */
  confirm: string;
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  input: I;
  returnFocusTo: ReturnFocusTo;
  onDone: (data: T) => void;
  /** Not done, perhaps because someone else changed it first; the question stays and says why. */
  onRefused?: () => void;
  onClose: () => void;
}) {
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(action);
  const refused = useEffectEvent(() => onRefused?.());
  useEffect(() => {
    if (failure !== undefined) refused();
  }, [failure]);
  return (
    <ConfirmDialog
      title={title}
      submitLabel={confirm}
      cancelLabel={common('cancel')}
      closeLabel={common('close')}
      danger
      pending={pending}
      failure={failure}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run(input, onDone);
      }}
      onClose={onClose}
    >
      {body}
    </ConfirmDialog>
  );
}

/** Asks before changes nobody has saved are thrown away (`useLeaveGuard`). */
export function LeaveQuestion({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const t = useTranslations('common.unsaved');
  const common = useTranslations('common');
  // Asked from many places, so what held focus is read as it opens. A link in the phone's menu
  // goes with the menu, and then the page's own content takes the keyboard's place.
  const [asker] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  return (
    <ConfirmDialog
      title={t('title')}
      submitLabel={t('leave')}
      cancelLabel={t('keep')}
      closeLabel={common('close')}
      danger
      returnFocusTo={() => [
        asker === document.body ? null : asker,
        document.getElementById('main-content'),
      ]}
      onConfirm={onLeave}
      onClose={onStay}
    >
      {t('body')}
    </ConfirmDialog>
  );
}
