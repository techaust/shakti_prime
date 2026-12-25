import { getTranslations } from 'next-intl/server';
import { buttonLook } from '../components/button-look';
import { ScreenMessage } from '../components/screens/screen-message';

/**
 * An address that leads nowhere (AUDIT M38): a plain sentence and a way back. The way back is a
 * plain link, as on the error screen: both are in the first load of every page.
 */
export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main className="flex min-h-dvh flex-col justify-center px-4">
      <ScreenMessage
        title={t('title')}
        actions={
          <a href="/home" className={buttonLook('primary')}>
            {t('home')}
          </a>
        }
      >
        <p className="text-text-muted">{t('body')}</p>
      </ScreenMessage>
    </main>
  );
}
