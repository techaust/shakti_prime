import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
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
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-12">
      <ShellNotFound looking={<h1 className="text-h1">{t('looking')}</h1>}>
        <div className="flex flex-col gap-2">
          <h1 className="text-h1">{t('title')}</h1>
          <p className="text-text-muted">{t('body')}</p>
        </div>
        <Link
          href="/home"
          className="bg-accent text-accent-fg hover:bg-accent-hover inline-flex h-9 items-center self-start rounded-md px-4 font-medium max-md:h-11"
        >
          {t('home')}
        </Link>
      </ShellNotFound>
    </div>
  );
}
