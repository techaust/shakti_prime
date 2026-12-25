'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { AfterPage } from '../screens/after-page';
import { watchFields } from '../screens/typed-fields';
import type { CompanyOption } from './menu-triggers';

const loadQuestion = () => import('./other-tab-question').then((m) => m.OtherTabQuestion);

/**
 * Keeps this tab in step when the company is changed in another tab of the browser
 * (docs/08-design-system.md §5). A tab with nothing in hand opens its page again in the company
 * now chosen, so that its top bar and its page never name two. A tab with work in hand stays as it
 * is and asks: go on here, which brings its own company back for every tab, or change this tab too.
 * Somebody who works in one company has nothing to change: the shell leaves this out for them.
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
  const pathname = usePathname();
  // Another page is another set of fields.
  useEffect(() => watchFields(), [pathname]);
  return <AfterPage load={loadQuestion} companies={companies} shown={shown ?? null} />;
}
