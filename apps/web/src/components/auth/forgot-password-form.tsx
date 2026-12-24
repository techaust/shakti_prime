'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { useSayError } from '../../i18n/use-error-words';
import { requestNewPassword } from '../../actions/auth';
import { TURNSTILE_RESET_ACTION } from '../../auth/turnstile';
import { Button, TextInput, useFormFeedback } from '../form';
import { ColumnHeading } from '../public/column';
import { LINK, linkButton, SMALL } from '../public/looks';
import { useHeadingFocus } from '../public/use-heading-focus';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { TurnstileWidget } from './turnstile-widget';
import { formText } from '../screens/form-data';
import { useCheckedForm } from './use-checked-form';
import { useTypedEmail } from './use-typed-email';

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
      <SendAgainForm
        {...check}
        email={sentTo}
        onDifferent={() => {
          setSentTo(undefined);
        }}
      />
    </>
  );
}

function AskForm({
  turnstileSiteKey,
  nonce,
  onSent,
}: CheckProps & { onSent: (email: string) => void }) {
  const t = useTranslations('auth.forgotPassword');
  const sayError = useSayError();
  const { state, action, onSubmit, pending, check } = useCheckedForm(async (previous, form) => {
    const answer = await requestNewPassword(previous, form);
    if (answer.done === true) onSent(formText(form, 'email'));
    return answer;
  });
  const { errorId, attempt, formRef } = useFormFeedback(state, '#email');
  const [email, setEmail] = useTypedEmail(formRef);
  const wrong = state.field === 'email';
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-4">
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
        error={wrong ? sayError('email_invalid') : undefined}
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
export function SendAgainForm({
  turnstileSiteKey,
  nonce,
  email,
  onDifferent,
}: CheckProps & { email: string; onDifferent: () => void }) {
  const t = useTranslations('auth.forgotPassword');
  const { state, action, onSubmit, pending, check } = useCheckedForm(requestNewPassword);
  const { errorId, attempt, formRef } = useFormFeedback(state);
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="email" value={email} />
      <FormNotice
        id={errorId}
        attempt={attempt}
        errorKey={state.error}
        reference={state.reference}
      />
      {/* On the page before it has anything to say: some screen readers speak only a change in it. */}
      <p role="status" className={`${SMALL} wrap-anywhere empty:-mt-4`}>
        {state.done === true ? <span key={attempt}>{t('sentAgain', { email })}</span> : null}
      </p>
      <TurnstileWidget
        check={check}
        siteKey={turnstileSiteKey}
        action={TURNSTILE_RESET_ACTION}
        attempt={state}
        nonce={nonce}
      />
      <div className="flex flex-col sm:gap-2">
        <div className="flex flex-col gap-x-5 gap-y-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Link href="/sign-in" className={linkButton('secondary')}>
            {t('back')}
          </Link>
          <Button type="submit" variant="link" pending={pending} className="sm:self-auto">
            {t('sendAgain')}
          </Button>
        </div>
        <button type="button" onClick={onDifferent} className={`${LINK} self-start`}>
          {t('useDifferent')}
        </button>
      </div>
    </form>
  );
}
