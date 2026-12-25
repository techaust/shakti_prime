'use client';

import { CheckField } from '@shakti/ui/checkbox';
import { DownloadIcon, ICON_SIZE, OpenDownIcon, PrintIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useActionState, useState, type ReactNode } from 'react';
import { beginTwoFactor, signOut, verifyTwoFactor } from '../../actions/auth';
import type { FormState, TwoFactorState } from '../../actions/auth';
import { DRAWN_FOR_FIELD } from '../../opened-for-said';
import { useSayError } from '../../i18n/use-error-words';
import { buttonLook } from '../button-look';
import { blockWhilePending, Button, TextInput, useFormFeedback } from '../form';
import { ColumnHeading } from '../public/column';
import { linkButton, SMALL } from '../public/looks';
import { useHeadingFocus } from '../public/use-heading-focus';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { PasswordTextInput } from './password-text-input';
import { ReturnTo } from './return-to';
import { settleForm } from './settle-form';

const STEPS = [1, 2, 3] as const;
type StepNumber = (typeof STEPS)[number];

/**
 * Sets up the second check in three steps: the password, the app, the backup codes. The code the
 * app shows is asked for last, with the codes already kept, since a right one switches the check
 * on and ends the page: asked for sooner, a closed tab would leave the person with the check on
 * and no backup codes. Until then nothing has changed, and a person who leaves starts again.
 *
 * The app's link, the key and the codes live in the first step's answer and this page's memory
 * alone: never in the page's address, a log, an error report or the browser's storage.
 *
 * Every step says whose set-up it is (`person`), and stays theirs when the page is drawn again for
 * somebody who signed in since: nobody confirms another's app (docs/07-security.md §3.1).
 */
export function EnrolForm({ person, returnTo }: { person: string; returnTo?: string | undefined }) {
  const t = useTranslations('auth.twoFactor');
  const [mine] = useState(person);
  const whose = <input type="hidden" name={DRAWN_FOR_FIELD} value={mine} />;
  const [begun, begin, beginning] = useActionState<TwoFactorState, FormData>(
    (previous, form) => settleForm(() => beginTwoFactor(previous, form)),
    {},
  );
  const [connected, setConnected] = useState(false);
  const step: StepNumber = begun.qrDataUrl === undefined ? 1 : connected ? 3 : 2;
  const heading = useHeadingFocus(String(step));
  const top = (title: string, intro: string) => (
    <div className="flex flex-col gap-5 print:hidden">
      <ColumnHeading headingRef={heading} title={title} intro={intro} />
      <Progress step={step} />
    </div>
  );
  if (step === 1) {
    return (
      <>
        {top(t('enrolTitle'), t('enrolIntro'))}
        <PasswordStep whose={whose} state={begun} action={begin} pending={beginning} />
      </>
    );
  }
  if (step === 2) {
    return (
      <>
        {top(t('connectTitle'), t('connectIntro'))}
        <ConnectStep
          begun={begun}
          onContinue={() => {
            setConnected(true);
          }}
        />
      </>
    );
  }
  return (
    <>
      {top(t('keepTitle'), t('keepIntro'))}
      <KeepStep
        whose={whose}
        codes={begun.backupCodes ?? []}
        returnTo={returnTo}
        onBack={() => {
          setConnected(false);
        }}
      />
    </>
  );
}

/** Where the person is: in words, and as a bar in three parts. */
function Progress({ step }: { step: StepNumber }) {
  const t = useTranslations('auth.twoFactor');
  return (
    <p className="text-text-muted text-body-dense flex items-center gap-3">
      <span className="shrink-0">{t('step', { step: String(step) })}</span>
      <span aria-hidden className="flex flex-1 gap-1">
        {STEPS.map((n) => (
          <span
            key={n}
            className={`h-1 flex-1 rounded-full forced-color-adjust-none ${n <= step ? 'bg-accent' : 'bg-surface-3'}`}
          />
        ))}
      </span>
    </p>
  );
}

/** The way out of the set-up, which nothing else on the page is. */
function SignOut() {
  const t = useTranslations('auth.twoFactor');
  return (
    <form action={signOut} className="flex">
      <Button type="submit" variant="link">
        {t('signOut')}
      </Button>
    </form>
  );
}

