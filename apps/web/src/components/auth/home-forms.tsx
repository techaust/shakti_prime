'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { changePassword, type SetPasswordState } from '../../actions/auth';
import { PASSWORD_MIN_LENGTH } from '../../screens/theme-values';
import { blockWhilePending, Button, Field, FormError, useFormFeedback } from '../form';
import { PasswordTextInput } from './password-text-input';

export function ChangePasswordForm() {
  const t = useTranslations('auth.changePassword');
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(changePassword, {});
  const { errorId, attempt, formRef } = useFormFeedback(state);
  const wrong = (name: string) =>
    state.error !== undefined && (state.field === undefined || state.field === name);
  if (state.done === true) {
    return (
      <p role="status" className="text-text-muted">
        {t('done')}
      </p>
    );
  }
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={blockWhilePending(pending)}
      className="flex flex-col gap-4"
    >
      <h2 className="text-h3">{t('title')}</h2>
      <Field label={t('current')} id="currentPassword">
        <PasswordTextInput
          id="currentPassword"
          name="currentPassword"
          autoComplete="current-password"
          invalid={wrong('currentPassword')}
          errorId={errorId}
          required
        />
      </Field>
      <Field label={t('next')} id="newPassword">
        <PasswordTextInput
          id="newPassword"
          name="newPassword"
          newPassword
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          invalid={wrong('newPassword')}
          errorId={errorId}
          required
        />
      </Field>
      <Field label={t('confirm')} id="confirm">
        <PasswordTextInput
          id="confirm"
          name="confirm"
          autoComplete="new-password"
          invalid={wrong('confirm')}
          errorId={errorId}
          required
        />
      </Field>
      <FormError
        id={errorId}
        attempt={attempt}
        errorKey={state.error}
        reference={state.reference}
      />
      <Button type="submit" variant="secondary" className="self-start" pending={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}
