'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { requestNewPassword, type SetPasswordState } from '../../actions/auth';
import { TURNSTILE_RESET_ACTION } from '../../auth/turnstile';
import { blockWhilePending, Button, TextInput, useFormFeedback } from '../form';
import { ColumnHeading } from '../public/column';
import { LINK, linkButton, SMALL } from '../public/looks';
import { useHeadingFocus } from '../public/use-heading-focus';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { settleForm } from './settle-form';
import { TurnstileWidget, useRobotCheck } from './turnstile-widget';

/** What both halves of the page need for the robot check. */
interface CheckProps {
  turnstileSiteKey: string;
  nonce: string;
}

/**
 * Asks for a set-password link by email (AUDIT M26), and then says what to look for. The answer
 * is the same for every address, sent once or again, so it never says whether an account exists.
 * The address stays in the page's memory: it is in no address, and the answer does not hold it.
 */
export function ForgotPasswordForm({
  resetSubject,
  invitationSubject,
  ...check
}: CheckProps & {
  /** The subject of the email this page sends, from the email's own words. */
  resetSubject: string;
  /** The subject of the one a person gets who has not chosen a first password yet. */
  invitationSubject: string;
}) {
  const t = useTranslations('auth.forgotPassword');
  const [sentTo, setSentTo] = useState<string>();
  const heading = useHeadingFocus(sentTo === undefined ? 'ask' : 'sent');
  if (sentTo === undefined) {
    return (
      <>
        <ColumnHeading headingRef={heading} title={t('title')} intro={t('intro')} />
        <AskForm {...check} onSent={setSentTo} />
      </>
    );
  }
  return (
    <>
      <ColumnHeading
        headingRef={heading}
        title={t('sentTitle')}
        intro={t('sentIntro', { email: sentTo })}
      />
      <ol className="flex list-decimal flex-col gap-2.5 ps-5 text-pretty">
        <li>{t('stepOpen', { reset: resetSubject, invitation: invitationSubject })}</li>
        <li>{t('stepPress')}</li>
      </ol>
      <SendAgainForm {...check} email={sentTo} />
      <button
        type="button"
        onClick={() => {
          setSentTo(undefined);
        }}
        className={`${LINK} self-start`}
      >
        {t('useDifferent')}
      </button>
    </>
  );
}

function AskForm({
  turnstileSiteKey,
  nonce,
  onSent,
}: CheckProps & { onSent: (email: string) => void }) {
  const t = useTranslations('auth.forgotPassword');
  const errors = useTranslations('errors');
  const check = useRobotCheck();
  const [email, setEmail] = useState('');
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(
    async (previous, form) => {
      if (!(await check.answered(form))) return previous;
      const answer: SetPasswordState = await settleForm(() => requestNewPassword(previous, form));
      if (answer.done === true) onSent(email.trim());
      return answer;
    },
    {},
  );
  const { errorId, attempt, formRef } = useFormFeedback(state, '#email');
  const wrong = state.field === 'email';
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={blockWhilePending(pending)}
      className="flex flex-col gap-4"
    >
      {wrong ? null : (
        <FormNotice
          id={errorId}
          attempt={attempt}
          errorKey={state.error}
          reference={state.reference}
        />
      )}
      <FormField
        label={t('email')}
        id="email"
        errorId={errorId}
        error={wrong ? errors('email_invalid') : undefined}
      >
        <TextInput
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => {
            setEmail(e.currentTarget.value);
          }}
          invalid={wrong}
          errorId={errorId}
          size="large"
          required
        />
      </FormField>
      <TurnstileWidget
        check={check}
        siteKey={turnstileSiteKey}
        action={TURNSTILE_RESET_ACTION}
        attempt={state}
        nonce={nonce}
      />
      <Button type="submit" size="large" pending={pending} className="mt-1">
        {t('submit')}
      </Button>
      <Link href="/sign-in" className={`${LINK} self-start`}>
        {t('back')}
      </Link>
    </form>
  );
}

/** Sends the link once more: a new sending, with its own robot check and under the same limit. */
function SendAgainForm({ turnstileSiteKey, nonce, email }: CheckProps & { email: string }) {
  const t = useTranslations('auth.forgotPassword');
  const check = useRobotCheck();
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(
    async (previous, form) => {
      if (!(await check.answered(form))) return previous;
      return settleForm(() => requestNewPassword(previous, form));
    },
    {},
  );
  const { errorId, attempt, formRef } = useFormFeedback(state);
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={blockWhilePending(pending)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="email" value={email} />
      <FormNotice
        id={errorId}
        attempt={attempt}
        errorKey={state.error}
        reference={state.reference}
      />
      {state.done === true ? (
        <p key={attempt} role="status" className={SMALL}>
          {t('sentAgain', { email })}
        </p>
      ) : null}
      <TurnstileWidget
        check={check}
        siteKey={turnstileSiteKey}
        action={TURNSTILE_RESET_ACTION}
        attempt={state}
        nonce={nonce}
      />
      <Link href="/sign-in" className={linkButton('secondary')}>
        {t('back')}
      </Link>
      <Button type="submit" variant="link" pending={pending}>
        {t('sendAgain')}
      </Button>
    </form>
  );
}
