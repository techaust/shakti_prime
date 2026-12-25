import { Button } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ShellNotFound } from '../../../../../components/shell/shell-not-found';

/**
 * A project that is not there, or not the reader's to open, with the way back to Projects. One of
 * another of the reader's companies is found first, as on every page (`shell-not-found.tsx`).
 */
export default async function ProjectNotFound() {
  const t = await getTranslations('projects.missing');
  const shell = await getTranslations('notFound');
  return (
    <div className="max-w-form flex w-full flex-col gap-6">
      <ShellNotFound looking={<h1 className="text-h1">{shell('looking')}</h1>}>
        <div className="flex flex-col gap-2">
          <h1 className="text-h1">{t('title')}</h1>
          <p className="text-text-muted">{t('body')}</p>
        </div>
        <div>
          <Button asChild>
            <Link href="/projects">{t('back')}</Link>
          </Button>
        </div>
      </ShellNotFound>
    </div>
  );
}
