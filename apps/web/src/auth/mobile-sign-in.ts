import type { MobileTokenRequest } from '@shakti/contracts';
import { authDb, authSchema } from '@shakti/db/auth';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { normaliseBackupCode } from './backup-codes';
import {
  codeAgainFromFieldApp,
  openFieldAppSecondFactor,
  signInFromFieldApp,
  type Auth,
} from './create-auth';

/**
 * Checks the field app's email, password and second factor through the app's one Better Auth
 * instance (docs/03-roadmap-appendix/phase4.md §6.4): the same password check, sign-in lock,
 * per-address cap, authenticator check, one-use codes and audit rows as the website's sign-in. Only
 * the bot check is left out (`signInFromFieldApp`). Better Auth makes a website session on the way;
 * it is deleted at once, since the phone holds its own tokens and no cookie ever reaches it.
 */

/** Why the credentials were refused, as `MOBILE_AUTH_REASONS` names it. */
export type CredentialRefusal =
  | { reason: 'invalid_credentials' | 'totp_required' | 'totp_invalid' }
  | { reason: 'account_locked'; retryAfter: string | undefined };

/** `secondFactor`: whether a code or a backup code was verified on the way (SR1-M1). */
export type CredentialOutcome =
  { kind: 'ok'; userId: string; secondFactor: boolean } | ({ kind: 'refused' } & CredentialRefusal);

/** The code given at a sign-in or again: one of the two, as the contracts take them. */
interface SecondFactorCode {
  totpCode?: string | undefined;
  backupCode?: string | undefined;
}

/** Better Auth's codes for a wrong second factor, and for one locked after five wrong codes. */
const WRONG_CODE = new Set(['INVALID_CODE', 'INVALID_BACKUP_CODE', 'INVALID_TWO_FACTOR_COOKIE']);
const LOCKED = new Set([
  'ACCOUNT_LOCKED',
  'ACCOUNT_TEMPORARILY_LOCKED',
  'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE',
]);

function refusalOf(error: unknown, stage: 'password' | 'code'): CredentialOutcome {
  if (!(error instanceof APIError)) throw error;
  const code = typeof error.body?.code === 'string' ? error.body.code : '';
  if (LOCKED.has(code) || error.statusCode === 429) {
    const retryAfter = new Headers(error.headers).get('retry-after') ?? undefined;
    return { kind: 'refused', reason: 'account_locked', retryAfter };
  }
  if (stage === 'code' && (WRONG_CODE.has(code) || error.statusCode === 401)) {
    return { kind: 'refused', reason: 'totp_invalid' };
  }
  if (error.statusCode === 401 || error.statusCode === 400 || error.statusCode === 403) {
    return { kind: 'refused', reason: 'invalid_credentials' };
  }
  throw error;
}

/** `set-cookie` values of a response → a `cookie` request header. */
function cookieHeader(headers: Headers): string {
  return headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .filter((c) => c !== '')
    .join('; ');
}

/**
 * The headers Better Auth is handed: the caller's address, app and request id, for the lock, the
 * caps and the audit rows; never a cookie or the bearer, so no website session is read.
 */
export function authHeadersFrom(incoming: Headers): Headers {
  const out = new Headers();
  for (const name of ['x-forwarded-for', 'user-agent', 'x-amz-cf-id', 'x-request-id']) {
    const value = incoming.get(name);
    if (value !== null) out.set(name, value);
  }
  return out;
}

async function dropSession(token: unknown): Promise<void> {
  if (typeof token !== 'string' || token === '') return;
  const s = authSchema.sessions;
  await authDb().delete(s).where(eq(s.token, token));
}

