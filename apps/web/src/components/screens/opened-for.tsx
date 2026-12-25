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

/** The companies in view now, as the frame names them, with commas. */
export const useInView = (): string => String(useContext(CompaniesInView));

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

/**
 * A page, shown only while the frame round it names the companies the page was drawn for
 * (docs/08-design-system.md §5). Otherwise a waiting page stands in its place, and the tab is told
 * (it reads the block, `drawnForOthers()`): it opens the page again, or asks first where something is in hand. An
 * ordinary press of a link finds both the same, and nothing waits.
 *
 * A page that comes for another company is not even drawn, so nothing of it stays when it is drawn
 * again for the right one; a page that was here already is only hidden, with what was typed in it.
 * How the waiting block looks is in `globals.css`, so that no page carries it as a script.
 */
export function InViewOnly({
  companies,
  children,
}: {
  /** The companies the page was drawn for: their ids with commas. */
  companies: string;
  children: ReactNode;
}) {
  const same = useInView() === companies;
  const [shown, setShown] = useState(same);
  if (same && !shown) setShown(true);
  useEffect(() => {
    if (same) return undefined;
    lookAgain();
    if (shown) return undefined;
    // What follows the other tabs comes after the page, and may not have come: with nothing of this
    // page here yet, and nothing open over it, it is loaded again without.
    const again = setInterval(() => {
      if (navigator.onLine && document.querySelector('[role$="dialog"]') === null) {
        window.location.reload();
      }
    }, 5_000);
    return () => {
      clearInterval(again);
    };
  }, [same, shown, companies]);
  return (
    <>
      {same ? null : <div aria-busy data-company-wait={companies} />}
      <div className={same ? 'contents' : 'hidden'}>{shown ? children : null}</div>
    </>
  );
}
