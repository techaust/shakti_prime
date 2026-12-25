'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SubmitEvent,
} from 'react';
import { Button } from './button';
import { ChangedFacts } from './changed-facts';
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

const hasWords = (words: ReactNode) =>
  words !== undefined && words !== null && words !== false && words !== '';

/** All that is asked; `failed` is said by `Question`, when it could not fetch this. */
type Asks = Omit<QuestionProps, 'failed'> & Partial<Pick<QuestionProps, 'failed'>>;

/** The caller's own control, by the id its `Field` gives it. */
const focusField = (id: string) => document.getElementById(id)?.focus();

/** What is asked: its words, its field, its reason and its two buttons. It is made anew at each opening. */
function Asked({
  onOpenChange,
  title,
  detail,
  confirmLabel,
  keepLabel,
  serious = false,
  pending = false,
  error,
  changed,
  onConfirm,
  field,
  reason,
  keep,
  fieldId,
}: Asks & { keep: RefObject<HTMLButtonElement | null>; fieldId: string }) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const [tries, setTries] = useState(0);
  const wrong = hasWords(field?.problem);

  // The server may find something wrong with it later, while the question waits.
  const fieldBox = useRef<HTMLDivElement>(null);
  const said = tries > 0 && wrong;
  useEffect(() => {
    if (said && fieldBox.current?.contains(document.activeElement) !== true) focusField(fieldId);
  }, [said, fieldId]);

  // After a try the focus may already be in the box that is wrong, and nothing would be read out:
  // the sentence says itself, anew at each try.
  const aloud = (words: ReactNode) => (
    <span key={tries} role="alert">
      {words}
    </span>
  );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    // The question may stand inside a page's own form, which must not be sent with it.
    event.stopPropagation();
    if (pending) return;
    const given = text.trim();
    const unsaid = reason?.required === true && given === '';
    setTries((n) => n + 1);
    setMissing(unsaid);
    // Both say what is wrong at once, and the focus goes to the first.
    if (wrong) focusField(fieldId);
    else if (unsaid) box.current?.focus();
    if (wrong || unsaid) return;
    onConfirm(given);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <DialogHeader className="pr-0">
        <DialogTitle className="text-question break-words">{title}</DialogTitle>
        <DialogDescription className="break-words">{detail}</DialogDescription>
      </DialogHeader>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      {field === undefined ? null : (
        <div ref={fieldBox}>
          <Field
            id={fieldId}
            label={field.label}
            helper={field.helper}
            error={said ? aloud(field.problem) : undefined}
          >
            {field.control}
          </Field>
        </div>
      )}
      {reason === undefined ? null : (
        <Field
          id={id}
          label={reason.label}
          helper={reason.helper}
          error={missing ? aloud(reason.missingText) : undefined}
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

/**
 * The question itself, for a part that is fetched as a whole when it is asked (`asked()`): its page
 * then carries neither. Everybody else draws `Question`, which fetches this.
 */
export function QuestionDialog(props: Asks) {
  const { open, onOpenChange, pending = false, serious = false, field } = props;
  const fieldId = `${useId()}-field`;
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
          // A serious act keeps the way out first: a hurried Enter in a box would run it.
          if (field === undefined || serious) keep.current?.focus();
          else focusField(fieldId);
        }}
        returnFocusTo={() => [
          ...(props.focusAfter?.() ?? []),
          opener.current instanceof HTMLElement ? opener.current : null,
          ...(props.returnFocusTo?.() ?? []),
        ]}
        // A press beside it is no answer, and would lose a reason half written.
        onInteractOutside={stay}
      >
        <Asked {...props} keep={keep} fieldId={fieldId} />
      </DialogContent>
    </Dialog>
  );
}
