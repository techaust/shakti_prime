import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from '../../../../components/auth/home-forms';
import { DialPhoneSection } from '../../../../components/profile/dial-phone-section';
import { SignInsSection } from '../../../../components/profile/sign-ins-section';
import { Page } from '../../../../components/shell/page';
import { screenAccess, screenTitle } from '../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(undefined, (await getTranslations('profile'))('title'));
}

/**
 * Password and devices, from the person's menu: the password change, where the person is signed in
 * (SR1-L1) and, for whoever dials, the phone their calls ring first. Light or dark, the stronger
 * contrast and taking new leads are switches of that menu itself.
 */
export default async function ProfilePage() {
  // Everyone who is signed in has these; the page is reached from the person's menu, not the menu.
  await screenAccess();
  const t = await getTranslations('profile');
  return (
    <Page width="form" title={t('title')} description={t('intro')} className="gap-8">
      <section id="change-password" className="scroll-mt-20">
        <ChangePasswordForm />
      </section>
      <SignInsSection />
      <DialPhoneSection />
    </Page>
  );
}
