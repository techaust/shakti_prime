import { hash, verify } from '@node-rs/argon2';
import {
  newId,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SESSION_ABSOLUTE_SECONDS,
  SESSION_IDLE_SECONDS,
} from '@shakti/contracts';
import { authDb, authSchema } from '@shakti/db/auth';
import {
  createSignInGuard,
  type InvitationFacts,
  type Logger,
  type SignInPlace,
} from '@shakti/domain';
import { logger as appLogger } from '../log';
import { betterAuth, type BetterAuthPlugin } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api';
import { generateRandomString } from 'better-auth/crypto';
import { nextCookies } from 'better-auth/next-js';
import { haveIBeenPwned, twoFactor } from 'better-auth/plugins';
import { and, eq, inArray, isNull, like, ne } from 'drizzle-orm';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { recordAuthEvent, type AuthEvent } from './audit-events';
import { generateBackupCodes } from './backup-codes';
import { ADDRESS_OPTIONS, clientAddress } from './client-address';
import type { AuthDeps } from './deps';
import { withoutPersonFields } from './library-log';
import {
  accountChangeMail,
  passwordLinkMail,
  signInAttemptsMail,
  type AccountChange,
} from './mail-copy';
import { authDeviceStore } from './mobile-devices';
import { addressKey, countRequest, type CapRule } from './request-cap';
import {
  TURNSTILE_HEADER,
  TURNSTILE_RESET_ACTION,
  TURNSTILE_SIGN_IN_ACTION,
  verifyTurnstile,
} from './turnstile';
import { SECURE_SESSION_COOKIE } from '../session-gate';

/** Argon2id parameters from docs/07-security.md §2: m = 64 MiB, t = 3, p = 1. */
// algorithm 2 is Argon2id in @node-rs/argon2 (a const enum, not importable under verbatimModuleSyntax).
const ARGON2 = { memoryCost: 64 * 1024, timeCost: 3, parallelism: 1, algorithm: 2 as const };

/** A forgotten-password link lasts an hour; a first invitation a day (AUDIT M7). */
const RESET_LINK_SECONDS = 60 * 60;
const INVITE_LINK_SECONDS = 24 * 60 * 60;
const RESET_PREFIX = 'reset-password:';

/** Better Auth's code for a wrong password, or an email with no account. */
const WRONG_PASSWORD = 'INVALID_EMAIL_OR_PASSWORD';

/** Paths guarded by Turnstile and the lockout. */
const SIGN_IN_PATH = '/sign-in/email';
const RESET_REQUEST_PATH = '/request-password-reset';
const RESET_PATH = '/reset-password';
const SIGN_OUT_PATH = '/sign-out';
const VERIFY_TOTP_PATH = '/two-factor/verify-totp';
const VERIFY_BACKUP_PATH = '/two-factor/verify-backup-code';
const CHANGE_PASSWORD_PATH = '/change-password';
/** The current password checked before a sign-in is signed out (Settings › Profile, SR1-L1). */
const VERIFY_PASSWORD_PATH = '/verify-password';
const ENABLE_TWO_FACTOR_PATH = '/two-factor/enable';
const BACKUP_CODES_PATH = '/two-factor/generate-backup-codes';

/**
 * Account events recorded in the audit trail for the signed-in person (docs/03-roadmap-appendix/
 * backend-weeks-3-5.md §2.6). The person is looked up before the endpoint runs, because some of
 * them end or replace the session the request arrived with.
 */
const SESSION_EVENTS: Readonly<Record<string, AuthEvent['event']>> = {
  [SIGN_OUT_PATH]: 'auth.sign_out',
  [CHANGE_PASSWORD_PATH]: 'auth.password.change',
  [VERIFY_PASSWORD_PATH]: 'auth.password.verify',
  [ENABLE_TWO_FACTOR_PATH]: 'auth.two_factor.enable',
  [BACKUP_CODES_PATH]: 'auth.backup_codes.regenerate',
  [VERIFY_TOTP_PATH]: 'auth.two_factor.verify',
  [VERIFY_BACKUP_PATH]: 'auth.two_factor.verify',
};

/**
 * Paths that neither read nor need the current session. A browser still holding the cookie of a
 * session the app has ended must be able to sign in or set a password again, rather than be
 * refused until the cookie expires (AUDIT H1). Route templates, as Better Auth reports ctx.path.
 */
const SESSION_FREE_PATHS: ReadonlySet<string> = new Set([
  SIGN_OUT_PATH,
  SIGN_IN_PATH,
  RESET_REQUEST_PATH,
  RESET_PATH,
  '/reset-password/:token',
]);

/**
 * Better Auth endpoints no screen calls over HTTP (AUDIT M4). The screens reach the auth module
 * through server actions, which call the API in-process, so only the link a set-password email
 * opens (`/reset-password/:token`) is served over HTTP. `disabledPaths` applies to HTTP only.
 * `auth.test.ts` checks this list against every endpoint the installed version mounts.
 */
export const HTTP_DISABLED_PATHS = [
  '/sign-in/email',
  '/sign-up/email',
  '/sign-out',
  '/get-session',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/update-session',
  '/update-user',
  '/delete-user',
  '/delete-user/callback',
  '/change-email',
  '/change-password',
  '/set-password',
  '/verify-password',
  '/request-password-reset',
  '/reset-password',
  '/verify-email',
  '/send-verification-email',
  '/list-accounts',
  '/account-info',
  '/link-social',
  '/unlink-account',
  '/refresh-token',
  '/get-access-token',
  '/sign-in/social',
  '/two-factor/enable',
  '/two-factor/disable',
  '/two-factor/get-totp-uri',
  '/two-factor/generate-backup-codes',
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/two-factor/send-otp',
  '/two-factor/verify-otp',
];

