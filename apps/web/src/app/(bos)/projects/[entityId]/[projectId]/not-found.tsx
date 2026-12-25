import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buttonLook } from '../../../../../components/button-look';
import { ScreenMessage } from '../../../../../components/screens/screen-message';
import { ShellNotFound } from '../../../../../components/shell/shell-not-found';

/**
 * A part of a project that is not there, or not the reader's to open, with the way back to Projects. One of
 * another of the reader's companies is found first, as on every page (`shell-not-found.tsx`).
 */
export default async function ProjectNotFound() {
  const t = await getTranslations('projects.missing');
  const shell = await getTranslations('notFound');
  return (
    <ShellNotFound looking={<h1 className="text-h2 py-12 text-center">{shell('looking')}</h1>}>
      <ScreenMessage
        title={t('title')}
        actions={
          <Link href="/projects" className={buttonLook('primary')}>
            {t('back')}
          </Link>
        }
      >
        <p className="text-text-muted">{t('body')}</p>
      </ScreenMessage>
    </ShellNotFound>
  );
}
