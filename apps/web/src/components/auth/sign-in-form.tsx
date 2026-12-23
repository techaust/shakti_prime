'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { signIn, type FormState } from '../../actions/auth';
import type { SIGN_IN_REASONS } from '../../auth/sign-in-reasons';
import { TURNSTILE_SIGN_IN_ACTION } from '../../auth/turnstile';
import { blockWhilePending, Button, TextInput, useFormFeedback } from '../form';
import { LINK } from '../public/looks';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { PasswordTextInput } from './password-text-input';
import { settleForm } from './settle-form';
import { TurnstileWidget, useRobotCheck } from './turnstile-widget';

export function SignInForm({
  turnstileSiteKey,
  nonce,
  returnTo,
  reason,
}: {
  turnstileSiteKey: string;
  nonce: string;
  /** The BOS screen to come back to after signing in, when the sign-in ended on one (WEB-7). */
  returnTo?: string | undefined;
  /** Why the person is on this page, when they were sent here. */
  reason?: (typeof SIGN_IN_REASONS)[number] | undefined;
}) {
  const t = useTranslations('auth.signIn');
  const check = useRobotCheck();
  const [state, action, pending] = useActionState<FormState, FormData>(async (previous, form) => {
    if (!(await check.answered(form))) return previous;
    return settleForm(() => signIn(previous, form));
  }, {});
  // Every refusal is said above the boxes and leaves an empty password box, so the cursor goes
  // there; the words and the cursor are the same whether or not the account exists.
  const { errorId, attempt, formRef } = useFormFeedback(state, '#password');
  // React clears a form after every submit; the email is kept so a mistyped password is the
  // only thing to type again (AUDIT M52).
  const [email, setEmail] = useState('');
  const refused = state.error !== undefined;
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={blockWhilePending(pending)}
      className="flex flex-col gap-4"
    >
      {returnTo === undefined ? null : <input type="hidden" name="returnTo" value={returnTo} />}
      <FormNotice
        id={errorId}
        attempt={attempt}
        errorKey={state.error ?? reason}
        reference={state.reference}
        // To have been signed out is not a mistake.
        tone={refused || reason !== 'session_ended' ? 'failed' : 'plain'}
      />
      <FormField label={t('email')} id="email">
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
          size="large"
          required
        />
      </FormField>
      <FormField label={t('password')} id="password">
        <PasswordTextInput
          id="password"
          name="password"
          autoComplete="current-password"
          aria-describedby={refused ? errorId : undefined}
          large
          required
        />
      </FormField>
      <TurnstileWidget
        check={check}
        siteKey={turnstileSiteKey}
        action={TURNSTILE_SIGN_IN_ACTION}
        attempt={state}
        nonce={nonce}
      />
      <Button type="submit" size="large" pending={pending} className="mt-1">
        {t('submit')}
      </Button>
      <Link href="/forgot-password" className={`${LINK} self-start`}>
        {t('forgot')}
      </Link>
    </form>
  );
}