/** Our own error codes on top of Better Auth's; the actions map them to catalogue keys. */
const AUTH_ERROR_CODES = {
  BOT_CHECK_FAILED: 'BOT_CHECK_FAILED',
  BOT_CHECK_UNAVAILABLE: 'BOT_CHECK_UNAVAILABLE',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  TRUSTED_DEVICE_OFF: 'TRUSTED_DEVICE_OFF',
} as const;

/**
 * Per-path request caps per client address (docs/07-security.md §2). They bound what one address
 * can try across accounts, now that the sign-in lock applies to one account from one address
 * (AUDIT M6), and they bound the password-hashing and mail-sending endpoints. Applied in the
 * before hook, so they hold for the HTTP routes and for in-process calls alike. The set-password
 * cap is also counted per link (AUDIT M27), so one office can onboard a whole team.
 */
const RATE_LIMIT_RULES: Record<string, CapRule> = {
  [SIGN_IN_PATH]: { window: 15 * 60, max: 100 },
  [RESET_REQUEST_PATH]: { window: 15 * 60, max: 3 },
  [RESET_PATH]: { window: 15 * 60, max: 30 },
  [CHANGE_PASSWORD_PATH]: { window: 60, max: 5 },
  [VERIFY_PASSWORD_PATH]: { window: 60, max: 5 },
  [ENABLE_TWO_FACTOR_PATH]: { window: 60, max: 5 },
  '/two-factor/disable': { window: 60, max: 5 },
};
const RESET_PER_LINK = { window: 15 * 60, max: 5 };

/** A second-factor code verifies once: long enough to cover the ±1 step Better Auth accepts. */
const USED_CODE_SECONDS = 120;
/** At most one mail an hour about a reused code goes to one person (ASVS 2.8.5). */
const REUSED_CODE_MAIL_SECONDS = 60 * 60;
/** How long a pending second factor lasts: the two-factor plugin's own default for its cookie. */
const SECOND_FACTOR_STEP_SECONDS = 10 * 60;

/**
 * An error of the shared store by its name alone: its message holds the command it was sent, and
 * so the key, which names a code or an email.
 */
const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

/**
 * Verification identifiers are stored hashed (AUDIT M7): a copy of the table or a backup does
 * not hold usable links. Set-password links keep their prefix so one person's earlier links can
 * be found and withdrawn when a new one is sent.
 */
function hashIdentifier(identifier: string): string {
  const digest = sha256(identifier);
  return identifier.startsWith(RESET_PREFIX) ? `${RESET_PREFIX}${digest}` : digest;
}

/**
 * A wrong-password answer for an inactive account costs the same as for an active one, so the
 * response time does not say which accounts exist and are suspended.
 */
let dummyHash: Promise<string> | undefined;
async function spendPasswordVerify(password: unknown): Promise<void> {
  dummyHash ??= hash('not a real password', ARGON2);
  await verify(await dummyHash, typeof password === 'string' ? password : '');
}

const ACTIVE_STATUSES: ReadonlySet<string> = new Set(['active', 'invited']);

export interface CreateAuthOptions {
  /** Off for scripts and tests that run outside a Next.js request. */
  nextCookies?: boolean;
  baseURL?: string;
  secret?: string;
  /** Defaults to production. `__Host-` session cookie, `Secure` on every cookie. */
  secureCookies?: boolean;
  /** Defaults to production. Tests switch it on to prove the caps. */
  rateLimit?: boolean;
  /** How long an answer waits for a sign-in details mail; tests shorten it. */
  accountMailTimeoutMs?: number;
}

/**
 * The longest an answer waits for the mail about a change to the person's sign-in details
 * (SR1-M2). The SES client sets no time limit of its own, so this bounds the wait: past it the
 * answer goes out, the send carries on through `AuthDeps.background`, and the wait is logged as
 * `auth.mail_failed`; the send's end is logged too (`auth.mail_sent_late` or `auth.mail_failed`).
 */
export const ACCOUNT_MAIL_TIMEOUT_MS = 5_000;

/**
 * The Better Auth instance (docs/03-roadmap-appendix/backend-weeks-3-5.md §2.2): email and password with
 * Argon2id, the breached-password check, Turnstile and the sign-in lockout, sessions with a 12 h
 * idle limit and the 12 h absolute limit, TOTP with backup codes, no trusted devices and no reused
 * codes, and invites through the password-reset flow. No self sign-up. A session the app has
 * revoked (admin, role change, suspension, expiry) is refused on every route, not only in
 * `currentPrincipal()`, and no session is created for an inactive user.
 */
