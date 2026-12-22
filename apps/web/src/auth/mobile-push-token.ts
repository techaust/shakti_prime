import { MobilePushTokenRequest, MobilePushTokenResponse } from '@shakti/contracts';
import { apiFailure, apiJson } from '../api-failure';
import { refuseNonJson } from '../request-body';
import { capped, type Refusal } from './mobile-bearer';
import { jsonWithin, withCaller, type MobileRouteDeps } from './mobile-routes';
import type { CapRule } from './request-cap';

/**
 * F5 `POST /api/v1/auth/mobile/push-token` (docs/06-api.md §3.1, docs/runs/phase4/
 * f5-uploads-push.md point 6): the field app's FCM token for this phone, replaced whenever
 * Firebase changes it, or cleared (`null`) when the phone has none. Like every mobile route it
 * refuses an old app first, then the bearer names the phone; only that phone's live row changes,
 * written by `auth_service` as F1's sign-in writes it. The token is never logged (the logger
 * scrubs `pushToken`, and this route logs nothing of the body) and never answered back.
 */

/** A token at most 4 KiB, in a small JSON body. */
const PUSH_TOKEN_BODY_MAX_BYTES = 8 * 1024;

/**
 * Calls one phone may make in 15 minutes: the app sends its token at each start when it changed
 * and when Firebase gives a new one, so a handful leaves room for retries.
 */
export const PUSH_TOKEN_CAP: CapRule = { window: 15 * 60, max: 10 };

function refused(r: Refusal, requestId: string): Response {
  return apiFailure(
    r.code,
    requestId,
    r.reason === undefined ? undefined : { reason: r.reason },
    r.headers,
  );
}

export function mobilePushTokenRoute(request: Request, deps: MobileRouteDeps): Promise<Response> {
  return withCaller(request, deps, 'mobile.push_token_failed', async (caller, requestId) => {
    const byDevice = await capped(
      deps.keyValue,
      `mobile-push-token:device:${caller.claims.sid}`,
      PUSH_TOKEN_CAP,
    );
    if (byDevice !== undefined) return refused(byDevice, requestId);
    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobilePushTokenRequest.safeParse(
      await jsonWithin(request, PUSH_TOKEN_BODY_MAX_BYTES),
    );
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    const now = (deps.now ?? (() => new Date()))();
    const kept = await deps.devices.setPushToken(
      caller.claims.sub,
      caller.claims.sid,
      parsed.data.pushToken,
      now,
    );
    // A phone signed out between the bearer's check and this write holds no token.
    if (!kept) return apiFailure('unauthorized', requestId, { reason: 'device_revoked' });
    return apiJson(MobilePushTokenResponse.parse({ registered: parsed.data.pushToken !== null }), {
      headers: { 'cache-control': 'no-store', 'x-request-id': requestId },
    });
  });
}
