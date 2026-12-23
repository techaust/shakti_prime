'use client';

import { useId, useRef, useState, type SubmitEvent } from 'react';
import { Button } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import { Field } from './field';
import { NeedsYouIcon } from './icons';
import { Textarea } from './input';
import type { QuestionProps } from './question';

/** The question's words, its reason and its two buttons; made anew each time it opens. */
function Asked({
  onOpenChange,
  title,
  detail,
  confirmLabel,
  keepLabel,
  serious = false,
  pending = false,
  error,
  onConfirm,
  reason,
  returnFocusTo,
}: QuestionProps) {
  const id = useId();
  const keep = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    // The question may stand inside a page's own form, which must not be sent with it.
    event.stopPropagation();
    if (pending) return;
    const given = text.trim();
    if (reason?.required === true && given === '') {
      setMissing(true);
      box.current?.focus();
      return;
    }
    onConfirm(given);
  };
  /** An act on its way cannot be stopped by closing the question, and a press beside it is no answer. */
  const stay = (event: Event) => {
    event.preventDefault();
  };
  return (
    <DialogContent
      role="alertdialog"
      returnFocusTo={returnFocusTo}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        keep.current?.focus();
      }}
      onInteractOutside={stay}
      onEscapeKeyDown={(event) => {
        if (pending) stay(event);
      }}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <DialogHeader className="pr-0">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        {reason === undefined ? null : (
          <Field
            id={id}
            label={reason.label}
            helper={reason.helper}
            error={missing ? reason.missingText : undefined}
          >
            <Textarea
              ref={box}
              name="reason"
              rows={3}
              maxLength={reason.maxLength}
              required={reason.required}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setMissing(false);
              }}
            />
          </Field>
        )}
        {error === undefined || error === null ? null : (
          <p role="alert" className="text-danger flex items-start gap-1.5">
            <NeedsYouIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}
        <DialogFooter>
          <Button
            ref={keep}
            variant="secondary"
            aria-disabled={pending || undefined}
            onClick={() => {
              if (!pending) onOpenChange(false);
            }}
          >
            {keepLabel}
          </Button>
          <Button type="submit" variant={serious ? 'danger' : 'primary'} pending={pending}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export function QuestionDialog(props: QuestionProps) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (open || props.pending !== true) props.onOpenChange(open);
      }}
    >
      <Asked {...props} />
    </Dialog>
  );
}
