import {
  MeResponse,
  type FeatureFlagKey,
  MobileCheckRequest,
  MobileCheckResponse,
  MobileRefreshRequest,
  MobileRevokeRequest,
  MobileRevokeResponse,
  MobileSecondFactorRequest,
  MobileTokenRequest,
  MobileTokenResponse,
  type Principal,
  SECOND_FACTOR_AGAIN_SECONDS,
  type StaffRoleKey,
} from '@shakti/contracts';
import type { UserGrantRow } from '@shakti/db';
import { loadUserGrants } from '@shakti/db/grants';
import { executeQuery, fieldAppProfile, type KeyValue, type Logger } from '@shakti/domain';
import { apiFailure, apiJson } from '../api-failure';
import { logger as appLogger } from '../log';
import { tagSentryPrincipal } from '../observability/sentry-tag';
import type { Env } from '../realtime/keys';
import { declaredTooLarge, readTextWithin, refuseNonJson } from '../request-body';
import { incomingRequestId } from '../request-id';
import { recordAuthEvent } from './audit-events';
import { auth as appAuth } from './auth';
import { addressKey, type CapRule } from './request-cap';
import { clientAddress } from './client-address';
import type { Auth } from './create-auth';
import { defaultAuthDeps } from './deps';
import {
  capped,
  mobileCaller,
  refuse,
  resolveMobilePrincipal,
  signingSetup,
  type MobileCaller,
  type Refusal,
} from './mobile-bearer';
import { authDeviceStore, type DeviceStore } from './mobile-devices';
import type { MobileKeys } from './mobile-keys';
import { verifyMobileCredentials, verifyMobileSecondFactor } from './mobile-sign-in';
import {
  MOBILE_REFRESH_SECONDS,
  newRefreshToken,
  nextRefreshToken,
  refreshTokenHash,
  refreshTokenLedTo,
  signMobileAccessToken,
} from './mobile-tokens';
import { appVersionAccepted, fieldAppVersions } from './mobile-version';

/**
 * The field app's routes (docs/06-api.md §3.1, docs/03-roadmap-appendix/phase4.md §6.4):
 * `POST /auth/mobile/token`, `/refresh`, `/second-factor`, `/revoke` and `/check`, and `GET /me`.
 * Each but `/check` refuses an app below the minimum version first, then caps the caller, then
 * reads anything. No token, password, code or hash is ever logged: failures log the route's event and the error's own
 * redacted fields only.
 */

/** The sign-in body: the device's push token may be 4 KiB, the rest is small. */
const TOKEN_BODY_MAX_BYTES = 8 * 1024;
const REFRESH_BODY_MAX_BYTES = 1024;
/** The refresh's body with a code or a backup code beside it. */
const SECOND_FACTOR_BODY_MAX_BYTES = 1024;
const EMPTY_BODY_MAX_BYTES = 64;

/**
 * Sign-ins one address may try in 15 minutes, and one account from anywhere: a hub's phones share
 * an address, and the account's own lock (five wrong passwords) still applies within them.
 * Refreshes: an app refreshes once per 15-minute token, so ten per phone leave room for retries.
 * A code given again (SR1-M1) takes the refresh's numbers; Better Auth's lock after five wrong
 * codes still applies within them. A sign-out by the refresh token takes them too.
 * The phone's question (fu-phone-empty): every five minutes while nobody is signed in or the app
 * is locked, every 30 seconds without a signal, and at each start; it opens nothing, and a hub's
 * phones share an address.
 */
export const MOBILE_AUTH_CAPS = {
  tokenPerAddress: { window: 15 * 60, max: 30 },
  tokenPerAccount: { window: 15 * 60, max: 10 },
  refreshPerAddress: { window: 15 * 60, max: 120 },
  refreshPerDevice: { window: 15 * 60, max: 10 },
  secondFactorPerAddress: { window: 15 * 60, max: 120 },
  secondFactorPerDevice: { window: 15 * 60, max: 10 },
  revokePerAddress: { window: 15 * 60, max: 120 },
  revokePerDevice: { window: 15 * 60, max: 10 },
  checkPerAddress: { window: 15 * 60, max: 600 },
  checkPerDevice: { window: 15 * 60, max: 30 },
} as const satisfies Record<string, CapRule>;

