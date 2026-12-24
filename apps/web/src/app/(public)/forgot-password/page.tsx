import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from '../../../components/auth/forgot-password-form';
import { Column } from '../../../components/public/column';
import { FormWords } from '../../../components/public/form-words';
import { requestNonce } from '../../../nonce';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.forgotPassword'))('title') };
}

/** A forgotten password, or an invitation link that ran out: a new link by email (AUDIT M26). */
export default async function ForgotPasswordPage() {
  // The emails' own subjects, so that the page and the email cannot part.
  const mail = await getTranslations('mail');
  return (
    <Column>
      <FormWords groups={['forgotPassword', 'check']}>
        <ForgotPasswordForm
          turnstileSiteKey={process.env.TURNSTILE_SITE_KEY ?? ''}
          nonce={await requestNonce()}
          resetSubject={mail('resetPassword.subject')}
          invitationSubject={mail('setPassword.subject')}
        />
      </FormWords>
    </Column>
  );
}
