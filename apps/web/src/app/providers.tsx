'use client';

import type { Theme } from '@shakti/contracts';
import { ThemeProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { SentryLoader } from '../components/observability/sentry-loader';
import { KeepPageName } from '../components/page-name';
import type { SentrySettings } from '../observability/sentry-options';

/**
 * next-themes keeps the active choice in localStorage under this key. Here and not in `theme.ts`,
 * whose cookies would otherwise be in every page's first load for it.
 */
const THEME_STORAGE_KEY = 'theme';

/**
 * Theme behaviour from docs/08-design-system.md §7: System by default, Light/Dark override, no flash; browser
 * error reporting, started after the page is idle when a DSN is set; and the tab's name, kept while
 * the next page's is on its way.
 */
export function Providers({
  children,
  defaultTheme,
  nonce,
  sentry,
}: {
  children: ReactNode;
  defaultTheme: Theme;
  /** The request's CSP nonce, for the inline script that applies the theme before paint. */
  nonce: string;
  sentry: SentrySettings;
}) {
  return (
    <ThemeProvider
      attribute="data-theme"
      defaultTheme={defaultTheme}
      enableSystem
      storageKey={THEME_STORAGE_KEY}
      disableTransitionOnChange
      nonce={nonce}
    >
      {children}
      <KeepPageName />
      <SentryLoader settings={sentry} />
    </ThemeProvider>
  );
}