/**
 * How far a sign-out follows a refresh token that was replaced: as many rotations as the refresh's
 * cap per phone lets one phone make in the 30 days a refresh token lives, about a tenth of a second
 * of work at the most.
 */
export const SIGN_OUT_ROTATIONS =
  (MOBILE_REFRESH_SECONDS / MOBILE_AUTH_CAPS.refreshPerDevice.window) *
  MOBILE_AUTH_CAPS.refreshPerDevice.max;

/** How a cap names one phone: by its id, however the caller spelled it. */
const phoneKey = (deviceId: string): string => deviceId.toLowerCase();

export interface MobileRouteDeps {
  auth: Auth;
  keyValue: KeyValue;
  devices: DeviceStore;
  grants: (userId: string) => Promise<UserGrantRow[]>;
  /** The company codes and feature flags for `/me`, read under the caller's own policies. */
  profile: (principal: Principal) => Promise<{
    entityCodes: ReadonlyMap<number, string>;
    featureFlags: Record<FeatureFlagKey, boolean>;
  }>;
  logger: Logger;
  env?: Env;
  now?: () => Date;
}

export function defaultMobileDeps(): MobileRouteDeps {
  const deps = defaultAuthDeps();
  return {
    auth: appAuth,
    keyValue: deps.keyValue,
    devices: authDeviceStore,
    grants: loadUserGrants,
    profile: (principal) =>
      executeQuery(principal, { entityIds: principal.entityIds }, fieldAppProfile, {
        name: 'fieldAppProfile',
      }),
    logger: appLogger,
    now: deps.now,
  };
}

const NO_STORE = { 'cache-control': 'no-store' };

function answer(body: unknown, requestId: string): Response {
  return apiJson(body, { headers: { ...NO_STORE, 'x-request-id': requestId } });
}

function refused(r: Refusal, requestId: string): Response {
  return apiFailure(
    r.code,
    requestId,
    r.reason === undefined ? undefined : { reason: r.reason },
    r.headers,
  );
}

const updateRequired = (requestId: string) =>
  apiFailure('forbidden', requestId, { reason: 'app_update_required' });

