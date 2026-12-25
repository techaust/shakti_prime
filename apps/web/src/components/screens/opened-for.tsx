'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { OpenedFor } from '../../opened-for';
import { coverPage, personChanged, showPage } from './this-page';

// What a page and its forms know of its person and the company in view. In one file, as every page of
// the BOS carries it: apart, each page's own code held a copy of its smallest parts.

const PageOf = createContext<OpenedFor | undefined>(undefined);

/**
 * Says whose page this is and which companies are in view: the `(bos)` layout's, as the frame
 * names them. A tab stays the person's it was opened for: when the server draws the frame again for
 * another one, who signed in since, nothing in it is theirs, and `other-person.tsx` covers it.
 */
export function PageOfProvider({
  person,
  companies,
  children,
}: {
  person: string;
  companies: readonly number[];
  children: ReactNode;
}) {
  const [mine] = useState(person);
  // A form opened after that redraw is still on this person's tab: were it to name the other one, it
  // would be saved as theirs.
  const page = useMemo(() => ({ person: mine, companies }), [mine, companies]);
  // Before the effects of what stands in the page, which may already ask for something, and before
  // the frame that names the other person is painted.
  useLayoutEffect(() => {
    showPage(page);
    if (person !== mine) personChanged();
  }, [page, person, mine]);
  useLayoutEffect(
    () => () => {
      showPage(undefined);
      coverPage(false);
    },
    [],
  );
  return <PageOf value={page}>{children}</PageOf>;
}

/**
 * Whose page this form stands on, and the companies in view when it was opened. They stay the
 * form's own while it is open: when another tab changes the company or the person and the page is
 * drawn again around what was typed, the form still says what it was opened for, and the server
 * refuses to save it anywhere else (docs/07-security.md §3.1). Undefined outside the BOS's own
 * screens.
 */
export function useOpenedFor(): OpenedFor | undefined {
  const page = useContext(PageOf);
  return useState(page)[0];
}

/** What a save that was refused for the company says to the page. */
export const COMPANY_LOOK = 'shakti:company-look';

/** Asks the page to look again which company is in view (`company-tabs.ts`). */
export function lookAgain(): void {
  window.dispatchEvent(new Event(COMPANY_LOOK));
}

/**
 * Looks again when an answer was refused because another tab changed the company meanwhile, or
 * because somebody else signed in there.
 */
export function lookIfChanged(error: string): void {
  if (error === 'company_changed') lookAgain();
  if (error === 'person_changed') personChanged();
}

/**
 * A page, shown only while the frame round it names the person and the companies the page was drawn
 * for (docs/08-design-system.md §5). Otherwise a waiting page stands in its place, and the tab is
 * told: for other companies it reads the block (`drawnForOthers()`) and opens the page again, or
 * asks first where something is in hand; for another person it is covered. An ordinary press of a
 * link finds both the same, and nothing waits.
 *
 * A page that comes for others is not even drawn, so nothing of it stays when it is drawn again for
 * the right ones; a page that was here already is only hidden, with what was typed in it. Another
 * person's page is not put in its place, not even hidden: what was typed would go with it.
 */
export function InViewOnly({
  person,
  companies,
  children,
}: {
  person: string;
  /** The companies the page was drawn for: their ids with commas. */
  companies: string;
  children: ReactNode;
}) {
  const frame = useContext(PageOf);
  const own = (frame?.person ?? '') === person;
  const same = own && String(frame?.companies ?? '') === companies;
  const [shown, setShown] = useState(same);
  const [kept, setKept] = useState(children);
  if (same && !shown) setShown(true);
  if (own && kept !== children) setKept(children);
  useLayoutEffect(() => {
    if (!own) personChanged();
  }, [own]);
  useEffect(() => {
    if (own && !same) lookAgain();
  }, [own, same, companies]);
  return (
    <>
      {same ? null : (
        <div
          aria-busy
          data-company-wait={own ? companies : undefined}
          className="bg-surface-3 h-40 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      )}
      <div className={same ? 'contents' : 'hidden'}>{shown ? (own ? children : kept) : null}</div>
    </>
  );
}
