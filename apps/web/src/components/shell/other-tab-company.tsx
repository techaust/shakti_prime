'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import type { InView } from '../screens/company-tabs';
import { leftFields, watchFields } from '../screens/typed-fields';
import { useAfterPage } from '../screens/use-after-page';
import type { CompanyOption } from './menu-triggers';

const loadQuestion = () => import('./other-tab-question').then((m) => m.OtherTabQuestion);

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
  useEffect(() => watchFields(), []);
  useEffect(() => leftFields, [pathname]);

  const Question = useAfterPage(loadQuestion);
  return Question === undefined ? null : <Question companies={companies} shown={shown} />;
}
