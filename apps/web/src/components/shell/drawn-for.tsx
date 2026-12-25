import type { ReactNode } from 'react';
import { currentSession } from '../../auth/current-principal';
import { InViewOnly } from '../screens/in-view-only';

/**
 * Says which companies a page was drawn for, so that the frame never shows it under the name of
 * another one (`InViewOnly`). The frame stays as it is when a link is followed, while the company in
 * view may have been changed in another tab since (docs/07-security.md §3.1). `Page` brings it;
 * a page whose client screen draws its own header stands it round the screen.
 *
 * Somebody who works in one company has nothing to compare, and gets the page alone.
 */
export async function DrawnFor({ children }: { children: ReactNode }) {
  const session = await currentSession();
  if (!session?.principal || session.access.entities.length < 2) return children;
  return <InViewOnly companies={session.principal.entityIds.join()}>{children}</InViewOnly>;
}
