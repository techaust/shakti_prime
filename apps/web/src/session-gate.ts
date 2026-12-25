/**
 * The optimistic session check the proxy runs before a BOS screen (ARCHITECTURE §4): a request
 * for a `(bos)` route that carries no session cookie at all goes straight to sign-in. It reads
 * only the cookie's presence; whether the session is live, revoked or still waiting for its
 * second factor is decided by the `(bos)` layout and `currentPrincipal()`.
 *
 * Kept free of the auth module, so the proxy loads nothing but this file on every request.
 */

/**
 * Better Auth's session cookie: `<prefix>.session_token` over plain HTTP (local), and the
 * `__Host-` name `create-auth.ts` sets when cookies are secure.
 */
export const SESSION_COOKIE = 'shakti.session_token';
export const SECURE_SESSION_COOKIE = '__Host-shakti-session';

/**
 * The first path segment of every screen in the `(bos)` route group. `session-gate.test.ts`
 * checks this list against the folders of `app/(bos)`, so a new screen cannot be left out.
 */
export const BOS_PREFIXES = [
  '/home',
  '/leads',
  '/customers',
  '/duplicates',
  '/quotes',
  '/orders',
  '/dealer-credit',
  '/targets',
  '/converters',
  '/converting',
  '/messages',
  '/inbox',
  '/imports',
  '/price-master',
  '/catalogue',
  // U1 vendors and supplier quotes.
  '/procurement',
  // TC2 Tally checks.
  '/tally-checks',
  '/admin',
  '/settings',
  '/design',
  '/calling',
  '/knowledge',
  '/ask',
  '/voice',
  // H1 stock ledger
  '/inventory',
  // HR1 people and leave
  '/hr',
  // A person's own days, leave, claims and incentives; F4's address of the claims leads there.
  '/my-work',
  '/expenses',
  // FN3 collections, TC3 reconciliation and FN4 the month-end stock check
  '/finance',
  // J1 projects
  '/projects',
  // RP1a the report library
  '/reports',
] as const;

/** True for a path inside the `(bos)` route group. */
export function isBosPath(pathname: string): boolean {
  return BOS_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** True when the request names a session cookie with a value (live or not). */
export function hasSessionCookie(cookie: (name: string) => string | undefined): boolean {
  return [SESSION_COOKIE, SECURE_SESSION_COOKIE].some((name) => (cookie(name) ?? '') !== '');
}

/**
 * True when the proxy should send this request to sign-in before any screen code runs. A server
 * action's call (a POST naming the action) is never redirected: an action asked of an ended
 * session answers `unauthorized` itself, and the screen sends the person to sign in from where
 * they were (WEB-7). A redirect would turn that answer into an unreadable one.
 */
export function needsSignIn(
  pathname: string,
  cookie: (name: string) => string | undefined,
  serverAction = false,
): boolean {
  return !serverAction && isBosPath(pathname) && !hasSessionCookie(cookie);
}

/**
 * The request header the proxy sets to the path asked for, so the `(bos)` layout, which is not
 * told its path, can send a person whose session has ended back to it (`expiredSignInPath`).
 */
export const PATH_HEADER = 'x-shakti-path';

/**
 * Where the `(bos)` layout sends a request whose session cookie names no live session (it expired
 * or was ended): sign-in, saying why, and back to the screen afterwards (WEB-7). The path comes
 * from the proxy's header and is checked again by `safeReturnPath`.
 */
export function expiredSignInPath(requestHeaders: Headers): string {
  return signInPath(requestHeaders.get(PATH_HEADER) ?? '/home', 'session_ended');
}

/** The header Next.js sends with a server action's call. */
export const SERVER_ACTION_HEADER = 'next-action';

/** A download that names its file in the query, which no way back carries, and the page it is on. */
const DOWNLOAD_OF = /^(\/hr\/salary-sheets\/[^/]+)\/file$/;

/**
 * The sign-in screen that brings the person back to `from` (a BOS screen; a download goes to the
 * page it is on, anything else home) once they have signed in, saying why they are there when
 * `reason` names a sign-in reason.
 */
export function signInPath(from: string, reason?: 'session_ended'): string {
  const back = safeReturnPath(from).replace(DOWNLOAD_OF, '$1');
  const query = new URLSearchParams();
  if (reason !== undefined) query.set('reason', reason);
  if (back !== '/home') query.set('returnTo', back);
  const text = query.toString();
  return text === '' ? '/sign-in' : `/sign-in?${text}`;
}

/** Stands for our own site while an address is folded; no address can name it. */
const OWN_SITE = 'http://bos.invalid';

/**
 * Characters no screen of the BOS has in its path, as the folded address writes them: coded
 * slashes, backslashes, dots, percent signs and control characters, and everything past plain
 * English letters, where some signs look or are read like a slash or a dot. A server on the way may
 * read each as the character it stands for.
 */
const NEVER_IN_A_PATH = /%(?:2f|5c|2e|25|[01][0-9a-f]|7f|[89a-f][0-9a-f])/i;
/** Longer than any address of a screen with its filters; browsers and servers cut longer ones. */
const LONGEST_ADDRESS = 2_000;

/**
 * A BOS screen's address as a browser reads it, or nothing. A browser does not go where the text
 * points but where it folds: `/leads/..//other.site` starts like a screen of ours and ends on
 * another site. So the address is folded first, by the same rules, and only the folded one is
 * judged and handed on.
 */
function returnUrl(raw: unknown): URL | undefined {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return undefined;
  if (raw.length > LONGEST_ADDRESS || /[\\\s]/.test(raw)) return undefined;
  const url = new URL(raw, OWN_SITE);
  if (url.origin !== OWN_SITE || url.pathname.includes('//')) return undefined;
  if (NEVER_IN_A_PATH.test(url.pathname) || !isBosPath(url.pathname)) return undefined;
  return url;
}

/**
 * The BOS screen an address from outside names, without its query, for an address this app writes
 * itself (`signInPath`): never another site or a public page. Anything else answers `/home`, also
 * what is no text: an address that names the screen twice gives a list.
 */
export function safeReturnPath(raw: unknown): string {
  return returnUrl(raw)?.pathname ?? '/home';
}

/**
 * Where a person is sent back to: `safeReturnPath()` with the screen's own query and fragment,
 * after signing in and after the company switch, so that a list comes back with its filters. The
 * query is read and written again as fields, so nothing else rides along.
 */
export function safeReturnAddress(raw: unknown): string {
  const url = returnUrl(raw);
  if (url === undefined) return '/home';
  const query = new URLSearchParams(url.search).toString();
  return `${url.pathname}${query === '' ? '' : `?${query}`}${url.hash}`;
}
