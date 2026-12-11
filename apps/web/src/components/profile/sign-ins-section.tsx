import { getTranslations } from 'next-intl/server';
import { listOwnSignIns } from '../../actions/sign-ins';
import { SignInsPanel } from './sign-ins-panel';

/**
 * Settings › Profile, "Where you are signed in" (SR1-L1): the person's own browsers and field app
 * phones, read on the server for the first paint; signing one out happens in `SignInsPanel`.
 */
export async function SignInsSection() {
  const t = await getTranslations('profile.signIns');
  const result = await listOwnSignIns();
  return (
    <section
      id="sign-ins"
      aria-labelledby="sign-ins-heading"
      className="bg-surface border-border flex scroll-mt-20 flex-col gap-4 rounded-lg border p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="sign-ins-heading" className="font-semibold">
          {t('heading')}
        </h2>
        <p className="text-text-muted text-sm">{t('intro')}</p>
      </div>
      {result.ok ? (
        <SignInsPanel initial={result.data} />
      ) : (
        <p role="alert" className="text-danger text-sm">
          {t('loadFailed')}
        </p>
      )}
    </section>
  );
}