function PasswordStep({
  whose,
  state,
  action,
  pending,
}: {
  whose: ReactNode;
  state: TwoFactorState;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const t = useTranslations('auth.twoFactor');
  const sayError = useSayError();
  const { errorId, attempt, formRef } = useFormFeedback(state, '#password');
  const wrong = state.error === 'password_incorrect';
  return (
    <div className="flex flex-col gap-3">
      <form
        ref={formRef}
        action={action}
        onSubmit={blockWhilePending(pending)}
        className="flex flex-col gap-4"
      >
        {whose}
        {wrong ? null : (
          <FormNotice
            id={errorId}
            attempt={attempt}
            errorKey={state.error}
            reference={state.reference}
          />
        )}
        <p className="text-pretty">{t('install')}</p>
        <FormField
          label={t('password')}
          id="password"
          error={wrong ? sayError('password_incorrect') : undefined}
          errorId={errorId}
        >
          <PasswordTextInput
            id="password"
            name="password"
            autoComplete="current-password"
            invalid={wrong}
            errorId={errorId}
            large
            required
          />
        </FormField>
        <Button type="submit" size="large" pending={pending} className="mt-1">
          {t('continue')}
        </Button>
      </form>
      <SignOut />
    </div>
  );
}

/** A part folded away behind the browser's own `details`. */
function Fold({
  summary,
  className = '',
  children,
}: {
  summary: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details className={`group ${className}`}>
      <summary className="text-accent-text flex min-h-9 cursor-pointer list-none items-center gap-1.5 self-start rounded-sm font-medium max-md:min-h-11 [&::-webkit-details-marker]:hidden">
        {summary}
        <OpenDownIcon
          aria-hidden
          className={`${ICON_SIZE.inline} shrink-0 transition-transform group-open:rotate-180`}
        />
      </summary>
      <div className="pt-1 pb-3">{children}</div>
    </details>
  );
}

function Square({ src }: { src: string }) {
  const t = useTranslations('auth.twoFactor');
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL generated per enrolment */}
      <img
        src={src}
        alt={t('scanLabel')}
        width={176}
        height={176}
        // The square scans only on a light background, whatever the theme (docs/08-design-system.md
        // §7): the light theme's own surface, set by its class rather than the token generator (WEB-9).
        className="theme-light bg-surface border-border shrink-0 rounded-md border p-1"
      />
      <p className="min-w-0 flex-1 basis-40 text-pretty">{t('scan')}</p>
    </div>
  );
}

function ConnectStep({ begun, onContinue }: { begun: TwoFactorState; onContinue: () => void }) {
  const t = useTranslations('auth.twoFactor');
  const square = begun.qrDataUrl ?? '';
  const key = begun.manualKey ?? '';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 md:hidden">
        {/* The phone gives the link to its app; whether one answers, the page cannot know. */}
        <a href={begun.appLink} className={linkButton('secondary')}>
          {t('openApp')}
        </a>
        <p className={SMALL}>{t('openHint')}</p>
      </div>
      <div className="hidden md:block">
        <Square src={square} />
      </div>
      <div className="flex flex-col">
        <Fold summary={t('scanOther')} className="md:hidden">
          <Square src={square} />
        </Fold>
        <Fold summary={t('typeKey')}>
          <div className="flex flex-col items-start gap-2.5">
            <p className="text-text-muted text-pretty">{t('keyHelp')}</p>
            {/* In groups of four, so it wraps and can be typed without losing the place (AUDIT L37). */}
            <p data-setup-key className="font-medium tracking-widest break-words tabular-nums">
              {(key.match(/.{1,4}/g) ?? []).join(' ')}
            </p>
            <CopyButton text={key} label={t('copyKey')} />
          </div>
        </Fold>
      </div>
      <Button type="button" size="large" onClick={onContinue}>
        {t('continue')}
      </Button>
      <p className={SMALL}>{t('stay')}</p>
      <SignOut />
    </div>
  );
}

