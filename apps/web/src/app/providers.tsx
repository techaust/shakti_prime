'use client';

import type { Theme } from '@shakti/contracts';
import { ThemeProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { SentryLoader } from '../components/observability/sentry-loader';
import { HISTORY_FIRST_SCRIPT } from '../components/screens/history-first';
import type { SentrySettings } from '../observability/sentry-options';
import { THEME_STORAGE_KEY } from '../theme';

/**
 * Theme behaviour from docs/08-design-system.md §7: System by default, Light/Dark override, no flash; and browser
 * error reporting, started after the page is idle when a DSN is set. First of all, the script that
 * hears Back before the router does (`history-first.ts`): given here and not in the layout, whose own
 * parts are written twice into every page, once as HTML and once as the server's data.
 */
export function Providers({
  children,
  defaultTheme,
  nonce,
  sentry,
}: {
  children: ReactNode;
  defaultTheme: Theme;
  /** The request's CSP nonce, for the script below and the one that applies the theme before paint. */
  nonce: string;
  sentry: SentrySettings;
}) {
  return (
    <>
      {/* The browser hides a nonce once it has read it, so the server's and its own differ. */}
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: HISTORY_FIRST_SCRIPT }}
      />
      <ThemeProvider
        attribute="data-theme"
        defaultTheme={defaultTheme}
        enableSystem
        storageKey={THEME_STORAGE_KEY}
        disableTransitionOnChange
        nonce={nonce}
      >
        {children}
        <SentryLoader settings={sentry} />
      </ThemeProvider>
    </>
  );
}
