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
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * A dialog with a form, its title, words, fields, failure and buttons (R2's dialogs too). It is
 * drawn when its button is pressed, and gives the keyboard back to that button when it closes.
 */
export function FormDialog({
  id,
  title,
  intro,
  confirm,
  danger = false,
  pending,
  failure,
  disabled = false,
  onSubmit,
  onClose,
  returnFocusTo,
  children,
}: {
  id: string;
  title: string;
  intro: string;
  confirm: string;
  danger?: boolean;
  pending: boolean;
  failure: CommandFailure | undefined;
  disabled?: boolean;
  onSubmit: (data: FormData) => void;
  onClose: () => void;
  /** Where the keyboard goes after, when what opened the form has gone by then, as a menu's item. */
  returnFocusTo?: ReturnFocusTo;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  const [opener] = useState(() => document.activeElement);
  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit(new FormData(e.currentTarget));
  }
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={common('close')}
        returnFocusTo={returnFocusTo ?? (() => [opener instanceof HTMLElement ? opener : null])}
      >
        <form id={id} onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{intro}</DialogDescription>
          </DialogHeader>
          {children}
          {failure === undefined ? null : <FailureMessage failure={failure} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button
              type="submit"
              variant={danger ? 'danger' : 'primary'}
              pending={pending}
              disabled={disabled}
            >
              {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
