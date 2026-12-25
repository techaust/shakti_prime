/**
 * Where a failed answer sends the person, if anywhere: an ended sign-in (`unauthorized`) goes to
 * sign-in, which brings them back to this screen afterwards (WEB-7, WEB-V1). Any other failure
 * stays on the screen. As `signInPath()` writes it, without the list of our screens, which would
 * weigh on every page with a button: the path is the open page's own, and the sign-in screen and
 * its action judge what they are given again (`safeReturnAddress()`).
 */
export function signInAfter(error: string, pathname: string): string | undefined {
  if (error !== 'unauthorized') return undefined;
  const query = new URLSearchParams({ reason: 'session_ended' });
  if (pathname !== '/home') query.set('returnTo', pathname);
  return `/sign-in?${query.toString()}`;
}

/** Leaves for sign-in when the answer says the person's sign-in has ended. */
export function leaveIfSignedOut(error: string): void {
  const to = signInAfter(error, window.location.pathname);
  if (to !== undefined) window.location.assign(to);
}
