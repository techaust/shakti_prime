import { NextResponse, type NextRequest } from 'next/server';
import { realtimeConnectOrigins } from './calls/transport';
import {
  contentSecurityPolicy,
  fileUploadOrigins,
  mapTileOrigins,
  sentryIngestOrigin,
} from './csp';
import { needsSignIn, PATH_HEADER, SERVER_ACTION_HEADER, signInPath } from './session-gate';
import { CLOSED_FOR_HEADER, closedAddress, siteShut } from './site-shut';

/**
 * What is no page: the JSON routes, the push service worker and a page the browser loads ahead.
 * They take the fixed headers and go through untouched while the site is open.
 */
function pageAsked(request: NextRequest): boolean {
  const { pathname } = request.nextUrl;
  return !(
    pathname.startsWith('/api') ||
    pathname.startsWith('/push-sw.js') ||
    request.headers.has('next-router-prefetch') ||
    request.headers.get('purpose') === 'prefetch'
  );
}

/**
 * Runs before every request but those for static files. While the owner has shut the site, each gets
 * the closed answer here and no other part of the app runs, so a queue's or a provider's late
 * delivery writes nothing and is sent again later (`site-shut.ts`).
 *
 * Before a page: a BOS screen asked for without a session cookie goes to
 * sign-in at once, which brings them back to it (ARCHITECTURE §4; only the cookie's presence is
 * checked here, the full check stays in the `(bos)` layout and `currentPrincipal()`). A server
 * action's call goes through, so the action itself answers `unauthorized` (WEB-7). Every other page gets a fresh nonce and
 * the Content-Security-Policy that trusts it (AUDIT L43): Next.js adds the nonce to its own
 * scripts from the request header; a page reads it through `requestNonce()` for scripts it loads
 * itself.
 */
export function proxy(request: NextRequest): NextResponse {
  if (siteShut()) {
    const closed = closedAddress(request);
    if (closed === undefined) return NextResponse.next();
    const headers = new Headers(request.headers);
    headers.set(CLOSED_FOR_HEADER, closed.asker);
    return NextResponse.rewrite(closed.address, { request: { headers } });
  }
  if (!pageAsked(request)) return NextResponse.next();
  const serverAction = request.method === 'POST' && request.headers.has(SERVER_ACTION_HEADER);
  const { pathname } = request.nextUrl;
  if (needsSignIn(pathname, (name) => request.cookies.get(name)?.value, serverAction)) {
    return NextResponse.redirect(new URL(signInPath(pathname), request.url));
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = contentSecurityPolicy(
    nonce,
    process.env.NODE_ENV === 'development',
    sentryIngestOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN),
    fileUploadOrigins(process.env),
    [...realtimeConnectOrigins(process.env), ...mapTileOrigins(process.env)],
  );
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  // The path asked for, for the `(bos)` layout's sign-in redirect (`expiredSignInPath`); set here,
  // so a value the browser sent is replaced.
  requestHeaders.set(PATH_HEADER, pathname);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    // Everything but the build's own static files. The development file store is left out too: its
    // uploads may be larger than the proxy passes on, and its route asks for the switch itself.
    '/((?!_next/static|_next/image|icon.svg|api/v1/files/local/).*)',
  ],
};
