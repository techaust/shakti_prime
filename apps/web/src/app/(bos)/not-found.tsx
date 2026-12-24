import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buttonLook } from '../../components/button-look';
import { ScreenMessage } from '../../components/screens/screen-message';
import { ShellNotFound } from '../../components/shell/shell-not-found';

/**
 * A BOS address with nothing to show, inside the app shell, so the menu, company switcher and
 * search stay and the page keeps the shell's one main region (docs/08-design-system.md §5).
 * Next.js draws this for every page of the group, beside the page itself, so nothing is read here:
 * the look for a record of another company starts in the browser, when the page is shown.
 */
export default async function BosNotFound() {
  const t = await getTranslations('notFound');
  return (
    <ShellNotFound looking={<h1 className="text-h2 px-6 py-12 text-center">{t('looking')}</h1>}>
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
    </ShellNotFound>
  );
}
