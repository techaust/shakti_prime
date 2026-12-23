import { getTranslations } from 'next-intl/server';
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
    <ShellNotFound
      words={{ title: t('title'), body: t('body'), home: t('home'), looking: t('looking') }}
    />
  );
}
