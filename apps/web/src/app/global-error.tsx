'use client';

import { ScreenMessage } from '../components/screens/screen-message';
import { referenceFromDigest } from '../reference';
import { GLOBAL_ERROR_COPY as t } from './global-error-copy';
import './globals.css';

/** `buttonLook()` in short: this file is its own copy of all it uses, and in every page's first load. */
const BUTTON = 'rounded-md px-4 font-medium';

/**
 * The last resort when the root layout itself fails (AUDIT M38). It renders its own document and
 * takes its few sentences from `global-error-copy.ts`, because the layout that provides
 * translations is what failed, and the whole catalogue would ship with every page.
 */
export default function GlobalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** Reads the page again from the server, then clears the error (Next.js 16). */
  retry?: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main className="flex min-h-dvh flex-col justify-center px-4">
          <ScreenMessage
            title={t.title}
            actions={
              <>
                <button
                  type="button"
                  onClick={retry ?? reset}
                  className={`bg-accent text-accent-fg ${BUTTON}`}
                >
                  {t.retry}
                </button>
                <a href="/home" className={`border-border-strong border ${BUTTON}`}>
                  {t.home}
                </a>
              </>
            }
          >
            <div className="text-text-muted">
              <p>{error.digest === undefined ? t.bodyNoReference : t.body}</p>
              {error.digest === undefined ? null : (
                <p className="mt-2 tabular-nums">
                  {t.reference.replace('{reference}', referenceFromDigest(error.digest))}
                </p>
              )}
            </div>
          </ScreenMessage>
        </main>
      </body>
    </html>
  );
}
