import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { listOwnSignIns } from '../../actions/sign-ins';
import { firstFailure } from '../../screens/result';
import { FailureMessage } from '../screens/failure';
import { SignInsPanel } from './sign-ins-panel';

/**
 * Password and devices, "Where you are signed in" (SR1-L1): the person's own browsers and field app
 * phones, read on the server for the first paint; signing one out happens in `SignInsPanel`.
 */
export async function SignInsSection() {
  const t = await getTranslations('profile.signIns');
  const result = await listOwnSignIns();
  return (
    <div id="sign-ins" className="scroll-mt-20">
      <Section title={t('heading')}>
        <p className="text-text-muted">{t('intro')}</p>
        {result.ok ? (
          <SignInsPanel initial={result.data} />
        ) : (
          <FailureMessage failure={firstFailure(result)} />
        )}
      </Section>
    </div>
  );
}
