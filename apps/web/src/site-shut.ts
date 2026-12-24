import type { NextRequest } from 'next/server';

/**
 * The owner's switch that shuts the site for maintenance (docs/runbooks/deploy.md): the plain
 * variable `BOS_SITE_SHUT`, which an instance reads when it starts. It fails closed: only no value
 * at all or a plain `no` leaves the site open, so a slip of the pen shuts it and never opens it.
 *
 * Kept free of every other module, so the proxy loads nothing but this file for it.
 */
export function siteShut(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const value = (env.BOS_SITE_SHUT ?? '').trim().toLowerCase();
  return value !== '' && value !== 'no';
}

/** The one address that still answers for itself: it says whether the site is shut. */
export const HEALTH_PATH = '/api/v1/health';
/** Where the proxy sends everything else while the site is shut (`app/closed/route.ts`). */
export const CLOSED_PATH = '/closed';

/** Who asked, for the closed answer: a rewritten request keeps the address it was made with. */
export const CLOSED_FOR_HEADER = 'x-shakti-closed-for';

/** Whether a program asked, and not a person's browser for a page. */
const forProgram = (pathname: string) => /^\/(api|\.well-known|error-words)(\/|$)/.test(pathname);

/** Where a request goes while the site is shut, and as whose; undefined for the health address. */
export function closedAddress(
  request: NextRequest,
): { address: URL; asker: 'program' | 'person' } | undefined {
  const { pathname } = request.nextUrl;
  if (pathname === HEALTH_PATH) return undefined;
  return {
    address: new URL(CLOSED_PATH, request.url),
    asker: forProgram(pathname) ? 'program' : 'person',
  };
}
