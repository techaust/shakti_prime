'use client';

import { useId, useRef, useState, type RefObject, type SubmitEvent } from 'react';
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
import { roomForButtons } from './join';
import type { QuestionProps } from './question';

/** What is asked: its words, its reason and its two buttons. It is made anew at each opening. */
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
  keep,
}: QuestionProps & { keep: RefObject<HTMLButtonElement | null> }) {
  const id = useId();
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
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <DialogHeader className="pr-0">
        <DialogTitle className="text-question break-words">{title}</DialogTitle>
        <DialogDescription className="break-words">{detail}</DialogDescription>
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
          <span className="min-w-0 break-words">{error}</span>
        </p>
      )}
      <DialogFooter className={roomForButtons}>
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
  );
}

export function QuestionDialog(props: QuestionProps) {
  const { open, onOpenChange, pending = false, returnFocusTo } = props;
  const keep = useRef<HTMLButtonElement>(null);
  // Radix gives the focus back to a dialog's own trigger, and a question has none.
  const opener = useRef<Element | null>(null);
  const stay = (event: Event) => {
    event.preventDefault();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // An act on its way cannot be stopped by closing the question.
        if (next || !pending) onOpenChange(next);
      }}
    >
      <DialogContent
        role="alertdialog"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement;
          event.preventDefault();
          keep.current?.focus();
        }}
        returnFocusTo={() => [
          opener.current instanceof HTMLElement ? opener.current : null,
          ...(returnFocusTo?.() ?? []),
        ]}
        // A press beside it is no answer, and would lose a reason half written.
        onInteractOutside={stay}
      >
        <Asked {...props} keep={keep} />
      </DialogContent>
    </Dialog>
  );
}
