import { Section } from '@shakti/ui/section';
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
 * The person's own password and devices, from their menu: the phone their calls ring first, where
 * they are signed in (SR1-L1) and the password change. Taking new leads, the theme, the stronger
 * contrast and Sign out stand in the menu itself.
 */
export default async function ProfilePage() {
  // Everyone who is signed in has a profile; it is reached from the profile menu, not the menu.
  await screenAccess();
  const t = await getTranslations('profile');
  const auth = await getTranslations('auth');
  return (
    <Page width="form" title={t('title')} description={t('intro')}>
      <div className="flex flex-col gap-8">
        <DialPhoneSection />
        <SignInsSection />
        <div id="change-password" className="scroll-mt-20">
          <Section title={auth('changePassword.title')}>
            <ChangePasswordForm />
          </Section>
        </div>
      </div>
    </Page>
  );
}
