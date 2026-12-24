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
import type { ReactNode, SyntheticEvent } from 'react';
import { FailureMessage } from './failure';
import type { CommandFailure } from './use-command';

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