/** The body as JSON within its cap, or undefined when it is too large or not JSON. */
export async function jsonWithin(request: Request, maxBytes: number): Promise<unknown> {
  if (declaredTooLarge(request.headers, maxBytes)) return undefined;
  const text = await readTextWithin(request, maxBytes);
  if (text === undefined) return undefined;
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * A new token pair for a phone whose person may act; the refresh hash is stored by `store`, and
 * there is no pair when it answers that it kept none.
 */
async function issuePair(
  grant: { userId: string; deviceId: string; principal: Principal },
  setup: { keys: MobileKeys; issuer: string },
  now: Date,
  store: (refreshHash: string, expiresAt: Date) => Promise<boolean>,
): Promise<MobileTokenResponse | undefined> {
  const refreshToken = newRefreshToken();
  const refreshExpiresAt = new Date(now.getTime() + MOBILE_REFRESH_SECONDS * 1000);
  if (!(await store(refreshTokenHash(refreshToken), refreshExpiresAt))) return undefined;
  const access = await signMobileAccessToken(
    {
      userId: grant.userId,
      deviceId: grant.deviceId,
      // resolveMobilePrincipal answers staff roles only.
      roleKey: grant.principal.roleKey as StaffRoleKey,
      entityIds: grant.principal.entityIds,
    },
    setup.keys,
    { issuer: setup.issuer, now },
  );
  return MobileTokenResponse.parse({
    tokenType: 'Bearer',
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken,
    refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    userId: grant.userId,
  });
}

/** Logs an unexpected failure of a route by its event, and answers `internal`. */
function failed(deps: MobileRouteDeps, event: string, requestId: string, error: unknown): Response {
  deps.logger.log('error', event, { requestId, error });
  return apiFailure('internal', requestId);
}

/** `POST /api/v1/auth/mobile/token`: email, password and the second factor → a token pair. */
export async function mobileTokenRoute(request: Request, deps: MobileRouteDeps): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const env = deps.env ?? process.env;
  const versions = fieldAppVersions(env);
  if (!appVersionAccepted(request.headers, versions.minimum)) return updateRequired(requestId);
  try {
    const address = addressKey(clientAddress(request.headers));
    const byAddress = await capped(
      deps.keyValue,
      `mobile-token:address:${address}`,
      MOBILE_AUTH_CAPS.tokenPerAddress,
    );
    if (byAddress !== undefined) return refused(byAddress, requestId);

    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobileTokenRequest.safeParse(await jsonWithin(request, TOKEN_BODY_MAX_BYTES));
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    const body = parsed.data;
    if (!appVersionAccepted(request.headers, versions.minimum, body.device.appVersion)) {
      return updateRequired(requestId);
    }
    // fu-phone-empty: a phone the office has asked to empty itself signs nobody in. Refused before
    // the account's tries are counted and the password or a code is read, so none is spent: the
    // app empties itself and sends the same sign-in again under a new installation id.
    const toEmpty = refuse('unauthorized', 'phone_to_empty');
    const asked = (deps.now ?? (() => new Date()))();
    if (await deps.devices.toEmpty(body.device.deviceId, asked)) return refused(toEmpty, requestId);

    const byAccount = await capped(
      deps.keyValue,
      `mobile-token:account:${body.email}`,
      MOBILE_AUTH_CAPS.tokenPerAccount,
    );
    if (byAccount !== undefined) return refused(byAccount, requestId);

    const setup = await signingSetup(env);
    if ('kind' in setup) return refused(setup, requestId);

    const checked = await verifyMobileCredentials(deps.auth, body, request.headers);
    if (checked.kind === 'refused') {
      const retry =
        checked.reason === 'account_locked' && checked.retryAfter !== undefined
          ? { 'retry-after': checked.retryAfter }
          : undefined;
      return refused(refuse('unauthorized', checked.reason, retry), requestId);
    }
    const resolved = await resolveMobilePrincipal(checked.userId, body.device.deviceId, deps);
    if ('kind' in resolved) return refused(resolved, requestId);

    const now = (deps.now ?? (() => new Date()))();
    const pair = await issuePair(
      { userId: checked.userId, deviceId: body.device.deviceId, principal: resolved.principal },
      setup,
      now,
      async (refreshHash, expiresAt) => {
        const signedIn = await deps.devices.signIn({
          userId: checked.userId,
          device: body.device,
          refreshHash,
          expiresAt,
          now,
          secondFactorAt: checked.secondFactor ? now : null,
        });
        return signedIn.kind === 'signedIn';
      },
    );
    // The office asked while the password was being checked.
    if (pair === undefined) return refused(toEmpty, requestId);
    await recordAuthEvent(
      {
        event: 'auth.mobile.sign_in',
        outcome: 'ok',
        actorId: checked.userId,
        fields: { appVersion: body.device.appVersion },
        headers: request.headers,
      },
      deps.logger,
    );
    return answer(pair, requestId);
  } catch (error) {
    return failed(deps, 'mobile.token_failed', requestId, error);
  }
}

