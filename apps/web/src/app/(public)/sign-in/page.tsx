import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { currentSession } from '../../../auth/current-principal';
import { SIGN_IN_REASONS } from '../../../auth/sign-in-reasons';
import { SignInForm } from '../../../components/auth/sign-in-form';
import { codePagePath } from '../../../components/auth/return-to';
import { Column, ColumnHeading } from '../../../components/public/column';
import { FormWords } from '../../../components/public/form-words';
import { SMALL_APART } from '../../../components/public/looks';
import { requestNonce } from '../../../nonce';
import { safeReturnAddress } from '../../../session-gate';

export const dynamic = 'force-dynamic';

/** Each screen names itself, so a change of screen is announced (AUDIT M53). */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.signIn'))('title') };
}

/** Sign-in; a session that may not act stays here with the reason (a suspended or role-less user). */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<'reason' | 'returnTo', string | string[] | undefined>>;
}) {
  const { reason, returnTo } = await searchParams;
  // The BOS screen the person was on when their sign-in ended (WEB-7); never another site.
  const back = safeReturnAddress(returnTo);
  const returning = back === '/home' ? undefined : back;
  const session = await currentSession();
  if (session && session.blocked === undefined) {
    redirect(session.principal ? back : codePagePath('app', returning));
  }
  const [t, frame] = await Promise.all([
    getTranslations('auth.signIn'),
    getTranslations('publicPages'),
  ]);
  return (
    <Column>
      <ColumnHeading title={t('title')} intro={t('intro')} />
      <FormWords groups={['signIn', 'check']}>
        <SignInForm
          turnstileSiteKey={process.env.TURNSTILE_SITE_KEY ?? ''}
          nonce={await requestNonce()}
          returnTo={returning}
          reason={SIGN_IN_REASONS.find((r) => r === reason)}
        />
      </FormWords>
      <p className={SMALL_APART}>{frame('inviteNote')}</p>
    </Column>
  );
}
