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
import type { ReactNode, SyntheticEvent } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useFormChanges } from './form-changes';

/**
 * A short form of the settings in a dialog: its title, its boxes, what went wrong, Cancel and the
 * one button that saves. What was typed is asked about before it is lost, by Cancel, the corner
 * button, Escape, Back or a link; and nothing closes the dialog while it saves.
 */
export function FormDialog({
  title,
  intro,
  submitLabel,
  pending,
  failure,
  returnFocusTo,
  onSubmit,
  onClose,
  changed = false,
  canSubmit = true,
  asks,
  children,
}: {
  title: ReactNode;
  intro?: ReactNode;
  submitLabel: ReactNode;
  pending: boolean;
  /** What no box of the form shows by itself. */
  failure: CommandFailure | undefined;
  returnFocusTo: ReturnFocusTo;
  onSubmit: (data: FormData) => void;
  onClose: () => void;
  /** Something changed that is no box of the form, such as a line taken out of a list. */
  changed?: boolean;
  /** Not while what the form needs is still being read. */
  canSubmit?: boolean;
  /** A question about what was typed, over the form: outside it, since it is a form of its own. */
  asks?: ReactNode;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  const { changes, ref, onInput } = useFormChanges();
  const guard = useLeaveGuard(changes > 0 || changed);
  const leave = () => {
    if (!pending) guard.ask(onClose);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) leave();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form
          // Drawn afresh once its boxes are there, so that the changes are counted from them.
          key={canSubmit ? 'ready' : 'coming'}
          onSubmit={(e: SyntheticEvent<HTMLFormElement>) => {
            e.preventDefault();
            if (!pending && canSubmit) onSubmit(new FormData(e.currentTarget));
          }}
          className="flex flex-col gap-4"
          noValidate
          ref={ref}
          onInput={onInput}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {intro === undefined ? null : <DialogDescription>{intro}</DialogDescription>}
          </DialogHeader>
          {children}
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={leave}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending} disabled={!canSubmit}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
        {asks}
        {guard.question}
      </DialogContent>
    </Dialog>
  );
}
