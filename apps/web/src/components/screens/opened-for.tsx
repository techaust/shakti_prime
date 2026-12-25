'use client';

import { useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { lookAgain, PageOf, personChanged, showPage } from './this-page';

// What stands round a page of the BOS. In one file, as every page carries it: apart, each page's own
// code held a copy of its smallest parts.

/**
 * Says whose page this is and which companies are in view: the `(bos)` layout's, as the frame
 * names them. A tab stays the person's it was opened for. When the server draws the frame again for
 * another one, who signed in since, the frame drawn last for its own person stays: nothing of the
 * other's enters the tab, and nothing in it is lost with the frame that held it. `OtherPerson`, told
 * by the layout too, covers it.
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
  const drawn = { person, companies, children };
  const [frame, setFrame] = useState(drawn);
  if (person === frame.person && children !== frame.children) setFrame(drawn);
  // Before the effects of what stands in the page, which may already ask for something.
  // Nothing asks once the frame is gone, and the next one says its own.
  useLayoutEffect(() => {
    showPage(frame);
  }, [frame]);
  return <PageOf value={frame}>{frame.children}</PageOf>;
}

/**
 * A page, shown only while the frame round it names the person and the companies the page was drawn
 * for (docs/08-design-system.md §5). Otherwise a waiting page stands in its place, and the tab is
 * told: for other companies it reads the block (`drawnForOthers()`) and opens the page again, or
 * asks first where something is in hand; for another person it is covered. An ordinary press of a
 * link finds both the same, and nothing waits.
 *
 * A page that comes for others is not even drawn. One that was here already stays as it was drawn
 * last, only hidden: were theirs put in its place, what was typed in it would go with it.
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
  const [kept, setKept] = useState(same ? children : null);
  if (same && kept !== children) setKept(children);
  useEffect(() => {
    if (!own) personChanged();
    else if (!same) lookAgain();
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
      <div className={same ? 'contents' : 'hidden'}>{same ? children : kept}</div>
    </>
  );
}
