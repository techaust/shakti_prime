import { isDomainError, type Principal } from '@shakti/contracts';
import { apiFailure } from '../api-failure';
import { logger } from '../log';
import { bosIssuer } from '../realtime/token';
import { incomingRequestId } from '../request-id';
import { withCaller, type MobileRouteDeps } from './mobile-routes';

/**
 * The front of an `/api/v1` route the field app and the BOS's own screens both call
 * (docs/06-api.md §3.2 and §3.2a, docs/03-roadmap-appendix/phase4.md §8.5): a call carrying an
 * `Authorization` header is the field app's, and passes F1's bearer front as every mobile route
 * does (the version gate, the token, the phone still signed in, the caps, the person resolved
 * from their grants); any other is the web's, and needs the BOS's own `Origin` and a signed-in
 * person, a session cookie being the credential. Either way the caller is a person acting in at
 * least one company.
 */

export interface BearerOrSessionDeps {
  /** F1's bearer front; without it, a call with a bearer is refused. */
  mobile?: MobileRouteDeps;
  /** The signed-in person of the web session; undefined without one. May throw `unauthorized`. */
  session: () => Promise<Principal | undefined>;
  env?: NodeJS.ProcessEnv;
}

export async function withBearerOrSession(
  request: Request,
  deps: BearerOrSessionDeps,
  event: string,
  run: (principal: Principal, requestId: string) => Promise<Response>,
): Promise<Response> {
  if (request.headers.has('authorization')) {
    if (deps.mobile === undefined) {
      return apiFailure('unauthorized', incomingRequestId(request.headers));
    }
    return withCaller(request, deps.mobile, event, ({ principal }, requestId) =>
      run(principal, requestId),
    );
  }
  const requestId = incomingRequestId(request.headers);
  const issuer = bosIssuer(deps.env ?? process.env);
  if (issuer === undefined || request.headers.get('origin') !== issuer) {
    return apiFailure('forbidden', requestId);
  }
  let principal: Principal | undefined;
  try {
    principal = await deps.session();
  } catch (error) {
    if (isDomainError(error) && error.code === 'unauthorized') {
      const reason = error.details?.reason;
      return apiFailure(
        'unauthorized',
        requestId,
        typeof reason === 'string' ? { reason } : undefined,
      );
    }
    logger.log('error', event, { requestId, error });
    return apiFailure('internal', requestId);
  }
  if (principal === undefined) return apiFailure('unauthorized', requestId);
  if (principal.kind !== 'user' || principal.entityIds.length === 0) {
    return apiFailure('forbidden', requestId);
  }
  try {
    return await run(principal, requestId);
  } catch (error) {
    logger.log('error', event, { requestId, error });
    return apiFailure('internal', requestId);
  }
}