/** `POST /api/v1/auth/mobile/refresh`: the phone's refresh token → a new pair, both tokens new. */
export async function mobileRefreshRoute(
  request: Request,
  deps: MobileRouteDeps,
): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const env = deps.env ?? process.env;
  const versions = fieldAppVersions(env);
  if (!appVersionAccepted(request.headers, versions.minimum)) return updateRequired(requestId);
  try {
    const address = addressKey(clientAddress(request.headers));
    const byAddress = await capped(
      deps.keyValue,
      `mobile-refresh:address:${address}`,
      MOBILE_AUTH_CAPS.refreshPerAddress,
    );
    if (byAddress !== undefined) return refused(byAddress, requestId);

    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobileRefreshRequest.safeParse(
      await jsonWithin(request, REFRESH_BODY_MAX_BYTES),
    );
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    const body = parsed.data;
    if (!appVersionAccepted(request.headers, versions.minimum, body.appVersion)) {
      return updateRequired(requestId);
    }
    const byDevice = await capped(
      deps.keyValue,
      `mobile-refresh:device:${phoneKey(body.deviceId)}`,
      MOBILE_AUTH_CAPS.refreshPerDevice,
    );
    if (byDevice !== undefined) return refused(byDevice, requestId);

    const setup = await signingSetup(env);
    if ('kind' in setup) return refused(setup, requestId);

    const now = (deps.now ?? (() => new Date()))();
    // Derived from the presented token, so a retry of a lost answer gets the same one again.
    const refreshToken = nextRefreshToken(body.refreshToken, setup.keys);
    let refreshExpiresAt = new Date(now.getTime() + MOBILE_REFRESH_SECONDS * 1000);
    const outcome = await deps.devices.rotate({
      deviceId: body.deviceId,
      presentedHash: refreshTokenHash(body.refreshToken),
      newHash: refreshTokenHash(refreshToken),
      expiresAt: refreshExpiresAt,
      appVersion: body.appVersion,
      now,
      // SR1-M1: a person with an authenticator app gives a code again every 12 hours. Only the
      // phone's own live token can get this answer, and it rotates nothing.
      secondFactorDueBefore: new Date(now.getTime() - SECOND_FACTOR_AGAIN_SECONDS * 1000),
    });
    if (outcome.kind === 'codeDue') {
      return refused(refuse('unauthorized', 'second_factor_due'), requestId);
    }
    const notOwn = await tokenNotOwn(outcome, request, deps);
    if (notOwn !== undefined) return refused(notOwn, requestId);
    if (outcome.kind === 'retried') refreshExpiresAt = outcome.expiresAt;
    else if (outcome.kind !== 'rotated') {
      return refused(refuse('unauthorized', 'refresh_expired'), requestId);
    }

    const resolved = await resolveMobilePrincipal(outcome.userId, outcome.deviceId, deps);
    if ('kind' in resolved) {
      // A person who may no longer act keeps no phone signed in; they sign in again once they may.
      await deps.devices.signOut(outcome.userId, outcome.deviceId, 'signed_out', now);
      return refused(resolved, requestId);
    }
    const access = await signMobileAccessToken(
      {
        userId: outcome.userId,
        deviceId: outcome.deviceId,
        roleKey: resolved.principal.roleKey as StaffRoleKey,
        entityIds: resolved.principal.entityIds,
      },
      setup.keys,
      { issuer: setup.issuer, now },
    );
    return answer(
      MobileTokenResponse.parse({
        tokenType: 'Bearer',
        accessToken: access.token,
        accessTokenExpiresAt: access.expiresAt.toISOString(),
        refreshToken,
        refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
        userId: outcome.userId,
      }),
      requestId,
    );
  } catch (error) {
    return failed(deps, 'mobile.refresh_failed', requestId, error);
  }
}

/**
 * The refusal for a presented refresh token that is not the phone's own live one, as the refresh
 * answers it (a token presented a second time is audited), or undefined for the phone's own.
 */