function KeepStep({
  whose,
  codes,
  returnTo,
  onBack,
}: {
  whose: ReactNode;
  codes: readonly string[];
  returnTo: string | undefined;
  onBack: () => void;
}) {
  const t = useTranslations('auth.twoFactor');
  const sayError = useSayError();
  const [state, action, pending] = useActionState<FormState, FormData>(
    (previous, form) => settleForm(() => verifyTwoFactor(previous, form)),
    {},
  );
  const { errorId, attempt, formRef } = useFormFeedback(state, '#code');
  // Kept here, so that a wrong code does not take the tick away with the form's reset.
  const [kept, setKept] = useState(false);
  const wrong = state.error === 'code_incorrect';
  const text = codes.join('\n');
  const list = (
    <ol
      aria-label={t('codesLabel')}
      className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-2 font-medium tabular-nums"
    >
      {codes.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ol>
  );
  return (
    <>
      {/* On paper: the codes and what they are; the page is light there (`LightOnPaper`). */}
      <div data-print-alone className="hidden flex-col gap-3 print:flex">
        <p className="text-h2">{t('paperTitle')}</p>
        <p>{t('keepIntro')}</p>
        {list}
      </div>
      <div className="flex flex-col gap-3 print:hidden">
        <div data-backup-codes className="border-border rounded-xl border px-4 py-3.5">
          {list}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(`${text}\n`)}`}
            download={t('codesFile')}
            className={`inline-flex flex-1 items-center justify-center gap-2 ${buttonLook('secondary')}`}
          >
            <DownloadIcon aria-hidden className={`${ICON_SIZE.inline} shrink-0`} />
            {t('download')}
          </a>
          <Button
            type="button"
            variant="secondary"
            className="inline-flex flex-1 items-center justify-center gap-2"
            onClick={() => {
              window.print();
            }}
          >
            <PrintIcon aria-hidden className={`${ICON_SIZE.inline} shrink-0`} />
            {t('print')}
          </Button>
          <CopyButton text={text} label={t('copyCodes')} className="flex-1" />
        </div>
      </div>
      <div className="flex flex-col gap-1 print:hidden">
        <form
          ref={formRef}
          action={action}
          onSubmit={blockWhilePending(pending)}
          className="flex flex-col gap-4"
        >
          {whose}
          <ReturnTo path={returnTo} />
          {wrong ? null : (
            <FormNotice
              id={errorId}
              attempt={attempt}
              errorKey={state.error}
              reference={state.reference}
            />
          )}
          <CheckField
            label={t('kept')}
            checked={kept}
            onChange={(e) => {
              e.currentTarget.setCustomValidity('');
              setKept(e.currentTarget.checked);
            }}
            onInvalid={(e) => {
              e.currentTarget.setCustomValidity(t('keptFirst'));
            }}
            required
          />
          <FormField
            label={t('enrolCode')}
            id="code"
            error={wrong ? sayError('code_incorrect') : undefined}
            errorId={errorId}
          >
            <TextInput
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              invalid={wrong}
              errorId={errorId}
              size="code"
              required
            />
          </FormField>
          <Button type="submit" size="large" pending={pending}>
            {t('finish')}
          </Button>
          <Button type="button" variant="link" onClick={onBack}>
            {t('back')}
          </Button>
        </form>
        <SignOut />
      </div>
    </>
  );
}

/** Copies text, and says so for a moment; a browser that refuses is said in words. */
function CopyButton({
  text,
  label,
  className = '',
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const t = useTranslations('auth.twoFactor');
  const [result, setResult] = useState<'copied' | 'failed'>();
  const show = (next: 'copied' | 'failed') => {
    setResult(next);
    setTimeout(() => {
      setResult(undefined);
    }, 4_000);
  };
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className={className}
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => {
              show('copied');
            },
            () => {
              show('failed');
            },
          );
        }}
      >
        {result === 'copied' ? t('copied') : label}
      </Button>
      <span role="status" className={result === 'failed' ? `${SMALL} w-full` : 'sr-only'}>
        {result === undefined ? null : t(result === 'copied' ? 'copied' : 'copyFailed')}
      </span>
    </>
  );
}
