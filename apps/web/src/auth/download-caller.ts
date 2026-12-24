import { DomainError, type Principal } from '@shakti/contracts';
import { redirect } from 'next/navigation';
import { signInPath } from '../session-gate';
import { currentPrincipal } from './current-principal';

/**
 * Who asks for a file by its address on the staff pages. The browser shows whatever the address
 * answers, so somebody whose sign-in ended is led to the sign-in page and back, as on every screen
 * (WEB-7), and never to an empty page; and somebody who still has to set up their authenticator app
 * to the page for it.
 */
export async function downloadCaller(request: Request): Promise<Principal> {
  let principal: Principal | undefined;
  try {
    principal = await currentPrincipal();
  } catch (e) {
    if (e instanceof DomainError && e.code === 'unauthorized') redirect('/two-factor');
    throw e;
  }
  if (principal === undefined) {
    redirect(signInPath(new URL(request.url).pathname, 'session_ended'));
  }
  return principal;
}
