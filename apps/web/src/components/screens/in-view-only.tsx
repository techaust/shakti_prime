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
  /** The companies the page was drawn for: their ids with commas. */
  companies: string;
  children: ReactNode;
}) {
  const same = String(useCompaniesInView()) === companies;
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
