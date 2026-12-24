import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FrameLogo } from '../../components/public/frame-logo';
import { LINK, PAGE_WIDTH } from '../../components/public/looks';

/**
 * The frame of the pages a person meets before signing in (docs/08-design-system.md §6): the way
 * past the top, the logo that leads to the landing page, the page itself in one main region, and
 * a foot that is the same everywhere. All of it is server text; a page with a form sends the browser
 * that form's words itself (`FormWords`). A page that prints one part of itself alone marks
 * that part `data-print-alone`, and the top and the foot then stay off the paper.
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('publicPages');
  const offPaper = 'print:group-has-data-print-alone/public:hidden';
  return (
    <div className="bg-surface text-text group/public flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="bg-surface text-text border-border-strong shadow-1 sr-only z-50 rounded-md border font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-3 focus:py-2"
      >
        {t('skip')}
      </a>
      <header className={offPaper}>
        <div className={`${PAGE_WIDTH} flex min-h-15 items-center md:min-h-18`}>
          <Link
            href="/"
            translate="no"
            className="min-h-control-phone inline-flex items-center rounded-md"
          >
            <FrameLogo label={t('home')} className="h-8 w-auto" />
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <footer className={`border-border border-t ${offPaper}`}>
        <div
          className={`${PAGE_WIDTH} text-text-muted text-body-dense flex flex-wrap items-center gap-x-6 gap-y-1 py-5 md:py-6`}
        >
          <Link href="/privacy" className={LINK}>
            {t('privacyNotice')}
          </Link>
          <p>{t('footNote')}</p>
        </div>
      </footer>
    </div>
  );
}