export function createAuth(deps: AuthDeps, options: CreateAuthOptions = {}) {
  const guard = createSignInGuard(deps.keyValue, () => deps.now().getTime());
  const log = deps.logger ?? appLogger;
  const production = process.env.NODE_ENV === 'production';
  const secure = options.secureCookies ?? production;
  const capsOn = options.rateLimit ?? production;
  const mailTimeoutMs = options.accountMailTimeoutMs ?? ACCOUNT_MAIL_TIMEOUT_MS;

  const tooMany = (retryAfter: number | undefined) =>
    new APIError(
      'TOO_MANY_REQUESTS',
      { message: 'too many requests', code: AUTH_ERROR_CODES.ACCOUNT_LOCKED },
      retryAfter === undefined ? undefined : { 'Retry-After': String(retryAfter) },
    );

  /** Fixed-window cap per key, counted in the shared store. */
  async function cap(key: string, rule: CapRule): Promise<void> {
    if (!capsOn) return;
    const counted = await countRequest(deps.keyValue, key, rule);
    if (!counted.allowed) throw tooMany(counted.retryAfter);
  }

  /**
   * A call without headers comes from our own server code (an invite), never from a client, so
   * only calls with headers are counted per address. One whose address cannot be read is counted
   * under a key shared per path, so an unreadable address never lifts the cap.
   */
  async function applyRequestCaps(
    path: string,
    headers: Headers | undefined,
    body: unknown,
  ): Promise<void> {
    const rule = RATE_LIMIT_RULES[path];
    if (rule !== undefined && headers !== undefined) {
      await cap(`${path}:${addressKey(clientAddress(headers))}`, rule);
    }
    if (path === RESET_PATH) {
      const token = (body as { token?: unknown } | undefined)?.token;
      if (typeof token === 'string') await cap(`${path}:link:${sha256(token)}`, RESET_PER_LINK);
    }
  }

  /** Throws when the request's session cookie names a session the app has ended. */
  async function refuseRevokedSession(
    ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
  ) {
    if (ctx.headers === undefined || SESSION_FREE_PATHS.has(ctx.path)) return;
    const session = await getSessionFromCtx(ctx).catch(() => null);
    if (!session) return;
    const s = authSchema.sessions;
    const [row] = await authDb()
      .select({ revokedAt: s.revokedAt, createdAt: s.createdAt })
      .from(s)
      .where(eq(s.id, session.session.id))
      .limit(1);
    if (!row) return;
    const now = deps.now();
    const tooOld = now.getTime() - row.createdAt.getTime() > SESSION_ABSOLUTE_SECONDS * 1000;
    if (row.revokedAt === null && tooOld) {
      // Recorded once, so the sessions screen shows why it ended (docs/07-security.md §2).
      await authDb()
        .update(s)
        .set({ revokedAt: now, revokedReason: 'absolute_expiry' })
        .where(and(eq(s.id, session.session.id), isNull(s.revokedAt)));
    }
    if (row.revokedAt !== null || tooOld) {
      throw new APIError('UNAUTHORIZED', { message: 'session ended', code: 'SESSION_EXPIRED' });
    }
  }

  /**
   * The user a second-factor request is for: the signed-in user while enrolling, otherwise the
   * one named by the pending sign-in's two-factor cookie.
   */
  async function secondFactorUserId(
    ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
  ): Promise<string | undefined> {
    const session = await getSessionFromCtx(ctx).catch(() => null);
    if (session) return session.user.id;
    const cookie = ctx.context.createAuthCookie('two_factor');
    const pending = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
    if (typeof pending !== 'string' || pending === '') return undefined;
    const found = await ctx.context.internalAdapter.findVerificationValue(pending);
    return found?.value;
  }

  const usedCodeKey = (userId: string, code: string) => `totp-used:${userId}:${code}`;
  /** Marks a code that verified, beside its use count and for as long (ASVS 2.8.5). */
  const verifiedCodeKey = (userId: string, code: string) => `totp-ok:${userId}:${code}`;

  /**
   * Marks an accepted code, so its reuse is mailed. Only the mail depends on the mark, and the code
   * is spent by now, so a mark the store does not take is logged and never fails the sign-in.
   */
  async function markCodeVerified(userId: string, code: string): Promise<void> {
    try {
      await deps.keyValue.set(verifiedCodeKey(userId, code), '1', USED_CODE_SECONDS);
    } catch (error) {
      log.log('error', 'auth.code_mark_failed', { userId, failure: nameOf(error) });
    }
  }

  /**
   * A step of the shared store on a key that holds a code. The store's own error names the command
   * it was sent, so the code with it, and whoever catches it logs it: only its name goes on.
   */
  async function withoutCode<T>(step: Promise<T>): Promise<T> {
    try {
      return await step;
    } catch (error) {
      throw new Error(`the shared store refused a used code's step: ${nameOf(error)}`);
    }
  }

  /**
   * A code is spent by its first use, right or wrong, for as long as it could verify (AUDIT M5).
   * A second use is refused as a wrong code is, and written to the audit trail here, since Better
   * Auth runs no after hook for a refusal thrown before the endpoint (ASVS 2.8.5). When the first
   * use verified, the person is mailed, at most once an hour: someone else may have typed it.
   */
  async function refuseReusedCode(
    ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
  ): Promise<void> {
    const code = (ctx.body as { code?: unknown } | undefined)?.code;
    if (typeof code !== 'string') return;
    const userId = await secondFactorUserId(ctx);
    if (userId === undefined) return;
    const uses = await withoutCode(
      deps.keyValue.incr(usedCodeKey(userId, code), USED_CODE_SECONDS),
    );
    if (uses <= 1) return;
    await audit({
      event: 'auth.two_factor.verify',
      outcome: 'denied',
      actorId: userId,
      errorCode: 'CODE_REUSED',
      fields: { method: 'totp' },
      headers: ctx.headers,
    });
    const verifiedFirst =
      (await withoutCode(deps.keyValue.get(verifiedCodeKey(userId, code)))) !== null;
    if (
      verifiedFirst &&
      (await deps.keyValue.setIfAbsent(`totp-reused-mail:${userId}`, '1', REUSED_CODE_MAIL_SECONDS))
    ) {
      await notifyAccountChange(userId, 'authenticatorCodeReused');
    }
    throw new APIError('UNAUTHORIZED', { message: 'code already used', code: 'INVALID_CODE' });
  }

  /** The person a set-password link was sent to, while the link is still unused. */
  async function resetLinkUserId(body: unknown): Promise<string | undefined> {
    const token = (body as { token?: unknown } | undefined)?.token;
    if (typeof token !== 'string' || token === '') return undefined;
    const v = authSchema.auth_verifications;
    const [row] = await authDb()
      .select({ value: v.value })
      .from(v)
      .where(eq(v.identifier, hashIdentifier(`${RESET_PREFIX}${token}`)))
      .limit(1);
    return row?.value;
  }

  async function userByEmail(email: string) {
    const u = authSchema.users;
    const [row] = await authDb()
      .select({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status,
        twoFactorEnabled: u.twoFactorEnabled,
      })
      .from(u)
      .where(eq(u.email, email.trim().toLowerCase()))
      .limit(1);
    return row;
  }

  /**
   * A wrong password: the sign-in's place stays counted, which lengthens the lock, and the owner
   * is told at every tenth failure, with a button to `site`, the app's own address.
   */
  async function recordSignInFailure(email: string, site: string): Promise<void> {
    const attempt = signInAttempt.getStore();
    const place = attempt?.place;
    if (attempt === undefined || place === undefined) return;
    attempt.place = undefined;
    const { notify } = await place.failed();
    if (!notify) return;
    const user = await userByEmail(email);
    if (user === undefined || !ACTIVE_STATUSES.has(user.status)) return;
    await deps.mailer.send(signInAttemptsMail(user, deps.now(), site));
  }

  /** A sign-in is complete once the second factor is done, where there is one (AUDIT M5). */
  async function completeSignIn(
    user: { id: string; email: string },
    address: string | undefined,
  ): Promise<void> {
    await guard.succeeded(user.email, address);
    await authDb()
      .update(authSchema.users)
      .set({ lastLoginAt: deps.now() })
      .where(eq(authSchema.users.id, user.id));
  }

  const audit = (e: AuthEvent) => recordAuthEvent(e, log);

  /**
   * Tells a person their own sign-in details changed (SR1-M2): called once the change is stored,
   * from the after hook or `onPasswordReset`, never before. A failed send is logged and never
   * fails the request, since the change has already happened.
   */
  async function notifyAccountChange(
    userId: string | undefined,
    kind: AccountChange,
  ): Promise<void> {
    if (userId === undefined) return;
    try {
      const u = authSchema.users;
      const [user] = await authDb()
        .select({ name: u.name, email: u.email })
        .from(u)
        .where(eq(u.id, userId))
        .limit(1);
      if (!user) return;
      const sent = deps.mailer.send(accountChangeMail(kind, user, deps.now()));
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<'late'>((resolve) => {
        timer = setTimeout(() => {
          resolve('late');
        }, mailTimeoutMs);
      });
      try {
        if ((await Promise.race([sent, late])) === 'late') {
          log.log('error', 'auth.mail_failed', {
            kind,
            error: new Error('the mail took too long'),
          });
          // The send carries on after the answer, kept alive by the host (`after()` in a request,
          // so a hosted function is not frozen with it), and how it ends is logged.
          const settled = sent.then(
            () => {
              log.log('info', 'auth.mail_sent_late', { kind });
            },
            (error: unknown) => {
              log.log('error', 'auth.mail_failed', { kind, error });
            },
          );
          deps.background?.(settled);
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      log.log('error', 'auth.mail_failed', { kind, error });
    }
  }

  /**
   * The person behind a request, found in the before hook and read in the after hook. Better Auth
   * hands both hooks the same request headers, so they key the lookup; it is gone with the request.
   */
  const requestActors = new WeakMap<Headers, string>();

  /**
   * Code checks made by a signed-in person who has no authenticator app yet: the first code from
   * a new app, which sets it up. Marked in the before hook, read in the after hook (SR1-M2).
   */
  const enrolments = new WeakSet<Headers>();

  /** Better Auth's code for a refused request, recorded instead of its message. */
  const errorCodeOf = (e: APIError): string =>
    typeof e.body?.code === 'string' ? e.body.code : String(e.statusCode);

  const auth = betterAuth({
    appName: 'Shakti Prime',
    baseURL: options.baseURL ?? process.env.BETTER_AUTH_URL,
    secret: options.secret ?? process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(authDb(), { provider: 'pg', schema: authSchema }),
    disabledPaths: HTTP_DISABLED_PATHS,
    // Better Auth's own messages and HTTP failures go through the redacting logger: its default
    // logger prints a failed query with its bound values, set-password links included (AUDIT M10).
    // A user row among its arguments loses the fields that name the person first.
    logger: {
      level: 'warn',
      log: (level, message, ...args) => {
        log.log(level, 'auth.library', { message, args: withoutPersonFields(args) });
      },
    },
    onAPIError: {
      onError: (error) => {
        const status = error instanceof APIError ? error.statusCode : 500;
        if (status >= 500) log.log('error', 'auth.http_failed', { error });
      },
    },
    user: {
      modelName: 'users',
      additionalFields: {
        phone: { type: 'string', required: false, input: false },
        theme: { type: 'string', required: false, input: false, defaultValue: 'system' },
        contrast: { type: 'string', required: false, input: false, defaultValue: 'standard' },
        status: { type: 'string', required: false, input: false, defaultValue: 'invited' },
        lastLoginAt: { type: 'date', required: false, input: false },
      },
    },
    session: {
      modelName: 'sessions',
      expiresIn: SESSION_IDLE_SECONDS,
      updateAge: 5 * 60,
      additionalFields: {
        lastSeenAt: { type: 'date', required: false, input: false },
        revokedAt: { type: 'date', required: false, input: false },
        revokedReason: { type: 'string', required: false, input: false },
      },
    },
    account: { modelName: 'auth_accounts' },
    verification: {
      modelName: 'auth_verifications',
      storeIdentifier: { hash: (identifier) => Promise.resolve(hashIdentifier(identifier)) },
    },
    databaseHooks: {
      session: {
        create: {
          // A user suspended between the password and the second factor gets no session (AUDIT L21).
          before: async (session, ctx) => {
            const u = authSchema.users;
            const [row] = await authDb()
              .select({ status: u.status })
              .from(u)
              .where(eq(u.id, session.userId))
              .limit(1);
            if (row === undefined || !ACTIVE_STATUSES.has(row.status)) return false;
            fieldAppSignIn.getStore()?.sessions.push(session.token);
            // A changed password replaces the session; the new one keeps the old one's start, so
            // its 12 hours still run from the last sign-in with a code (SR1-M1).
            if (ctx?.path !== CHANGE_PASSWORD_PATH) return undefined;
            const replaced = ctx.context.session?.session;
            return replaced === undefined ? false : { data: { createdAt: replaced.createdAt } };
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
      password: {
        hash: (password) => hash(password, ARGON2),
        verify: ({ hash: stored, password }) => verify(stored, password),
      },
      // The first password set through an invite link activates the user. A reset ends every
      // website session (above) and signs every phone of the person out with them. Better Auth
      // calls this once the new password is stored; a reset (not the first password of an
      // invitation) is then mailed to the person (SR1-M2).
      onPasswordReset: async ({ user }) => {
        await authDb()
          .update(authSchema.users)
          .set({ status: 'active', emailVerified: true })
          .where(and(eq(authSchema.users.id, user.id), eq(authSchema.users.status, 'invited')));
        await authDeviceStore.signOutEverywhere(user.id, 'password_changed', deps.now());
        if ((user as { status?: unknown }).status !== 'invited') {
          await notifyAccountChange(user.id, 'passwordReset');
        }
      },
      sendResetPassword: async ({ user, url, token }) => {
        const v = authSchema.auth_verifications;
        const identifier = hashIdentifier(`${RESET_PREFIX}${token}`);
        // One live link per person: a new link withdraws the earlier ones (AUDIT M7).
        await authDb()
          .delete(v)
          .where(
            and(
              eq(v.value, user.id),
              like(v.identifier, `${RESET_PREFIX}%`),
              ne(v.identifier, identifier),
            ),
          );
        const invited = (user as { status?: unknown }).status === 'invited';
        // Better Auth checks link expiry against the real clock, so this does too.
        const until = new Date(
          Date.now() + (invited ? INVITE_LINK_SECONDS : RESET_LINK_SECONDS) * 1000,
        );
        if (invited) {
          await authDb().update(v).set({ expiresAt: until }).where(eq(v.identifier, identifier));
        }
        const kind = invited ? 'setPassword' : 'resetPassword';
        const message = passwordLinkMail(
          {
            user,
            url,
            until,
            site: new URL(options.baseURL ?? process.env.BETTER_AUTH_URL ?? url).origin,
          },
          invited
            ? { kind: 'invited', facts: sentInvitation.getStore() }
            : { kind: 'reset', askedAt: new Date() },
        );
        if (resetInBackground.getStore() !== undefined) {
          // "Forgot your password?": the person already has their answer (see
          // requestResetInBackground). A failure is logged, never shown; nobody reads the
          // invite's failure marker for this send, so none is left.
          try {
            await deps.mailer.send(message);
          } catch (error) {
            log.log('error', 'auth.mail_failed', { kind, error });
          }
          return;
        }
        try {
          await deps.mailer.send(message);
        } catch (error) {
          // Better Auth logs and swallows a failed send, so the invite action could not tell
          // the Executive; the failure is recorded for it to read (AUDIT M26).
          log.log('error', 'auth.mail_failed', { kind, error });
          await deps.keyValue.set(mailFailedKey(user.id), '1', MAIL_FAILED_SECONDS);
          throw error;
        }
      },
    },
    rateLimit: {
      enabled: capsOn,
      window: 60,
      max: 60,
      customRules: RATE_LIMIT_RULES,
      // The shared store, so the caps hold across function instances (fixed window per key).
      customStorage: {
        consume: async (key, rule) => {
          const count = await deps.keyValue.incr(`ratelimit:${key}`, rule.window);
          return count <= rule.max
            ? { allowed: true, retryAfter: null }
            : { allowed: false, retryAfter: rule.window };
        },
      },
    },
    advanced: {
      ...ADDRESS_OPTIONS.advanced,
      database: { generateId: () => newId() },
      // Better Auth prefixes every name with `__Secure-` when useSecureCookies is on, which would
      // turn the `__Host-` session cookie into `__Secure-__Host-…`; the attributes are set by hand.
      useSecureCookies: false,
      defaultCookieAttributes: { secure, sameSite: 'lax', httpOnly: true, path: '/' },
      cookiePrefix: 'shakti',
      cookies: secure
        ? { session_token: { name: SECURE_SESSION_COOKIE, attributes: { path: '/' } } }
        : {},
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        await refuseRevokedSession(ctx);
        if (ctx.headers !== undefined && SESSION_EVENTS[ctx.path] !== undefined) {
          const actorId =
            ctx.path === VERIFY_TOTP_PATH || ctx.path === VERIFY_BACKUP_PATH
              ? await secondFactorUserId(ctx)
              : (await getSessionFromCtx(ctx).catch(() => null))?.user.id;
          if (actorId !== undefined) requestActors.set(ctx.headers, actorId);
        }
        if (ctx.headers !== undefined && ctx.path === VERIFY_TOTP_PATH) {
          const session = await getSessionFromCtx(ctx).catch(() => null);
          const enabled = (session?.user as { twoFactorEnabled?: unknown } | undefined)
            ?.twoFactorEnabled;
          if (session && enabled !== true) enrolments.add(ctx.headers);
        }
        if (ctx.headers !== undefined && ctx.path === RESET_PATH) {
          // The link names its person only until it is used, so it is read before the endpoint.
          const actorId = await resetLinkUserId(ctx.body);
          if (actorId !== undefined) requestActors.set(ctx.headers, actorId);
        }
        const address = clientAddress(ctx.headers);
        await applyRequestCaps(ctx.path, ctx.headers, ctx.body);
        if (ctx.path === VERIFY_TOTP_PATH || ctx.path === VERIFY_BACKUP_PATH) {
          const body = ctx.body as { trustDevice?: unknown } | undefined;
          if (body?.trustDevice === true) {
            throw new APIError('BAD_REQUEST', {
              message: 'trusted devices are off: a code is asked at every sign-in',
              code: AUTH_ERROR_CODES.TRUSTED_DEVICE_OFF,
            });
          }
          if (ctx.path === VERIFY_TOTP_PATH) await refuseReusedCode(ctx);
        }
        if (ctx.path !== SIGN_IN_PATH && ctx.path !== RESET_REQUEST_PATH) return;
        // A call without headers comes from our own server code (an invite), never from a client.
        if (ctx.headers === undefined) return;
        // The field app's sign-in has no browser to run the bot check in; its route caps every
        // address and account itself, and the lock below still applies (`signInFromFieldApp`).
        const fieldApp = ctx.path === SIGN_IN_PATH && fieldAppSignIn.getStore() !== undefined;
        const verdict = fieldApp
          ? 'human'
          : await verifyTurnstile(ctx.headers.get(TURNSTILE_HEADER), {
              secretKey: deps.turnstileSecretKey,
              remoteIp: address,
              fetch: deps.fetch,
              expectedHostname: deps.turnstileHostname,
              expectedAction:
                ctx.path === SIGN_IN_PATH ? TURNSTILE_SIGN_IN_ACTION : TURNSTILE_RESET_ACTION,
              logger: log,
            });
        if (verdict === 'unavailable') {
          throw new APIError('SERVICE_UNAVAILABLE', {
            message: 'bot check unavailable',
            code: AUTH_ERROR_CODES.BOT_CHECK_UNAVAILABLE,
          });
        }
        if (verdict !== 'human') {
          throw new APIError('BAD_REQUEST', {
            message: 'bot check failed',
            code: AUTH_ERROR_CODES.BOT_CHECK_FAILED,
          });
        }
        if (ctx.path !== SIGN_IN_PATH) {
          // Every check that can refuse a reset request has passed, and none of them looked at
          // the account: the person is answered now, the rest runs after (AUDIT M26).
          resetInBackground.getStore()?.checked();
          return;
        }
        const body = ctx.body as { email?: unknown; password?: unknown } | undefined;
        if (typeof body?.email !== 'string' || body.email === '') return;
        const email = body.email;
        const attempt = signInAttempt.getStore();
        // Every sign-in comes through `auth.api.signInEmail`, which opens the attempt below.
        if (attempt === undefined) throw new Error('a sign-in outside its attempt');
        try {
          attempt.place = await guard.take(email, address);
        } catch (e) {
          const details =
            typeof e === 'object' && e !== null && 'details' in e
              ? (e as { details?: { retryAfterSeconds?: number; scope?: unknown } }).details
              : undefined;
          // The account-wide cap (SR1-M3) and the pair lock answer alike; the trail tells them apart.
          await audit({
            event: 'auth.sign_in',
            outcome: 'denied',
            actorId: (await userByEmail(email))?.id,
            errorCode: AUTH_ERROR_CODES.ACCOUNT_LOCKED,
            fields: { email, detail: details?.scope === 'account' ? 'account_capped' : 'locked' },
            headers: ctx.headers,
          });
          throw tooMany(details?.retryAfterSeconds);
        }
        // A suspended or offboarded user gets the same answer, delay and lock as a wrong
        // password, so the lock does not reveal which accounts are inactive (AUDIT L21).
        const user = await userByEmail(email);
        if (user && !ACTIVE_STATUSES.has(user.status)) {
          await spendPasswordVerify(body.password);
          await recordSignInFailure(email, ctx.context.baseURL);
          await audit({
            event: 'auth.sign_in',
            outcome: 'denied',
            actorId: user.id,
            errorCode: WRONG_PASSWORD,
            fields: { email, detail: 'inactive' },
            headers: ctx.headers,
          });
          throw new APIError('UNAUTHORIZED', {
            message: 'account not active',
            code: WRONG_PASSWORD,
          });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const returned: unknown = ctx.context.returned;
        const failed = returned instanceof APIError;
        const address = clientAddress(ctx.headers);
        const outcome = failed ? 'failed' : 'ok';
        const errorCode = failed ? errorCodeOf(returned) : null;
        if (ctx.path === SIGN_IN_PATH) {
          const email = (ctx.body as { email?: unknown } | undefined)?.email;
          if (typeof email !== 'string' || email === '') return;
          const user = await userByEmail(email);
          if (failed) {
            if (errorCode === WRONG_PASSWORD) await recordSignInFailure(email, ctx.context.baseURL);
            await audit({
              event: 'auth.sign_in',
              outcome,
              actorId: user?.id,
              errorCode,
              fields: { email },
              headers: ctx.headers,
            });
            return;
          }
          // This hook runs before the two-factor plugin turns the answer into a code request,
          // so the user's own setting says whether the sign-in is complete yet.
          await audit({
            event: 'auth.sign_in',
            outcome,
            actorId: user?.id,
            fields: { email, detail: user?.twoFactorEnabled ? 'code_required' : 'complete' },
            headers: ctx.headers,
          });
          if (user && !user.twoFactorEnabled) await completeSignIn(user, address);
          return;
        }
        if (ctx.path === RESET_REQUEST_PATH) {
          // An invite asks for its link from our own server code, and the invite is audited.
          if (ctx.headers === undefined) return;
          const email = (ctx.body as { email?: unknown } | undefined)?.email;
          if (typeof email !== 'string' || email === '') return;
          await audit({
            event: 'auth.password.reset_requested',
            outcome,
            actorId: (await userByEmail(email))?.id,
            errorCode,
            fields: { email },
            headers: ctx.headers,
          });
          return;
        }
        if (ctx.path === RESET_PATH) {
          await audit({
            event: 'auth.password.set',
            outcome,
            actorId: ctx.headers === undefined ? undefined : requestActors.get(ctx.headers),
            errorCode,
            headers: ctx.headers,
          });
          return;
        }
        const event = SESSION_EVENTS[ctx.path];
        if (event === undefined) return;
        const verifying = ctx.path === VERIFY_TOTP_PATH || ctx.path === VERIFY_BACKUP_PATH;
        const actorId =
          (verifying && !failed ? ctx.context.newSession?.user.id : undefined) ??
          (ctx.headers === undefined ? undefined : requestActors.get(ctx.headers));
        // Signing out with no session ends nothing, so there is nothing to record.
        if (ctx.path === SIGN_OUT_PATH && actorId === undefined) return;
        await audit({
          event,
          outcome,
          actorId,
          errorCode,
          fields: {
            method:
              ctx.path === VERIFY_BACKUP_PATH ? 'backup_code' : verifying ? 'totp' : undefined,
            revokeOtherSessions: (ctx.body as { revokeOtherSessions?: unknown } | undefined)
              ?.revokeOtherSessions,
          },
          headers: ctx.headers,
        });
        // A password changed with the other sessions ended signs every phone out with them.
        if (
          ctx.path === CHANGE_PASSWORD_PATH &&
          !failed &&
          actorId !== undefined &&
          (ctx.body as { revokeOtherSessions?: unknown } | undefined)?.revokeOtherSessions === true
        ) {
          await authDeviceStore.signOutEverywhere(actorId, 'password_changed', deps.now());
        }
        if (ctx.path === VERIFY_TOTP_PATH && !failed && actorId !== undefined) {
          const used = (ctx.body as { code?: unknown } | undefined)?.code;
          if (typeof used === 'string') await markCodeVerified(actorId, used);
        }
        if (!failed) {
          if (ctx.path === CHANGE_PASSWORD_PATH)
            await notifyAccountChange(actorId, 'passwordChanged');
          if (ctx.path === BACKUP_CODES_PATH) await notifyAccountChange(actorId, 'backupCodesNew');
          if (ctx.path === VERIFY_TOTP_PATH && ctx.headers && enrolments.has(ctx.headers)) {
            await notifyAccountChange(actorId, 'authenticatorSetUp');
          }
        }
        // A code given again on a phone completes no sign-in: no password was given (SR1-M1).
        if (verifying && !failed && fieldAppSecondFactorFor.getStore() === undefined) {
          const user = ctx.context.newSession?.user;
          if (user) await completeSignIn({ id: user.id, email: user.email }, address);
        }
      }),
    },
    plugins: [
      twoFactor({
        issuer: 'Shakti Prime',
        schema: { twoFactor: { modelName: 'user_two_factor' } },
        // Five wrong codes lock the second factor for an hour (AUDIT M5).
        accountLockout: { maxFailedAttempts: 5, durationSeconds: 60 * 60 },
        // Readable codes, and the action brings what is typed to their form (AUDIT M51).
        backupCodeOptions: { customBackupCodesGenerate: generateBackupCodes },
      }),
      haveIBeenPwned(),
      fieldAppSecondFactorPlugin,
      ...(options.nextCookies === false ? [] : [nextCookies()]),
    ],
  });
  Object.assign(auth.api, {
    signInEmail: new Proxy(auth.api.signInEmail, {
      apply: (signInEmail, self, args) =>
        withSignInPlace(() => Reflect.apply(signInEmail, self, args) as Promise<unknown>, log),
    }),
  });
  return auth;
}

/**
 * The place a sign-in holds on the lockout's counts (docs/07-security.md §2), from the before hook
 * that takes it until the password is found wrong (`recordSignInFailure` keeps it counted).
 */
const signInAttempt = new AsyncLocalStorage<{ place: SignInPlace | undefined }>();

/**
 * Runs one sign-in and, however it ends, gives back a place no wrong password claimed: a right
 * password, a refusal for another reason, or an error of ours, which reaches no after hook. A
 * place the store does not take back stays counted, which only ever locks sooner.
 */
async function withSignInPlace<T>(signIn: () => Promise<T>, log: Logger): Promise<T> {
  const attempt: { place: SignInPlace | undefined } = { place: undefined };
  try {
    return await signInAttempt.run(attempt, signIn);
  } finally {
    await attempt.place?.giveBack().catch((error: unknown) => {
      log.log('error', 'auth.sign_in_place_kept', { failure: nameOf(error) });
    });
  }
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Marks a sign-in made by the field app's token route (`/api/v1/auth/mobile/token`), which only our
 * own server code can set: the bot check is skipped for it, since a phone app has no page to run
 * it in, and everything else (the lock, the inactive check, the per-address cap, the second factor
 * and the audit rows) runs as for the website. `sessions` holds the tokens of the website sessions
 * Better Auth makes on the way (the session create hook adds them).
 */
const fieldAppSignIn = new AsyncLocalStorage<{ sessions: string[] }>();

/**
 * Runs a Better Auth sign-in, and its second factor, for the field app (see `fieldAppSignIn`). The
 * website sessions made inside it are deleted however it ends, an error included: the phone holds
 * its own tokens and no cookie ever reaches it.
 */
export async function signInFromFieldApp<T>(work: () => Promise<T>): Promise<T> {
  const made: { sessions: string[] } = { sessions: [] };
  try {
    return await fieldAppSignIn.run(made, work);
  } finally {
    if (made.sessions.length > 0) {
      const s = authSchema.sessions;
      await authDb().delete(s).where(inArray(s.token, made.sessions));
    }
  }
}

/** The person whose second factor the field app asks for again; only our server code sets it. */
const fieldAppSecondFactorFor = new AsyncLocalStorage<string>();

/**
 * SR1-M1: opens the pending second-factor step for a person whose phone must give the
 * authenticator code again, as a right password opens it at a sign-in: the two-factor plugin's
 * own verification value, its attempts counter and its signed `two_factor` cookie, which
 * `verifyTOTP` and `verifyBackupCode` then take. So the code goes through the plugin's one check,
 * with its lock after five wrong codes, and through this module's one-use rule and audit rows.
 *
 * Server-only: never on the HTTP router, and it opens nothing unless the field app's own route
 * named the person (`openFieldAppSecondFactor` below) inside a field app sign-in.
 */
const fieldAppSecondFactorPlugin = {
  id: 'shakti-field-app-second-factor',
  endpoints: {
    openFieldAppSecondFactor: createAuthEndpoint.serverOnly({ method: 'POST' }, async (ctx) => {
      const userId = fieldAppSecondFactorFor.getStore();
      if (userId === undefined || fieldAppSignIn.getStore() === undefined) {
        throw new APIError('FORBIDDEN', { message: 'not a field app call' });
      }
      const user = await ctx.context.internalAdapter.findUserById(userId);
      if ((user as { twoFactorEnabled?: unknown } | null)?.twoFactorEnabled !== true) {
        throw new APIError('BAD_REQUEST', {
          message: 'no authenticator app',
          code: 'TOTP_NOT_ENABLED',
        });
      }
      const cookie = ctx.context.createAuthCookie('two_factor', {
        maxAge: SECOND_FACTOR_STEP_SECONDS,
      });
      const identifier = `2fa-${generateRandomString(20)}`;
      const expiresAt = new Date(Date.now() + SECOND_FACTOR_STEP_SECONDS * 1000);
      await ctx.context.internalAdapter.createVerificationValue({
        value: userId,
        identifier,
        expiresAt,
      });
      await ctx.context.internalAdapter.createVerificationValue({
        value: '0',
        identifier: `2fa-attempts-${identifier}`,
        expiresAt,
      });
      await ctx.setSignedCookie(cookie.name, identifier, ctx.context.secret, cookie.attributes);
      return ctx.json({ opened: true });
    }),
  },
} satisfies BetterAuthPlugin;

/**
 * Runs the field app's code given again for the person (SR1-M1): inside it the pending second
 * factor can be opened for them, and a verified code completes no sign-in, since no password was
 * given (the sign-in lock and the last sign-in time are left as they are).
 */
export function codeAgainFromFieldApp<T>(userId: string, work: () => Promise<T>): Promise<T> {
  return signInFromFieldApp(() => fieldAppSecondFactorFor.run(userId, work));
}

/**
 * Opens the pending second factor for the person `codeAgainFromFieldApp` names (see
 * `fieldAppSecondFactorPlugin`); answers the response's headers, whose `set-cookie` holds it.
 */
export async function openFieldAppSecondFactor(auth: Auth, headers: Headers): Promise<Headers> {
  const opened = await auth.api.openFieldAppSecondFactor({ headers, returnHeaders: true });
  return opened.headers;
}

/** Who invited the person, to which companies and as what, for the mail of an invitation being sent. */
const sentInvitation = new AsyncLocalStorage<InvitationFacts>();

/** Asks for an invited person's set-password link, its mail naming the inviter, companies and roles. */
export function withInvitation<T>(facts: InvitationFacts, work: () => Promise<T>): Promise<T> {
  return sentInvitation.run(facts, work);
}

/** Marks a reset request whose caller is answered once its checks pass (see below). */
const resetInBackground = new AsyncLocalStorage<{ checked: () => void }>();

/**
 * Runs a password-reset request for the "Forgot your password?" screen, which answers the same
 * for every address, so nothing the answer waits for may depend on whether the address has an
 * account. The promise settles as soon as the before hook has run the checks that refuse a
 * request, the per-address cap and the bot check, neither of which reads the account: it rejects
 * with their refusal, or resolves. Everything after them (finding the account, storing the link,
 * withdrawing older ones, extending an invite's link, the mail and the audit row) is handed to
 * `defer`, which keeps the platform running it after the answer (`after()` in a server action);
 * a failure there is logged, never shown. An invite does not use this: it waits for the mail, so
 * it can tell the Executive when the mail did not go out (AUDIT M26).
 */
export function requestResetInBackground(
  defer: (task: Promise<void>) => void,
  request: () => Promise<unknown>,
  log: Logger = appLogger,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let answered = false;
    const checked = () => {
      answered = true;
      resolve();
    };
    const work = resetInBackground.run({ checked }, request);
    defer(
      work.then(
        () => {
          // A request that ran no checks (it carried no headers) is answered when it ends.
          if (!answered) resolve();
        },
        (error: unknown) => {
          if (!answered) {
            reject(error instanceof Error ? error : new Error(String(error)));
            return;
          }
          // What the person typed was refused (an address that is not one): worth a warning only.
          const refused = error instanceof APIError && error.statusCode < 500;
          log.log(refused ? 'warn' : 'error', 'auth.reset_failed', { error });
        },
      ),
    );
  });
}

const MAIL_FAILED_SECONDS = 5 * 60;
const mailFailedKey = (userId: string) => `mail-failed:${userId}`;

/** True, once, when the last set-password mail to this user failed to go out (AUDIT M26). */
export async function setPasswordMailFailed(
  deps: Pick<AuthDeps, 'keyValue'>,
  userId: string,
): Promise<boolean> {
  const key = mailFailedKey(userId);
  const failed = (await deps.keyValue.get(key)) !== null;
  if (failed) await deps.keyValue.del(key);
  return failed;
}

/** Lifts every sign-in lock on an account (AUDIT M6); the admin action checks the permission. */
export function clearSignInLock(deps: Pick<AuthDeps, 'keyValue' | 'now'>, email: string) {
  return createSignInGuard(deps.keyValue, () => deps.now().getTime()).clear(email);
}
