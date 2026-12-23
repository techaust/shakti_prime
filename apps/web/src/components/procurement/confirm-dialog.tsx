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
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * Asks before something that is hard to take back: what will happen, in words, with Not now beside
 * the button that does it. The button stays held while the change runs, so a second press adds
 * nothing.
 */
export function ConfirmDialog({
  title,
  intro,
  confirm,
  danger = false,
  pending = false,
  failure,
  returnFocusTo,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  intro: string;
  confirm: string;
  danger?: boolean;
  pending?: boolean;
  failure?: CommandFailure | undefined;
  returnFocusTo: ReturnFocusTo;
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
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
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
          <Button variant={danger ? 'danger' : 'primary'} pending={pending} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
