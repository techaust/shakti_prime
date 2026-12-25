import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { navAnyOf, navRequires } from '../nav';
import { screenAccess, screenTitle, type ScreenAccess } from './access';

// Who opens the library of reports and its pages: whoever its menu entry is shown to. The library is
// a manager's, but the stock reports are any reader's of the company's stock, so the entry asks for
// one of two grants; each report then asks for its own.

/** The signed-in person of a page of the library, or the not-found screen. */
export async function reportsAccess(): Promise<ScreenAccess> {
  const screen = await screenAccess(navRequires('reports'));
  if (!navAnyOf('reports').some((g) => screen.can(g.key, g.scope))) notFound();
  return screen;
}

/** A page's title in the browser's tab, for whoever may open the library. */
export const reportsTitle = (title: string): Promise<Metadata> =>
  screenTitle(navRequires('reports'), title, navAnyOf('reports'));
