'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import { FormError } from '../form-error';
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
 * A save whose answer never arrived (`settle()`'s `internal`, which carries no reference): the
 * phone lost its signal, so the sentence says that, not that something is wrong here. Every try of
 * a form carries its key, so trying again never saves twice.
 */
function savedOrLost(failure: CommandFailure): CommandFailure {
  return failure.error === 'internal' && failure.reference === undefined
    ? { ...failure, error: 'answer_lost' }
    : failure;
}

/** `FailureMessage` for a save, which tells a lost connection apart. */
export function SaveFailure({ failure }: { failure: CommandFailure | undefined }) {
  return <FailureMessage failure={failure === undefined ? undefined : savedOrLost(failure)} />;
}

/**
 * The same sentence for a place that announces its own failure, such as a question (`Question`'s
 * `error`): an alert inside an alert is read out twice.
 */
export function FailureWords({ failure: answer }: { failure: CommandFailure }) {
  const failure = savedOrLost(answer);
  const words = useErrorWords(failure.error);
  const app = useTranslations('app');
  return (
    <span key={failure.attempt}>
      {words(failure.error, { reference: failure.reference })}
      {failure.reference === undefined ? null : (
        <span className="block">{app('reference', { reference: failure.reference })}</span>
      )}
    </span>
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

/**
 * Where a form shows a failure: under the field it is about, when the form has that field, or
 * as one alert under the form. `fieldError(name)` is the sentence for the field, if it is the one.
 */
export function useFieldFailure(failure: CommandFailure | undefined, fields: readonly string[]) {
  const owner =
    failure?.field === undefined
      ? undefined
      : fields.find((f) => failure.field === f || failure.field?.startsWith(`${f}.`) === true);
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
 * Why a record is as it is, in the catalogue's words (a file that was refused, a suggestion that
 * could not run): part of what the page says, not the answer to a press, so it is no alert. The
 * page sends the ones it opens with (`PageErrorSentences`).
 */
export function ErrorFact({ reason }: { reason: string }) {
  return useErrorWords(reason)(reason, { fact: true });
}