async function tokenNotOwn(
  outcome: { kind: string; userId?: string },
  request: Request,
  deps: MobileRouteDeps,
): Promise<Refusal | undefined> {
  switch (outcome.kind) {
    case 'reused':
      await recordAuthEvent(
        {
          event: 'auth.mobile.refresh_reused',
          outcome: 'denied',
          actorId: outcome.userId,
          headers: request.headers,
        },
        deps.logger,
      );
      return refuse('unauthorized', 'refresh_reused');
    case 'revoked':
      return refuse('unauthorized', 'device_revoked');
    case 'expired':
    case 'unknown':
      return refuse('unauthorized', 'refresh_expired');
    default:
      return undefined;
  }
}

/**
 * `POST /api/v1/auth/mobile/second-factor` (SR1-M1): the authenticator code (or a backup code)
 * given again, with the phone's live refresh token, after a refresh answered `second_factor_due`.
 * In order: the version gate, a JSON body, the caps per address and per phone, then the token,
 * which must be the phone's own live one (anything else gets the refresh's answer and no code is
 * checked), then the person, then the code through Better Auth's two-factor plugin. A right code
 * is recorded on the phone and one rotation hands out a new pair. The same call again within the
 * refresh's 120 seconds, its answer lost, gets that rotation's pair and no code is checked: the
 * code is spent, and the refresh gives this token the same pair without one.
 */
export async function mobileSecondFactorRoute(
  request: Request,
  deps: MobileRouteDeps,
): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const env = deps.env ?? process.env;
  const versions = fieldAppVersions(env);
  if (!appVersionAccepted(request.headers, versions.minimum)) return updateRequired(requestId);
  try {
    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const address = addressKey(clientAddress(request.headers));
    const byAddress = await capped(
      deps.keyValue,
      `mobile-second-factor:address:${address}`,
      MOBILE_AUTH_CAPS.secondFactorPerAddress,
    );
    if (byAddress !== undefined) return refused(byAddress, requestId);

    const parsed = MobileSecondFactorRequest.safeParse(
      await jsonWithin(request, SECOND_FACTOR_BODY_MAX_BYTES),
    );
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    const body = parsed.data;
    if (!appVersionAccepted(request.headers, versions.minimum, body.appVersion)) {
      return updateRequired(requestId);
    }
    const byDevice = await capped(
      deps.keyValue,
      `mobile-second-factor:device:${phoneKey(body.deviceId)}`,
      MOBILE_AUTH_CAPS.secondFactorPerDevice,
    );
    if (byDevice !== undefined) return refused(byDevice, requestId);

    const setup = await signingSetup(env);
    if ('kind' in setup) return refused(setup, requestId);

    const now = (deps.now ?? (() => new Date()))();
    const refreshToken = nextRefreshToken(body.refreshToken, setup.keys);
    const presentedHash = refreshTokenHash(body.refreshToken);
    const newHash = refreshTokenHash(refreshToken);
    const presented = await deps.devices.presented({
      deviceId: body.deviceId,
      presentedHash,
      newHash,
      now,
    });
    const notOwn = await tokenNotOwn(presented, request, deps);
    if (notOwn !== undefined) return refused(notOwn, requestId);
    if (presented.kind !== 'live' && presented.kind !== 'retried') {
      return refused(refuse('unauthorized', 'refresh_expired'), requestId);
    }
    const resolved = await resolveMobilePrincipal(presented.userId, presented.deviceId, deps);
    if ('kind' in resolved) {
      await deps.devices.signOut(presented.userId, presented.deviceId, 'signed_out', now);
      return refused(resolved, requestId);
    }
    /** The pair this token's rotation hands out, whichever call made it. */
    const answerPair = async (refreshExpiresAt: Date): Promise<Response> => {
      const access = await signMobileAccessToken(
        {
          userId: presented.userId,
          deviceId: presented.deviceId,
          roleKey: resolved.principal.roleKey as StaffRoleKey,
          entityIds: resolved.principal.entityIds,
        },
        setup.keys,
        { issuer: setup.issuer, now },
      );
      return answer(
        MobileTokenResponse.parse({
          tokenType: 'Bearer',
          accessToken: access.token,
          accessTokenExpiresAt: access.expiresAt.toISOString(),
          refreshToken,
          refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
          userId: presented.userId,
        }),
        requestId,
      );
    };
    if (presented.kind === 'retried') return await answerPair(presented.expiresAt);

    const method = body.totpCode === undefined ? 'backup_code' : 'totp';
    // A person with no authenticator app has no code to give, and no code is checked for them.
    const checked: Awaited<ReturnType<typeof verifyMobileSecondFactor>> =
      !presented.twoFactorEnabled
        ? { kind: 'noApp' }
        : await verifyMobileSecondFactor(
            deps.auth,
            presented.userId,
            { totpCode: body.totpCode, backupCode: body.backupCode },
            request.headers,
          );
    if (checked.kind !== 'ok') {
      const reason = checked.kind === 'noApp' ? 'validation_failed' : checked.reason;
      await recordAuthEvent(
        {
          event: 'auth.mobile.second_factor',
          outcome: 'failed',
          actorId: presented.userId,
          errorCode: reason,
          fields: { method },
          headers: request.headers,
        },
        deps.logger,
      );
      if (checked.kind === 'noApp') return apiFailure('validation_failed', requestId);
      const retry =
        checked.reason === 'account_locked' && checked.retryAfter !== undefined
          ? { 'retry-after': checked.retryAfter }
          : undefined;
      return refused(refuse('unauthorized', checked.reason, retry), requestId);
    }

    let refreshExpiresAt = new Date(now.getTime() + MOBILE_REFRESH_SECONDS * 1000);
    const outcome = await deps.devices.rotate({
      deviceId: body.deviceId,
      presentedHash,
      newHash,
      expiresAt: refreshExpiresAt,
      appVersion: body.appVersion,
      now,
      secondFactorAt: now,
    });
    const lost = await tokenNotOwn(outcome, request, deps);
    if (lost !== undefined) return refused(lost, requestId);
    if (outcome.kind === 'retried') refreshExpiresAt = outcome.expiresAt;
    else if (outcome.kind !== 'rotated') {
      return refused(refuse('unauthorized', 'refresh_expired'), requestId);
    }
    await recordAuthEvent(
      {
        event: 'auth.mobile.second_factor',
        outcome: 'ok',
        actorId: presented.userId,
        fields: { method },
        headers: request.headers,
      },
      deps.logger,
    );
    return await answerPair(refreshExpiresAt);
  } catch (error) {
    return failed(deps, 'mobile.second_factor_failed', requestId, error);
  }
}

