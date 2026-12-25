'use client';

import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import { FormError } from '../form-error';
import { failedField } from './failed-field';
import type { CommandFailure } from './use-command';

/** Comes with a page that shows it, and with no other. */
const ReadAgain = lazy(() => import('./read-again').then((m) => ({ default: m.ReadAgain })));

/**
 * The sentence for a failed answer, from the catalogue, with the reference of an unexpected one
 * (docs/08-design-system.md §11). Announced as an alert, and again after each further failed try. A
 * page's own read that failed on our side (`firstFailure()`, which brings its sentence) offers to
 * read the page again.
 */
export function FailureMessage({ failure }: { failure: CommandFailure | undefined }) {
  const id = useId();
  const message = (
    <FormError
      id={id}
      errorKey={failure?.error}
      sentence={failure?.sentence}
      reference={failure?.reference}
      attempt={failure?.attempt ?? 0}
    />
  );
  // A reference stands for a fault that may pass; a refusal would only be refused again.
  if (failure?.sentence === undefined || failure.reference === undefined) return message;
  return (
    <div className="flex flex-col items-start gap-3">
      {message}
      <Suspense>
        <ReadAgain />
      </Suspense>
    </div>
  );
}

/**
 * A failure the server gives a field, as that field shows it (WEB-2, WCAG 3.3.1 and 4.1.3): read
 * out as an alert, and focus moved to the field's control, so a person who pressed Save hears what
 * is wrong and lands where the fix goes. Rendered afresh for each failed try (`attempt`), so a
 * further failure is read out and focused again. The control is the one the `Field` labels: its
 * error line is `<id>-error` (`fieldIds`). A file's box is out of the keyboard's reach, so there it
 * is the button that opens it (`Uploader`). It keeps the words it was first read out with.
 */
function FieldFailureSentence({ sentence }: { sentence: string }) {
  const [said] = useState(sentence);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const line = ref.current?.closest<HTMLElement>('[id$="-error"]');
    if (line === null || line === undefined) return;
    const id = line.id.slice(0, -'-error'.length);
    const control = document.getElementById(id);
    const reached =
      control?.tabIndex === -1
        ? document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)
        : null;
    (reached ?? control)?.focus();
  }, []);
  return (
    <span ref={ref} role="alert">
      {said}
    </span>
  );
}

/** The same line for a form that loads its words after the page (`failure-later.tsx`). */
export function FieldFailureLine({ failure }: { failure: CommandFailure }) {
  const sentence = useFailureSentence(failure);
  return sentence === undefined ? null : <FieldFailureSentence sentence={sentence} />;
}

/**
 * Where a form shows a failure: under the field it is about, when the form has that field, or
 * as one alert under the form. `fieldError(name)` is the sentence for the field, if it is the one.
 */
export function useFieldFailure(failure: CommandFailure | undefined, fields: readonly string[]) {
  const owner = failedField(failure, fields);
  const unsaid = owner !== undefined && failure?.sentence === undefined;
  const words = useErrorWords(unsaid ? failure?.error : undefined);
  const sentence =
    failure === undefined || owner === undefined
      ? undefined
      : (failure.sentence ?? words(failure.error, { reference: failure.reference }));
  return {
    fieldError: (name: string): ReactNode =>
      failure !== undefined && sentence !== undefined && owner === name ? (
        <FieldFailureSentence key={failure.attempt} sentence={sentence} />
      ) : undefined,
    /** The failure for the alert under the form: every failure no field of the form shows. */
    formFailure: owner === undefined ? failure : undefined,
  };
}

/**
 * The sentence for a failure, for a place that takes words alone (a question's own alert).
 * Undefined while there is no failure, or while its sentence is on its way.
 */
export function useFailureSentence(failure: CommandFailure | undefined): string | undefined {
  const words = useErrorWords(failure?.sentence === undefined ? failure?.error : undefined);
  if (failure === undefined) return undefined;
  return failure.sentence ?? words(failure.error, { reference: failure.reference });
}

/**
 * Why a record is as it is, in the catalogue's words (a file that was refused, a suggestion that
 * could not run): part of what the page says, not the answer to a press, so it is no alert. The
 * page sends the ones it opens with (`PageErrorSentences`).
 */
export function ErrorFact({ reason }: { reason: string }) {
  return useErrorWords(reason)(reason, { fact: true });
}
