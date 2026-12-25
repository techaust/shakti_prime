import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';

/** Ask, Files and the Playbook, which answer one another. */
export type RelatedPage = 'ask' | 'files' | 'playbook';

const HREF = {
  ask: '/ask',
  files: '/knowledge',
  playbook: '/knowledge/playbook',
} as const satisfies Record<RelatedPage, Route>;

/**
 * The line at the head of Ask, Files and the Playbook that leads to the others this person may
 * open. The page names those; with none the line is not there.
 */
export function RelatedPages({ pages }: { pages: readonly RelatedPage[] }) {
  const t = useTranslations('knowledgePages');
  if (pages.length === 0) return null;
  return (
    <nav aria-label={t('label')} className="flex flex-wrap gap-x-5 gap-y-1">
      {pages.map((page) => (
        <Link
          key={page}
          href={HREF[page]}
          className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline"
        >
          {t(page)}
        </Link>
      ))}
    </nav>
  );
}