/**
 * The bearer routes' shared front: the version gate, then the caller. `run` gets the caller and
 * answers the route's body; the person is tagged on this request's Sentry events by id only.
 */
export async function withCaller(
  request: Request,
  deps: MobileRouteDeps,
  event: string,
  run: (caller: MobileCaller, requestId: string) => Promise<Response>,
): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const env = deps.env ?? process.env;
  if (!appVersionAccepted(request.headers, fieldAppVersions(env).minimum)) {
    return updateRequired(requestId);
  }
  try {
    const found = await mobileCaller(request, {
      keyValue: deps.keyValue,
      devices: deps.devices,
      grants: deps.grants,
      env,
      ...(deps.now === undefined ? {} : { now: deps.now }),
    });
    if (found.kind === 'refused') return refused(found, requestId);
    await tagSentryPrincipal(found.caller.principal.id);
    return await run(found.caller, requestId);
  } catch (error) {
    return failed(deps, event, requestId, error);
  }
}

const signedOutAnswer = (deviceId: string, requestId: string) =>
  answer(MobileRevokeResponse.parse({ revoked: true, deviceId }), requestId);

/**
 * `POST /api/v1/auth/mobile/revoke`: signs this phone out, by its bearer or, when it has none to
 * send, by its own refresh token. A phone whose authenticator code is due holds no access token
 * and gets none before the code, so its Sign out could not reach the office with a bearer alone.
 */
