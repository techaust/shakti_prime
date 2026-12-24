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

/** Whether a program asked, and not a person's browser for a page. */
const forPrograms = (pathname: string) => /^\/(api|\.well-known|error-words)(\/|$)/.test(pathname);

/** The closed answer's address for a request, or undefined for the health address. */
export function closedAddress(request: NextRequest): URL | undefined {
  const { pathname } = request.nextUrl;
  if (pathname === HEALTH_PATH) return undefined;
  const address = new URL(CLOSED_PATH, request.url);
  if (forPrograms(pathname)) address.searchParams.set('as', 'json');
  return address;
}
