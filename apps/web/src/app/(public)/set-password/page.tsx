import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SetPasswordForm } from '../../../components/auth/set-password-form';
import { Column } from '../../../components/public/column';
import { FormWords } from '../../../components/public/form-words';

export const dynamic = 'force-dynamic';

type Search = Promise<Record<'token' | 'error', string | string[] | undefined>>;

/** The link's token, or nothing for a link that is dead already (the auth module sends `error`). */
async function tokenOf(searchParams: Search): Promise<string | undefined> {
  const { token, error } = await searchParams;
  return typeof token !== 'string' || token === '' || error !== undefined ? undefined : token;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const [t, token] = await Promise.all([
    getTranslations('auth.setPassword'),
    tokenOf(searchParams),
  ]);
  return { title: t(token === undefined ? 'expiredTitle' : 'title') };
}

/** Landing page of the invite and reset links; the auth module redirects here with `?token=`. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Search }) {
  return (
    <Column>
      <FormWords groups={['setPassword', 'check']}>
        <SetPasswordForm token={await tokenOf(searchParams)} />
      </FormWords>
    </Column>
  );
}
