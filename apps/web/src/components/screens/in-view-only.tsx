'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { pageOfOthers } from './company-look';
import { useCompaniesInView } from './opened-for';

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
  companies: readonly number[];
  children: ReactNode;
}) {
  const drawnFor = companies.join();
  const same = useCompaniesInView().join() === drawnFor;
  const [shown, setShown] = useState(same);
  if (same && !shown) setShown(true);
  useEffect(
    () => (same ? undefined : pageOfOthers(drawnFor.split(',').map(Number))),
    [same, drawnFor],
  );
  return (
    <>
      {same ? null : (
        <div aria-busy data-company-wait className="flex flex-col gap-6">
          <div className="bg-surface-3 h-8 w-48 animate-pulse rounded-sm motion-reduce:animate-none" />
          <div className="bg-surface-3 h-40 animate-pulse rounded-sm motion-reduce:animate-none" />
        </div>
      )}
      <div className={same ? 'contents' : 'hidden'}>{shown ? children : null}</div>
    </>
  );
}