export function mobileRevokeRoute(request: Request, deps: MobileRouteDeps): Promise<Response> {
  if (!request.headers.has('authorization')) return revokeByRefreshToken(request, deps);
  return withCaller(request, deps, 'mobile.revoke_failed', async (caller, requestId) => {
    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobileRevokeRequest.safeParse(await jsonWithin(request, EMPTY_BODY_MAX_BYTES));
    if (!parsed.success || 'refreshToken' in parsed.data) {
      return apiFailure('validation_failed', requestId);
    }
    const now = (deps.now ?? (() => new Date()))();
    await deps.devices.signOut(caller.claims.sub, caller.claims.sid, 'signed_out', now);
    await recordAuthEvent(
      {
        event: 'auth.mobile.sign_out',
        outcome: 'ok',
        actorId: caller.claims.sub,
        headers: request.headers,
      },
      deps.logger,
    );
    return signedOutAnswer(caller.claims.sid, requestId);
  });
}

/**
 * The sign-out by the phone's own refresh token, in the refresh's order: the version gate, the
 * caps, then the token. No code is asked, and a person who may no longer act may still sign out. A
 * token of the phone's own that was replaced longer ago than the refresh's retry allows gets the
 * refresh's answer and signs the phone out as a refresh with it does, since someone else may hold
 * the live one. Any other token gets the refresh's answer too and ends nothing, neither its own
 * phone nor the one it names; the try is audited against the person whose live token it is or,
 * when it is nobody's, against the person signed in on the phone it names.
 */
async function revokeByRefreshToken(request: Request, deps: MobileRouteDeps): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const env = deps.env ?? process.env;
  const versions = fieldAppVersions(env);
  if (!appVersionAccepted(request.headers, versions.minimum)) return updateRequired(requestId);
  try {
    const address = addressKey(clientAddress(request.headers));
    const byAddress = await capped(
      deps.keyValue,
      `mobile-revoke:address:${address}`,
      MOBILE_AUTH_CAPS.revokePerAddress,
    );
    if (byAddress !== undefined) return refused(byAddress, requestId);

    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobileRevokeRequest.safeParse(await jsonWithin(request, REFRESH_BODY_MAX_BYTES));
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    // Neither a bearer nor a refresh token: nobody is named.
    if (!('refreshToken' in parsed.data)) return refused(refuse('unauthorized'), requestId);
    const body = parsed.data;
    if (!appVersionAccepted(request.headers, versions.minimum, body.appVersion)) {
      return updateRequired(requestId);
    }
    const byDevice = await capped(
      deps.keyValue,
      `mobile-revoke:device:${phoneKey(body.deviceId)}`,
      MOBILE_AUTH_CAPS.revokePerDevice,
    );
    if (byDevice !== undefined) return refused(byDevice, requestId);

    const setup = await signingSetup(env);
    if ('kind' in setup) return refused(setup, requestId);

    const outcome = await deps.devices.signOutByToken({
      deviceId: body.deviceId,
      presentedHash: refreshTokenHash(body.refreshToken),
      newHash: refreshTokenHash(nextRefreshToken(body.refreshToken, setup.keys)),
      now: (deps.now ?? (() => new Date()))(),
      ledTo: (liveHash) =>
        refreshTokenLedTo(body.refreshToken, liveHash, setup.keys, SIGN_OUT_ROTATIONS),
    });
    if (outcome.kind === 'signedOut') {
      await recordAuthEvent(
        {
          event: 'auth.mobile.sign_out',
          outcome: 'ok',
          actorId: outcome.userId,
          headers: request.headers,
        },
        deps.logger,
      );
      return signedOutAnswer(outcome.deviceId, requestId);
    }
    if (outcome.kind === 'reused' && !outcome.ended) {
      await recordAuthEvent(
        {
          event: 'auth.mobile.sign_out',
          outcome: 'denied',
          actorId: outcome.userId,
          errorCode: 'refresh_reused',
          headers: request.headers,
        },
        deps.logger,
      );
      return refused(refuse('unauthorized', 'refresh_reused'), requestId);
    }
    // The phone ended for safety is audited as such, as a refresh that ends one is.
    const notOwn = await tokenNotOwn(outcome, request, deps);
    return refused(notOwn ?? refuse('unauthorized', 'refresh_expired'), requestId);
  } catch (error) {
    return failed(deps, 'mobile.revoke_failed', requestId, error);
  }
}

