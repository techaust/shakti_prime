import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentSession, TWO_FACTOR_PENDING_COOKIE } from '../../../auth/current-principal';
import { CodeForm } from '../../../components/auth/code-form';
import { EnrolForm } from '../../../components/auth/enrol-form';
import { LightOnPaper } from '../../../components/light-on-paper';
import { Column } from '../../../components/public/column';
import { FormWords } from '../../../components/public/form-words';
import { safeReturnAddress } from '../../../session-gate';

export const dynamic = 'force-dynamic';

/** An address can name a field twice, which gives a list; none of these is read as one. */
type Search = Promise<Record<'returnTo' | 'use', string | string[] | undefined>>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const [t, session, { use }] = await Promise.all([
    getTranslations('auth.twoFactor'),
    currentSession(),
    searchParams,
  ]);
  if (session) return { title: t('enrolTitle') };
  return { title: t(use === 'backup' ? 'backupTitle' : 'verifyTitle') };
}

/**
 * Two screens in one route: with a session whose role still needs an authenticator app, its
 * set-up; while a sign-in waits for its second factor, code entry, with a backup code at
 * `?use=backup`. Anyone else goes to sign in, rather than meeting a code form for no sign-in
 * (AUDIT L36).
 */
export default async function TwoFactorPage({ searchParams }: { searchParams: Search }) {
  const { returnTo, use } = await searchParams;
  const session = await currentSession();
  // The BOS screen the sign-in started from (WEB-7); never another site.
  const back = safeReturnAddress(returnTo);
  const returning = back === '/home' ? undefined : back;
  if (session?.blocked !== undefined) redirect('/sign-in?reason=no_access');
  if (session?.principal) redirect(back);
  if (session) {
    return (
      <Column>
        <LightOnPaper />
        <FormWords groups={['twoFactor', 'check']}>
          <EnrolForm person={session.session.userId} returnTo={returning} />
        </FormWords>
      </Column>
    );
  }
  if ((await cookies()).get(TWO_FACTOR_PENDING_COOKIE) === undefined) redirect('/sign-in');
  return (
    <Column>
      <FormWords groups={['twoFactor', 'check']}>
        <CodeForm use={use === 'backup' ? 'backup' : 'app'} returnTo={returning} />
      </FormWords>
    </Column>
  );
}
