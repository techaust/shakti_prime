// Sign-ins of the load accounts, made through the app's one Better Auth set-up (`createAuth`) from
// this command line, as the end-to-end seed and the demo data loader make theirs: the same password
// check, lock and audit rows as the website, with the bot check left out because no browser runs
// here (a call without request headers is the server's own, `create-auth.ts`). The cookie that
// comes back is the session a browser would hold; k6 sends it.
import type { Principal } from '../../../packages/contracts/src/index';
import { memoryMailer } from '../../../packages/domain/src/index';
import { totpCode } from '../../../apps/web/e2e/support/totp';
import { createAuth, type Auth } from '../../../apps/web/src/auth/create-auth';
import type { AuthDeps } from '../../../apps/web/src/auth/deps';
import { resolveSessionPrincipal } from '../../../apps/web/src/auth/session-principal';

export interface SignedIn {
  /** The `cookie` header a browser would send: the session cookie and nothing else. */
  cookie: string;
  /** Who the session acts as; undefined while a required authenticator app is not set up. */
  principal: Principal | undefined;
}

/** The principal of a sign-in, or why the person may not act yet. */
export function actor(signedIn: SignedIn, email: string): Principal {
  if (signedIn.principal === undefined) {
    throw new Error(`${email} signed in but may not act yet (an authenticator app is needed)`);
  }
  return signedIn.principal;
}

/** The name-value pairs a response sets, as one `cookie` request header. */
function cookieHeader(headers: Headers, keep: (name: string) => boolean): string {
  return headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .filter((pair) => {
      const at = pair.indexOf('=');
      return at > 0 && pair.slice(at + 1) !== '' && keep(pair.slice(0, at));
    })
    .join('; ');
}

const isSessionCookie = (name: string) => name.includes('session');

export interface LoadAuth {
  auth: Auth;
  /** Sets a person's password through the set-password link an invite mails, caught here. */
  setPassword(email: string, password: string): Promise<void>;
  /** Signs a person in, with a code from their authenticator app when they have one. */
  signIn(email: string, password: string, totpSecret?: string): Promise<SignedIn>;
  /** Sets up an authenticator app for a signed-in person; answers its secret. */
  enrolAuthenticator(cookie: string, password: string): Promise<string>;
}

/**
 * The auth instance of the load seed. Cookies are made as a production build makes them (the
 * `__Host-` session cookie), since the server they are for is a `next start` or the staging site;
 * mail is caught in memory, so no set-password link is ever sent to a load account's address.
 */
export function loadAuth(deps: AuthDeps): LoadAuth {
  const mailer = memoryMailer();
  const auth = createAuth({ ...deps, mailer }, { nextCookies: false, secureCookies: true });
  // A code is good once (`refuseReusedCode`): two sign-ins in one 30-second step wait for the next.
  const usedStep = new Map<string, number>();

  async function freshCode(secret: string): Promise<string> {
    for (;;) {
      const step = Math.floor(Date.now() / 30_000);
      if (usedStep.get(secret) !== step) {
        usedStep.set(secret, step);
        return totpCode(secret);
      }
      await new Promise((done) => setTimeout(done, 30_000 - (Date.now() % 30_000) + 250));
    }
  }

  async function principalOf(cookie: string, email: string): Promise<Principal | undefined> {
    const resolved = await resolveSessionPrincipal(new Headers({ cookie }), undefined, {
      auth,
      keyValue: deps.keyValue,
      now: deps.now,
    });
    if (resolved === undefined || resolved.blocked !== undefined) {
      throw new Error(`${email} cannot use the session (${resolved?.blocked ?? 'refused'})`);
    }
    return resolved.principal;
  }

  return {
    auth,
    async setPassword(email, password) {
      const before = mailer.sent.length;
      await auth.api.requestPasswordReset({ body: { email, redirectTo: '/set-password' } });
      const text = mailer.sent.slice(before).find((m) => m.to === email)?.text ?? '';
      const token = /reset-password\/([^?\s]+)/.exec(text)?.[1];
      if (token === undefined) throw new Error(`no set-password link was made for ${email}`);
      await auth.api.resetPassword({ body: { newPassword: password, token } });
    },
    async signIn(email, password, totpSecret) {
      const first = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
      const answer = first.response as { twoFactorRedirect?: boolean };
      let cookie: string;
      if (answer.twoFactorRedirect === true) {
        if (totpSecret === undefined) {
          throw new Error(`${email} asks for a code, and this run holds no authenticator secret`);
        }
        const pending = cookieHeader(first.headers, () => true);
        const second = await auth.api.verifyTOTP({
          body: { code: await freshCode(totpSecret) },
          headers: new Headers({ cookie: pending }),
          returnHeaders: true,
        });
        cookie = cookieHeader(second.headers, isSessionCookie);
      } else {
        cookie = cookieHeader(first.headers, isSessionCookie);
      }
      if (cookie === '') throw new Error(`no session cookie came back for ${email}`);
      return { cookie, principal: await principalOf(cookie, email) };
    },
    async enrolAuthenticator(cookie, password) {
      const headers = new Headers({ cookie });
      const enrol = await auth.api.enableTwoFactor({
        body: { password, method: 'totp' },
        headers,
      });
      if (enrol.method !== 'totp') throw new Error('expected an authenticator app enrolment');
      const secret = new URL(enrol.totpURI).searchParams.get('secret') ?? '';
      await auth.api.verifyTOTP({ body: { code: await freshCode(secret) }, headers });
      return secret;
    },
  };
}
