import { signInPath } from '../../session-gate';

/**
 * Where a failed answer sends the person, if anywhere: an ended sign-in (`unauthorized`) goes to
 * sign-in, which brings them back to this screen afterwards (WEB-7, WEB-V1). Any other failure
 * stays on the screen.
 */
export function signInAfter(error: string, pathname: string): string | undefined {
  return error === 'unauthorized' ? signInPath(pathname, 'session_ended') : undefined;
}
