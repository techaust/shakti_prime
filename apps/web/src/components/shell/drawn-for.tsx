import type { ReactNode } from 'react';
import { currentSession } from '../../auth/current-principal';
import { InViewOnly } from '../screens/opened-for';

/**
 * Says for whom and for which companies a page was drawn, so that the frame never shows it under
 * the name of another one (`InViewOnly`). The frame stays as it is when a link is followed, while
 * the company in view may have been changed, or somebody else signed in, in another tab since
 * (docs/07-security.md §3.1). `Page` brings it; a page whose client screen draws its own header
 * stands it round the screen.
 */
export async function DrawnFor({ children }: { children: ReactNode }) {
  const principal = (await currentSession())?.principal;
  if (principal === undefined) return children;
  return (
    <InViewOnly person={principal.id} companies={principal.entityIds.join()}>
      {children}
    </InViewOnly>
  );
}
