'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType } from 'react';
import type { InView } from '../screens/company-tabs';
import { leftFields, watchFields } from '../screens/work-in-hand';
import type { CompanyOption } from './menu-triggers';
import type { OtherTabProps } from './other-tab-question';

/**
 * Keeps this tab in step when the company is changed in another tab of the browser
 * (docs/08-design-system.md §5). A tab with nothing in hand opens its page again in the company
 * now chosen, so that its top bar and its page never name two. A tab with work in hand stays as it
 * is and asks: go on here, which brings its own company back for every tab, or change this tab too.
 * Somebody who works in one company has nothing to change, and sees nothing of this.
 *
 * What is typed is followed from the start, the rest (`other-tab-question.tsx`) comes after the
 * page, so that no page's first load carries it.
 */
export function OtherTabCompany({
  companies,
  shown,
}: {
  companies: readonly CompanyOption[];
  /** The one company the page was drawn for; undefined for all of them. */
  shown: number | undefined;
}) {
  return companies.length > 1 ? <Follow companies={companies} shown={shown ?? null} /> : null;
}

function Follow({ companies, shown }: { companies: readonly CompanyOption[]; shown: InView }) {
  const pathname = usePathname();
  useEffect(() => watchFields(document), []);
  useEffect(() => leftFields, [pathname]);

  const [Loaded, setLoaded] = useState<ComponentType<OtherTabProps>>();
  useEffect(() => {
    if (Loaded !== undefined) return undefined;
    const load = () => {
      import('./other-tab-question').then(
        (m) => {
          setLoaded(() => m.OtherTabQuestion);
        },
        // With no signal it did not come: asked for again when the tab comes back to the front.
        () => undefined,
      );
    };
    load();
    document.addEventListener('visibilitychange', load);
    return () => {
      document.removeEventListener('visibilitychange', load);
    };
  }, [Loaded]);
  return Loaded === undefined ? null : <Loaded companies={companies} shown={shown} />;
}
