'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { pageOfOthers } from './company-look';
import { usePageOf } from './opened-for';
import { personChanged } from './this-page';

/**
 * A page, shown only while the frame round it names the person and the companies the page was drawn
 * for (docs/08-design-system.md §5). Otherwise a waiting page stands in its place, and the tab is
 * told: for other companies it opens the page again, or asks first where something is in hand
 * (`pageOfOthers()`); for another person it is covered (`personChanged()`). An ordinary press of a
 * link finds both the same, and nothing waits.
 *
 * A page that comes for another company is not even drawn, so nothing of it stays when it is drawn
 * again for the right one; a page that was here already is only hidden, with what was typed in it.
 */
export function InViewOnly({
  person,
  companies,
  children,
}: {
  person: string;
  companies: readonly number[];
  children: ReactNode;
}) {
  const drawnFor = companies.join();
  const frame = usePageOf();
  const own = (frame?.person ?? '') === person;
  const same = own && (frame?.companies ?? []).join() === drawnFor;
  const [shown, setShown] = useState(same);
  // What was drawn for this person last. Another's page is not put in its place, not even hidden:
  // what they typed in theirs would go with it.
  const [kept, setKept] = useState(children);
  if (own && kept !== children) setKept(children);
  if (same && !shown) setShown(true);
  // Before the page is painted, as the cover has to be.
  useLayoutEffect(() => {
    if (!own) personChanged();
  }, [own]);
  useEffect(
    () => (same || !own ? undefined : pageOfOthers(drawnFor.split(',').map(Number))),
    [same, own, drawnFor],
  );
  return (
    <>
      {same ? null : (
        <div aria-busy className="flex flex-col gap-6">
          <div className="bg-surface-3 h-8 w-48 animate-pulse rounded-sm motion-reduce:animate-none" />
          <div className="bg-surface-3 h-40 animate-pulse rounded-sm motion-reduce:animate-none" />
        </div>
      )}
      <div className={same ? 'contents' : 'hidden'}>{shown ? (own ? children : kept) : null}</div>
    </>
  );
}
