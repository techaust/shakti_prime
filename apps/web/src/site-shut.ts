import type { NextRequest } from 'next/server';
import { isServerAction } from './session-gate';

/**
 * The owner's switch that shuts the site for maintenance (docs/runbooks/deploy.md): the plain
 * variable `BOS_SITE_SHUT`, which an instance reads when it starts. It fails closed: only no value
 * at all or a plain `no` leaves the site open, so a slip of the pen shuts it and never opens it.
 *
 * Kept free of the catalogue and the contracts, so the proxy loads them only while the site is shut
 * (`closed-answer.ts`).
 */
export function siteShut(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const value = (env.BOS_SITE_SHUT ?? '').trim().toLowerCase();
  return value !== '' && value !== 'no';
}

/** The one address that still answers for itself: it says whether the site is shut. */
export const HEALTH_PATH = '/api/v1/health';

/**
 * What a screen's own call (a server action) is told while the site is shut, in place of its answer:
 * the screen finds the word in the failed call and says the sentence for it (`components/screens/settle.ts`).
 */
export const SITE_CLOSED = 'site_closed';

/** Who asked, for the closed answer: a program, a screen that is open, or a person for a page. */
export type Asker = 'program' | 'screen' | 'person';

/** Whether a program asked, and not a person's browser for a page. */
const forProgram = (pathname: string) => /^\/(api|\.well-known|error-words)(\/|$)/.test(pathname);

/** As whose a request is answered while the site is shut; undefined for the health address. */
export function closedFor(request: NextRequest): Asker | undefined {
  const { pathname } = request.nextUrl;
  if (pathname === HEALTH_PATH) return undefined;
  if (forProgram(pathname)) return 'program';
  return isServerAction(request) ? 'screen' : 'person';
}
