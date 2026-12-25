'use client';

import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type SyntheticEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useErrorWords } from '../i18n/use-error-words';

// The button lives in a module of its own, so the root error screen takes it without the forms'
// translated parts (WEB-1).
export { Button } from './form-button';

/**
 * Form primitives on the docs/08-design-system.md §6 rules for the public sign-in screens, the error screen and
 * the set-password and two-factor flows, written before the component library `@shakti/ui`; the
 * signed-in screens use `@shakti/ui`.
 */

export function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-text-muted text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * What a form needs to report an answer (AUDIT M50, L15): its own error id (a page can hold two
 * forms), a count of attempts so a repeated error is announced again, and the form element, so
 * focus moves to the first field the answer marks as wrong, or to the one `focus` names when the
 * form says what is wrong above its boxes.
 */
export function useFormFeedback(
  state: object,
  focus = '[aria-invalid="true"]',
): {
  errorId: string;
  attempt: number;
  formRef: RefObject<HTMLFormElement | null>;
} {
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    setAttempt((n) => n + 1);
    formRef.current?.querySelector<HTMLElement>(focus)?.focus();
  }, [state, focus]);
  return { errorId, attempt, formRef };
}

/** The catalogue sentence for a field the browser finds invalid (AUDIT L34). */
export function validityMessage(
  input: HTMLInputElement,
  t: ReturnType<typeof useTranslations<'fields'>>,
): string {
  const v = input.validity;
  if (v.valueMissing) return t('required');
  if (v.typeMismatch && input.type === 'email') return t('email');
  if (v.tooShort) return t('tooShort', { min: input.minLength });
  if (v.patternMismatch) return t('pattern');
  return t('invalid');
}

/**
 * The box of a public page: 44 px on every screen, as the page is about little else, with text of
 * 16 px, under which an iPhone zooms the page when the box is touched. A wrong one has a red edge
 * beside its sentence. `CODE_BOX` is the one for a code, larger, its characters set apart.
 */
const PUBLIC_BOX =
  'bg-surface border-border-strong text-text w-full rounded-md border px-3 font-normal aria-invalid:border-danger';
export const LARGE_BOX = `${PUBLIC_BOX} text-h3 min-h-control-phone`;
const CODE_BOX = `${PUBLIC_BOX} text-h2 min-h-14 tracking-widest tabular-nums`;
const INPUT_LOOK = {
  default: 'bg-surface border-border-strong text-text h-9 rounded-md border px-3 max-md:h-11',
  large: LARGE_BOX,
  code: CODE_BOX,
} as const;

export function TextInput({
  className = '',
  invalid = false,
  errorId,
  size = 'default',
  onInvalid,
  onInput,
  ...props
}: Omit<ComponentProps<'input'>, 'size'> & {
  invalid?: boolean;
  errorId?: string;
  size?: 'default' | 'large' | 'code';
}) {
  const t = useTranslations('fields');
  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      // The browser's own messages are in its language and words; ours come from the catalogue.
      onInvalid={(e) => {
        e.currentTarget.setCustomValidity(validityMessage(e.currentTarget, t));
        onInvalid?.(e);
      }}
      onInput={(e) => {
        e.currentTarget.setCustomValidity('');
        onInput?.(e);
      }}
      className={`${INPUT_LOOK[size]} ${className}`}
    />
  );
}

/** Stops a submit while one is on its way, for forms whose button shows pending. */
export function blockWhilePending(pending: boolean) {
  return (e: SyntheticEvent<HTMLFormElement>) => {
    if (pending) e.preventDefault();
  };
}

/**
 * A catalogue error under `errors.*`, or nothing. An unexpected failure also shows the reference
 * the person reads to support (docs/08-design-system.md §11). `attempt` remounts the alert, so a screen reader
 * announces the same sentence again after another failed try (AUDIT M50). `sentence` is the
 * failure's own, when the server's page brought it.
 */
export function FormError({
  errorKey,
  attempt = 0,
  ...alert
}: {
  errorKey: string | undefined;
  sentence?: string | undefined;
  reference?: string | undefined;
  id: string;
  attempt?: number;
}) {
  if (errorKey === undefined) return null;
  return <ErrorAlert key={`${String(attempt)} ${errorKey}`} errorKey={errorKey} {...alert} />;
}

/**
 * One failure said once: nothing until its sentence is here, then the alert, which keeps the words
 * it was first read out with even when the file of sentences comes later.
 */
function ErrorAlert({
  errorKey,
  sentence,
  reference,
  id,
}: {
  errorKey: string;
  sentence?: string | undefined;
  reference?: string | undefined;
  id: string;
}) {
  const app = useTranslations('app');
  const words = useErrorWords(sentence === undefined ? errorKey : undefined);
  const now = sentence ?? words(errorKey, { reference });
  const [said, setSaid] = useState(now);
  if (said === undefined && now !== undefined) setSaid(now);
  if (said === undefined) return null;
  return (
    <p id={id} role="alert" className="text-danger text-sm">
      {said}
      {reference === undefined ? null : (
        <span className="block">{app('reference', { reference })}</span>
      )}
    </p>
  );
}

export function Card({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">{title}</h1>
        {intro === undefined ? null : <p className="text-text-muted">{intro}</p>}
      </div>
      {children}
    </main>
  );
}
