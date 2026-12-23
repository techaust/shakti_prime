'use client';

import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { setPassword, type SetPasswordState } from '../../actions/auth';
import type { ErrorKey } from '../../i18n/types';
import { PASSWORD_MIN_LENGTH } from '../../screens/theme-values';
import { blockWhilePending, Button, useFormFeedback } from '../form';
import { ColumnHeading } from '../public/column';
import { linkButton, SMALL } from '../public/looks';
import { useHeadingFocus } from '../public/use-heading-focus';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { PasswordTextInput } from './password-text-input';
import { settleForm } from './settle-form';

/**
 * Chooses a password from an emailed link. Each end has its own heading and one main button: the
 * password is saved, or the link no longer works, also when it dies while the form is open.
 */
export function SetPasswordForm({ token }: { token: string | undefined }) {
  const t = useTranslations('auth.setPassword');
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(
    (previous, form) => settleForm(() => setPassword(previous, form)),
    {},
  );
  const view =
    state.done === true
      ? 'saved'
      : token === undefined || state.error === 'link_expired'
        ? 'expired'
        : 'choose';
  const heading = useHeadingFocus(view);
  if (view === 'saved') {
    return (
      <>
        <ColumnHeading headingRef={heading} title={t('savedTitle')} intro={t('savedIntro')} />
        <NoticeBand tone="done" title={t('savedNote')} detail={t('savedNext')} />
        <Link href="/sign-in" className={`${linkButton('primary')} sm:self-start`}>
          {t('goSignIn')}
        </Link>
      </>
    );
  }
  // A dead link is not a dead end (AUDIT L36).
  if (view === 'expired') {
    return (
      <>
        <ColumnHeading headingRef={heading} title={t('expiredTitle')} intro={t('expiredIntro')} />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Link href="/forgot-password" className={linkButton('primary')}>
            {t('askNew')}
          </Link>
          <Link href="/sign-in" className={linkButton('secondary')}>
            {t('back')}
          </Link>
        </div>
        <p className={SMALL}>{t('expiredNote')}</p>
      </>
    );
  }
  return (
    <>
      <ColumnHeading headingRef={heading} title={t('title')} intro={t('intro')} />
      <ChooseForm token={token ?? ''} state={state} action={action} pending={pending} />
    </>
  );
}

function ChooseForm({
  token,
  state,
  action,
  pending,
}: {
  token: string;
  state: SetPasswordState;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const t = useTranslations('auth.setPassword');
  const errors = useTranslations('errors');
  const { errorId, attempt, formRef } = useFormFeedback(
    state,
    // Both boxes come back empty, so the person starts at the first, unless the second is named.
    state.field === 'confirm' ? '#confirm' : '#password',
  );
  // Two that differ are said before the form is sent, so that both stay in their boxes and the
  // person can look at them; the server compares them again. The count moves the cursor each time.
  const [differs, setDiffers] = useState(0);
  const confirm = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (differs > 0) confirm.current?.focus();
  }, [differs]);
  const sentence = (field: string) =>
    differs === 0 && state.error !== undefined && state.field === field
      ? errors(state.error as ErrorKey)
      : undefined;
  const wrongPassword = sentence('password');
  const wrongConfirm = differs > 0 ? t('differ') : sentence('confirm');
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(e) => {
        blockWhilePending(pending)(e);
        const form = new FormData(e.currentTarget);
        if (form.get('password') === form.get('confirm')) {
          setDiffers(0);
          return;
        }
        e.preventDefault();
        setDiffers((n) => n + 1);
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="token" value={token} />
      {state.field !== undefined || differs > 0 ? null : (
        <FormNotice
          id={errorId}
          attempt={attempt}
          errorKey={state.error}
          reference={state.reference}
        />
      )}
      <FormField
        label={t('password')}
        id="password"
        error={wrongPassword}
        errorId={`${errorId}-password`}
      >
        <PasswordTextInput
          id="password"
          name="password"
          newPassword
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          invalid={wrongPassword !== undefined}
          errorId={`${errorId}-password`}
          large
          required
        />
      </FormField>
      <FormField
        label={t('confirm')}
        id="confirm"
        error={wrongConfirm}
        errorId={`${errorId}-confirm`}
      >
        <PasswordTextInput
          ref={confirm}
          id="confirm"
          name="confirm"
          autoComplete="new-password"
          invalid={wrongConfirm !== undefined}
          errorId={`${errorId}-confirm`}
          large
          required
        />
      </FormField>
      <Button type="submit" size="large" pending={pending} className="mt-1">
        {t('submit')}
      </Button>
    </form>
  );
}
