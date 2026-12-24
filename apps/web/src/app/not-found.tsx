import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buttonLook } from '../components/button-look';
import { ScreenMessage } from '../components/screens/screen-message';

/** An address that leads nowhere (AUDIT M38): a plain sentence and a way back. */
export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main className="flex min-h-dvh flex-col justify-center px-4">
      <ScreenMessage
        title={t('title')}
        actions={
          <Link href="/home" className={`inline-flex items-center ${buttonLook('primary')}`}>
            {t('home')}
          </Link>
        }
      >
        <p className="text-text-muted">{t('body')}</p>
      </ScreenMessage>
    </main>
  );
}
