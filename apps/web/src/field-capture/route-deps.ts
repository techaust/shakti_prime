import { commandOptions } from '../actions/support';
import { currentPrincipal } from '../auth/current-principal';
import { defaultMobileDeps } from '../auth/mobile-routes';
import type { CaptureRouteDeps } from './routes';

/** The capture routes' real dependencies: the mobile front, the session and the outbox nudge. */
export function captureRouteDeps(): CaptureRouteDeps {
  return {
    mobile: defaultMobileDeps(),
    session: currentPrincipal,
    options: commandOptions,
  };
}
