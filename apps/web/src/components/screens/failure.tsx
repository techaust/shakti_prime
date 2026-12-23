'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isShortError } from '../../i18n/short-errors';
import { useErrorWords } from '../../i18n/use-error-words';
import { FormError } from '../form';
import type { CommandFailure } from './use-command';

/**
 * The sentence for a failed answer, from the catalogue, with the reference of an unexpected one
 * (docs/08-design-system.md §11). Announced as an alert, and again after each further failed try.
 */
export function FailureMessage({ failure }: { failure: CommandFailure | undefined }) {
  const id = useId();
  return (
    <FormError
      id={id}
      errorKey={failure?.error}
      sentence={failure?.sentence}
      reference={failure?.reference}
      attempt={failure?.attempt ?? 0}
    />
  );
}

/**
 * A failure the server gives a field, as that field shows it (WEB-2, WCAG 3.3.1 and 4.1.3): read
 * out as an alert, and focus moved to the field's control, so a person who pressed Save hears what
 * is wrong and lands where the fix goes. Rendered afresh for each failed try (`attempt`), so a
 * further failure is read out and focused again. The control is the one the `Field` labels: its
 * error line is `<id>-error` (`fieldIds`). It keeps the words it was first read out with.
 */
function FieldFailureSentence({ sentence }: { sentence: string }) {
  const [said] = useState(sentence);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const line = ref.current?.closest<HTMLElement>('[id$="-error"]');
    if (line === null || line === undefined) return;
    document.getElementById(line.id.slice(0, -'-error'.length))?.focus();
  }, []);
  return (
    <span ref={ref} role="alert">
      {said}
    </span>
  );
}

/**
 * Where a form shows a failure: under the field it is about, when the form has that field, or
 * as one alert under the form. `fieldError(name)` is the sentence for the field, if it is the one.
 */
export function useFieldFailure(failure: CommandFailure | undefined, fields: readonly string[]) {
  const owner =
    failure?.field === undefined
      ? undefined
      : fields.find((f) => failure.field === f || failure.field?.startsWith(`${f}.`) === true);
  const words = useErrorWords(
    owner !== undefined &&
      failure !== undefined &&
      failure.sentence === undefined &&
      !isShortError(failure.error),
  );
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
 * Why a record is as it is, in the catalogue's words (a file that was refused, a suggestion that
 * could not run): part of what the page says, not the answer to a press, so it is no alert. The
 * page sends the ones it opens with (`PageErrorSentences`).
 */
export function ErrorFact({ reason }: { reason: string }) {
  return useErrorWords(true)(reason, { fact: true });
}
