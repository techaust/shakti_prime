'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useActionState } from 'react';
import { verifyBackupCode, verifyTwoFactor, type FormState } from '../../actions/auth';
import { useSayError } from '../../i18n/use-error-words';
import { blockWhilePending, Button, TextInput, useFormFeedback } from '../form';
import { ColumnHeading } from '../public/column';
import { LINK, SMALL_APART } from '../public/looks';
import { useHeadingFocus } from '../public/use-heading-focus';
import { FormField } from './form-field';
import { FormNotice } from './form-notice';
import { codePagePath, ReturnTo } from './return-to';
import { settleForm } from './settle-form';

/**
 * The second check at sign-in: the code from the app, or (`use=backup`, an address of its own) one
 * of the backup codes. Both keep the way to the other, the way back, and what to do without either.
 */
export function CodeForm({
  use,
  returnTo,
}: {
  use: 'app' | 'backup';
  /** The BOS screen to come back to once the code is done (WEB-7). */
  returnTo?: string | undefined;
}) {
  const t = useTranslations('auth.twoFactor');
  const heading = useHeadingFocus(use);
  const backup = use === 'backup';
  return (
    <>
      <ColumnHeading
        headingRef={heading}
        title={t(backup ? 'backupTitle' : 'verifyTitle')}
        intro={t(backup ? 'backupIntro' : 'verifyIntro')}
      />
      <div className="flex flex-col gap-3">
        {backup ? <BackupBox returnTo={returnTo} /> : <AppBox returnTo={returnTo} />}
        <p className="flex flex-wrap justify-between gap-x-5">
          <Link href={codePagePath(backup ? 'app' : 'backup', returnTo)} className={LINK}>
            {t(backup ? 'useAppCode' : 'useBackupCode')}
          </Link>
          <Link href="/sign-in" className={LINK}>
            {t('backToSignIn')}
          </Link>
        </p>
      </div>
      <p className={SMALL_APART}>{t('lost')}</p>
    </>
  );
}

/** A refused code is said under its box, and everything else above it. */
function useCodeForm(send: (previous: FormState, form: FormData) => Promise<FormState>) {
  const sayError = useSayError();
  const [state, action, pending] = useActionState<FormState, FormData>(
    (previous, form) => settleForm(() => send(previous, form)),
    {},
  );
  const feedback = useFormFeedback(state, '#code');
  const refused = state.error;
  const wrong = refused === 'code_incorrect' || refused === 'backup_code_incorrect';
  return {
    form: {
      ref: feedback.formRef,
      action,
      onSubmit: blockWhilePending(pending),
    },
    pending,
    wrong,
    errorId: feedback.errorId,
    error: wrong ? sayError(refused) : undefined,
    notice: wrong ? null : (
      <FormNotice
        id={feedback.errorId}
        attempt={feedback.attempt}
        errorKey={state.error}
        reference={state.reference}
      />
    ),
  };
}

function AppBox({ returnTo }: { returnTo: string | undefined }) {
  const t = useTranslations('auth.twoFactor');
  const code = useCodeForm(verifyTwoFactor);
  return (
    <form {...code.form} className="flex flex-col gap-4">
      <ReturnTo path={returnTo} />
      {code.notice}
      <FormField label={t('code')} id="code" error={code.error} errorId={code.errorId}>
        <TextInput
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          invalid={code.wrong}
          errorId={code.errorId}
          size="code"
          required
        />
      </FormField>
      <Button type="submit" size="large" pending={code.pending}>
        {t('verify')}
      </Button>
    </form>
  );
}

function BackupBox({ returnTo }: { returnTo: string | undefined }) {
  const t = useTranslations('auth.twoFactor');
  const code = useCodeForm(verifyBackupCode);
  return (
    <form {...code.form} className="flex flex-col gap-4">
      <ReturnTo path={returnTo} />
      {code.notice}
      <FormField label={t('backupCode')} id="code" error={code.error} errorId={code.errorId}>
        {/* Phones must not capitalise or correct a code (AUDIT M51). */}
        <TextInput
          id="code"
          name="code"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          invalid={code.wrong}
          errorId={code.errorId}
          size="code"
          required
        />
      </FormField>
      <Button type="submit" size="large" pending={code.pending}>
        {t('submitBackup')}
      </Button>
    </form>
  );
}
