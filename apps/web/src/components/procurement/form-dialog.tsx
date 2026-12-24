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
import { useLeaveGuard } from '../screens/use-leave-guard';

/** What each form of a vendor's page is given by the page that opens it. */
export interface OpenedForm {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** It is saved; `message` says what. */
  onDone: (message: string) => void;
}

/**
 * A short form in a dialog: its words, its boxes and its two buttons. Once something in it was
 * changed, closing it asks first, whichever way it is closed, and so does leaving the page.
 */
export function FormDialog({
  title,
  intro,
  submitLabel,
  pending,
  changed = false,
  returnFocusTo,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  intro: string;
  submitLabel: string;
  pending: boolean;
  /** What changed that no box says: a person taken off, an item chosen. */
  changed?: boolean;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  const [typed, setTyped] = useState(false);
  const guard = useLeaveGuard(typed || changed);
  const close = () => {
    guard.ask(onClose);
  };
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <form
            onSubmit={onSubmit}
            onChange={() => {
              setTyped(true);
            }}
            className="flex flex-col gap-4"
            noValidate
          >
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{intro}</DialogDescription>
            </DialogHeader>
            {children}
            <DialogFooter>
              <Button variant="secondary" onClick={close}>
                {common('cancel')}
              </Button>
              <Button type="submit" pending={pending}>
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {guard.question}
    </>
  );
}