/** Checks the credentials of a field app sign-in; answers the person or why they were refused. */
export async function verifyMobileCredentials(
  auth: Auth,
  request: Pick<MobileTokenRequest, 'email' | 'password' | 'totpCode' | 'backupCode'>,
  incoming: Headers,
): Promise<CredentialOutcome> {
  const headers = authHeadersFrom(incoming);
  return signInFromFieldApp(async () => {
    let first: { headers: Headers; response: unknown };
    try {
      const result = await auth.api.signInEmail({
        body: { email: request.email, password: request.password },
        headers,
        returnHeaders: true,
      });
      first = { headers: result.headers, response: result.response };
    } catch (error) {
      return refusalOf(error, 'password');
    }
    const answer = first.response as {
      twoFactorRedirect?: unknown;
      token?: unknown;
      user?: { id?: unknown };
    };
    if (answer.twoFactorRedirect !== true) {
      await dropSession(answer.token);
      const userId = answer.user?.id;
      if (typeof userId !== 'string') throw new Error('the sign-in named no person');
      return { kind: 'ok', userId, secondFactor: false };
    }
    if (request.totpCode === undefined && request.backupCode === undefined) {
      return { kind: 'refused', reason: 'totp_required' };
    }
    return checkCode(auth, headers, first.headers, request);
  });
}

/**
 * The code (or backup code) against a pending second factor whose cookie `opened` set, through
 * the two-factor plugin: its lock after five wrong codes, the module's one-use rule and the audit
 * row `auth.two_factor.verify`. The website session the plugin makes is deleted at once.
 */
async function checkCode(
  auth: Auth,
  headers: Headers,
  opened: Headers,
  code: SecondFactorCode,
): Promise<CredentialOutcome> {
  const pending = new Headers(headers);
  pending.set('cookie', cookieHeader(opened));
  let second: { token?: unknown; user?: { id?: unknown } };
  try {
    second =
      code.totpCode !== undefined
        ? await auth.api.verifyTOTP({ body: { code: code.totpCode }, headers: pending })
        : await auth.api.verifyBackupCode({
            body: { code: normaliseBackupCode(code.backupCode ?? '') },
            headers: pending,
          });
  } catch (error) {
    return refusalOf(error, 'code');
  }
  await dropSession(second.token);
  const userId = second.user?.id;
  if (typeof userId !== 'string') throw new Error('the second factor named no person');
  return { kind: 'ok', userId, secondFactor: true };
}

/**
 * SR1-M1: the authenticator code given again on a phone whose person has an app, every 12 hours.
 * The pending second factor is opened for the person as a right password opens it at a sign-in
 * (`openFieldAppSecondFactor`), and the code is checked as at a sign-in (`checkCode`), so the
 * phone keeps the website's lock, one-use codes, backup codes that verify once and audit rows.
 * The caller has already found the presented refresh token to be the phone's own live one.
 */
export async function verifyMobileSecondFactor(
  auth: Auth,
  userId: string,
  code: SecondFactorCode,
  incoming: Headers,
): Promise<CredentialOutcome | { kind: 'noApp' }> {
  const headers = authHeadersFrom(incoming);
  return codeAgainFromFieldApp(userId, async () => {
    let opened: Headers;
    try {
      opened = await openFieldAppSecondFactor(auth, headers);
    } catch (error) {
      // A person with no authenticator app has no code to give: the phone is never asked for one.
      if (error instanceof APIError && error.body?.code === 'TOTP_NOT_ENABLED') {
        return { kind: 'noApp' };
      }
      throw error;
    }
    const checked = await checkCode(auth, headers, opened, code);
    if (checked.kind === 'ok' && checked.userId !== userId) {
      throw new Error('the second factor named another person');
    }
    if (checked.kind === 'refused' && checked.reason === 'account_locked') {
      return { ...checked, retryAfter: checked.retryAfter ?? (await codeLockLeft(userId)) };
    }
    return checked;
  });
}

/**
 * Seconds left of the lock Better Auth puts on a person's second factor after five wrong codes,
 * which its refusal does not say, so the phone can say when to try again.
 */
async function codeLockLeft(userId: string): Promise<string | undefined> {
  const t = authSchema.user_two_factor;
  const [row] = await authDb()
    .select({ lockedUntil: t.lockedUntil })
    .from(t)
    .where(eq(t.userId, userId))
    .limit(1);
  if (!row?.lockedUntil) return undefined;
  // Better Auth sets and checks the lock on the real clock, so this reads it the same way.
  const left = Math.ceil((row.lockedUntil.getTime() - Date.now()) / 1000);
  return left > 0 ? String(left) : undefined;
}
