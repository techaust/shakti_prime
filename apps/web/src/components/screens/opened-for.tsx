'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// What a page and its forms know of the company in view. In one file, as every page of the BOS carries
// it: apart, each page's own code held a copy of its smallest parts.

const CompaniesInView = createContext<readonly number[]>([]);

/** Says which companies are in view: the `(bos)` layout's, as the top bar names them. */
export function CompaniesInViewProvider({
  companies,
  children,
}: {
  companies: readonly number[];
  children: ReactNode;
}) {
  return <CompaniesInView value={companies}>{children}</CompaniesInView>;
}

/**
 * The companies in view when this form was opened. They stay the form's own while it is open: when
 * another tab changes the company and the page is drawn again around what the person typed, the
 * form still says what it was opened for, and the server refuses to save it anywhere else
 * (docs/07-security.md §3.1). Empty outside the BOS's own screens.
 */
export function useOpenedFor(): readonly number[] {
  const companies = useContext(CompaniesInView);
  return useState(companies)[0];
}

/** What a save that was refused for the company says to the page. */
export const COMPANY_LOOK = 'shakti:company-look';

/** Asks the page to look again which company is in view (`company-tabs.ts`). */
export function lookAgain(): void {
  window.dispatchEvent(new Event(COMPANY_LOOK));
}

/** Looks again when an answer was refused because another tab changed the company meanwhile. */
export function lookIfChanged(error: string): void {
  if (error === 'company_changed') lookAgain();
}

let others: string | undefined;

/** The companies the page on the screen was drawn for, with commas, while the frame names others. */
export const drawnForOthers = (): string | undefined => others;

/** Notes them and has the tab look; the function it answers says the page is gone or right again. */
export function pageOfOthers(companies: string): () => void {
  others = companies;
  lookAgain();
  return () => {
    others = undefined;
  };
}

/**
 * A page, shown only while the frame round it names the companies the page was drawn for
 * (docs/08-design-system.md §5). Otherwise a waiting page stands in its place, and the tab is told
 * (`pageOfOthers()`): it opens the page again, or asks first where something is in hand. An
 * ordinary press of a link finds both the same, and nothing waits.
 *
 * A page that comes for another company is not even drawn, so nothing of it stays when it is drawn
 * again for the right one; a page that was here already is only hidden, with what was typed in it.
 */
export function InViewOnly({
  companies,
  children,
}: {
  /** The companies the page was drawn for: their ids with commas. */
  companies: string;
  children: ReactNode;
}) {
  const same = String(useContext(CompaniesInView)) === companies;
  const [shown, setShown] = useState(same);
  if (same && !shown) setShown(true);
  useEffect(() => (same ? undefined : pageOfOthers(companies)), [same, companies]);
  return (
    <>
      {same ? null : (
        <div
          aria-busy
          data-company-wait
          className="bg-surface-3 h-40 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      )}
      <div className={same ? 'contents' : 'hidden'}>{shown ? children : null}</div>
    </>
  );
}