/**
 * `POST /api/v1/auth/mobile/check` (fu-phone-empty): a phone with nobody signed in, or locked, asks
 * whether the office has ended its sign-in and whether it is to empty itself, and says when it has.
 * It changes no sign-in, asks no code and names nobody. An app below the oldest version is
 * answered too, the one mobile route that does, or an old app on a lost phone would never hear; and
 * it signs nothing, so it needs no key pair. In order: the caps, a JSON body, then the look-up.
 */
export async function mobileCheckRoute(request: Request, deps: MobileRouteDeps): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  try {
    const address = addressKey(clientAddress(request.headers));
    const byAddress = await capped(
      deps.keyValue,
      `mobile-check:address:${address}`,
      MOBILE_AUTH_CAPS.checkPerAddress,
    );
    if (byAddress !== undefined) return refused(byAddress, requestId);

    const notJson = refuseNonJson(request, requestId);
    if (notJson !== undefined) return notJson;
    const parsed = MobileCheckRequest.safeParse(await jsonWithin(request, REFRESH_BODY_MAX_BYTES));
    if (!parsed.success) return apiFailure('validation_failed', requestId);
    const body = parsed.data;
    const byDevice = await capped(
      deps.keyValue,
      `mobile-check:device:${phoneKey(body.deviceId)}`,
      MOBILE_AUTH_CAPS.checkPerDevice,
    );
    if (byDevice !== undefined) return refused(byDevice, requestId);

    const found = await deps.devices.check({
      deviceId: body.deviceId,
      presentedHash: refreshTokenHash(body.refreshToken),
      emptied: body.emptied,
      now: (deps.now ?? (() => new Date()))(),
    });
    if (found.emptiedFor !== undefined) {
      await recordAuthEvent(
        {
          event: 'auth.mobile.emptied',
          outcome: 'ok',
          actorId: found.emptiedFor,
          fields: { changesNotSent: body.emptied?.changes, photosNotSent: body.emptied?.photos },
          headers: request.headers,
        },
        deps.logger,
      );
    }
    return answer(MobileCheckResponse.parse({ ended: found.ended, empty: found.empty }), requestId);
  } catch (error) {
    return failed(deps, 'mobile.check_failed', requestId, error);
  }
}

/** `GET /api/v1/me`: the person, their roles and grants, the flags and the app's versions. */
export function meRoute(request: Request, deps: MobileRouteDeps): Promise<Response> {
  return withCaller(request, deps, 'mobile.me_failed', async ({ principal, access }, requestId) => {
    const env = deps.env ?? process.env;
    const versions = fieldAppVersions(env);
    const profile = await deps.profile(principal);
    const now = (deps.now ?? (() => new Date()))();
    const body = MeResponse.parse({
      principal: {
        id: principal.id,
        kind: principal.kind,
        name: access.name,
        email: access.email,
        theme: access.theme,
      },
      roles: access.entities
        .filter((e) => principal.entityIds.includes(e.entityId))
        .map((e) => ({
          entityId: e.entityId,
          entityCode: profile.entityCodes.get(e.entityId),
          roleKey: e.roleKey,
          teamId: e.teamId,
        })),
      permissions: principal.permissions,
      featureFlags: profile.featureFlags,
      minimumAppVersion: versions.minimum,
      latestAppVersion: versions.latest,
      serverTime: now.toISOString(),
    });
    return answer(body, requestId);
  });
}
