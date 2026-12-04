import { createHash } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import type { Logger } from '@shakti/domain';

/*
 * Push to the field app's phones (docs/03-roadmap-appendix/phase4.md §9.2, docs/runs/phase4/
 * f5-uploads-push.md point 6): Firebase Cloud Messaging's HTTP v1 API with a service account,
 * behind a small port beside the browsers' `PushSender`, so the notify worker's tests use a
 * stand-in and nothing leaves the machine. Without the three `FCM_*` variables phones get no push
 * (the final phase's Firebase project, design §14): their notices still reach the centre.
 *
 * Only two fixed addresses are ever called: Google's token service and the project's send address.
 * A phone's token goes in the body of the send, never in a log line or an error.
 */

/** What a phone shows, and the ids its tap opens: never a name, a number or a place. */
export interface PhoneMessage {
  title: string;
  body: string;
  data: {
    noticeId: string;
    type: string;
    projectId: string;
    /** The notice's recipient, so a phone signed in to someone else since opens Today. */
    userId: string;
  };
}

/** `gone`: FCM says the token is unregistered or not a token; the worker forgets it. */
export type PhoneOutcome = 'ok' | 'gone' | 'failed';

export interface PhoneSender {
  send(token: string, message: PhoneMessage): Promise<PhoneOutcome>;
}

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  /** The service account's private key, PKCS #8 PEM. */
  privateKey: string;
}

/** The variables, all three or none (`productionConfigProblems()` refuses one or two). */
export const FCM_ENV = ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY'] as const;

/** A Firebase project id: lower-case letters, digits and hyphens, as Google makes them. */
const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const CLIENT_EMAIL = /^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/;
const PEM_PRIVATE_KEY =
  /^-----BEGIN PRIVATE KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PRIVATE KEY-----\n?$/;

/** A key pasted into one line keeps its line breaks as `\n`; both forms are read the same. */
function pemOf(raw: string): string {
  return raw.trim().replace(/\\n/g, '\n');
}

/** What is wrong with the `FCM_*` variables, naming the variable only, never a value. */
export function fcmConfigProblems(env: Readonly<Record<string, string | undefined>>): string[] {
  const set = FCM_ENV.filter((name) => (env[name] ?? '').trim() !== '');
  if (set.length === 0) return [];
  if (set.length < FCM_ENV.length) {
    return [`${FCM_ENV.join(', ')} are set together or not at all`];
  }
  const problems: string[] = [];
  if (!PROJECT_ID.test((env.FCM_PROJECT_ID ?? '').trim())) {
    problems.push('FCM_PROJECT_ID must be a Firebase project id');
  }
  if (!CLIENT_EMAIL.test((env.FCM_CLIENT_EMAIL ?? '').trim())) {
    problems.push("FCM_CLIENT_EMAIL must be the service account's address");
  }
  if (!PEM_PRIVATE_KEY.test(pemOf(env.FCM_PRIVATE_KEY ?? ''))) {
    problems.push('FCM_PRIVATE_KEY must be a private key in PEM form');
  }
  return problems;
}

/** The service account when all three are set and well formed, otherwise nothing: phones are off. */
export function fcmConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): FcmConfig | undefined {
  const set = FCM_ENV.every((name) => (env[name] ?? '').trim() !== '');
  if (!set || fcmConfigProblems(env).length > 0) return undefined;
  return {
    projectId: (env.FCM_PROJECT_ID ?? '').trim(),
    clientEmail: (env.FCM_CLIENT_EMAIL ?? '').trim(),
    privateKey: pemOf(env.FCM_PRIVATE_KEY ?? ''),
  };
}

export const FCM_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
export const fcmSendUrl = (projectId: string) =>
  `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

/** How long one call may take; how long an assertion lasts; how early a token is replaced. */
export const FCM_TIMEOUT_MS = 5_000;
const ASSERTION_SECONDS = 3_600;
const RENEW_BEFORE_MS = 5 * 60 * 1000;

/** The Android channel the app makes ("Work alerts"). */
export const FCM_ANDROID_CHANNEL = 'work';

export interface FcmDeps {
  fetch?: typeof fetch;
  now?: () => number;
  logger?: Pick<Logger, 'log'>;
}

/** FCM's error answer, as far as it says whether the token is gone. */
interface FcmError {
  error?: {
    status?: string;
    details?: { errorCode?: string; fieldViolations?: { field?: string }[] }[];
  };
}

/** Whether FCM's answer says the token itself is gone or is not a token. */
function tokenGone(status: number, body: FcmError): boolean {
  const details = body.error?.details ?? [];
  if (status === 404 || details.some((d) => d.errorCode === 'UNREGISTERED')) return true;
  if (body.error?.status !== 'INVALID_ARGUMENT') return false;
  return details.some((d) => (d.fieldViolations ?? []).some((v) => v.field === 'message.token'));
}

/** A kept access token, or the one call that is fetching it, shared by every sender of a project. */
interface AccessCache {
  access?: { token: string; until: number } | undefined;
  pending?: Promise<string | undefined> | undefined;
}

/**
 * The access tokens of this process, one per service account, so a batch of notices (each makes
 * its sender) reuses the token the batch before fetched. Keyed by a digest, never the key itself.
 */
const accessCaches = new Map<string, AccessCache>();

function cacheOf(config: FcmConfig): AccessCache {
  const id = createHash('sha256')
    .update(`${config.projectId}\n${config.clientEmail}\n${config.privateKey}`)
    .digest('hex');
  let cache = accessCaches.get(id);
  if (cache === undefined) {
    cache = {};
    accessCaches.set(id, cache);
  }
  return cache;
}

/** Forgets every kept access token (tests start each case from none). */
export function resetFcmAccessTokens(): void {
  accessCaches.clear();
}

/**
 * The sender on FCM's HTTP v1 API: an OAuth access token from a service-account assertion signed
 * with `jose` (RS256), kept in memory for the whole process until five minutes before it ends, then
 * the message to one token. Callers that need a token at once share one call to the token service.
 * An answer refused with 401 drops the kept access token, so the next send asks again.
 */
export function fcmSender(config: FcmConfig, deps: FcmDeps = {}): PhoneSender {
  const fetchImpl = deps.fetch ?? ((...args) => fetch(...args));
  const now = deps.now ?? Date.now;
  const cache = cacheOf(config);

  const call = (url: string, init: RequestInit) =>
    fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(FCM_TIMEOUT_MS) });

  async function fetchAccessToken(): Promise<string | undefined> {
    const issuedAt = Math.floor(now() / 1000);
    const key = await importPKCS8(config.privateKey, 'RS256');
    const assertion = await new SignJWT({ scope: FCM_SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(config.clientEmail)
      .setAudience(FCM_TOKEN_URL)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_SECONDS)
      .sign(key);
    const answer = await call(FCM_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    if (!answer.ok) {
      deps.logger?.log('warn', 'notifications.fcm_auth_failed', { status: answer.status });
      return undefined;
    }
    const body = (await answer.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== 'string' || typeof body.expires_in !== 'number') {
      return undefined;
    }
    cache.access = { token: body.access_token, until: now() + body.expires_in * 1000 };
    return cache.access.token;
  }

  function accessToken(): Promise<string | undefined> {
    const kept = cache.access;
    if (kept !== undefined && now() < kept.until - RENEW_BEFORE_MS) {
      return Promise.resolve(kept.token);
    }
    if (cache.pending === undefined) {
      const pending = fetchAccessToken().finally(() => {
        if (cache.pending === pending) cache.pending = undefined;
      });
      cache.pending = pending;
    }
    return cache.pending;
  }

  return {
    async send(token, message) {
      try {
        const bearer = await accessToken();
        if (bearer === undefined) return 'failed';
        const answer = await call(fcmSendUrl(config.projectId), {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: message.title, body: message.body },
              android: { priority: 'high', notification: { channel_id: FCM_ANDROID_CHANNEL } },
              data: message.data,
            },
          }),
        });
        if (answer.ok) return 'ok';
        if (answer.status === 401 && cache.access?.token === bearer) cache.access = undefined;
        const body = (await answer.json().catch(() => ({}))) as FcmError;
        if (tokenGone(answer.status, body)) return 'gone';
        deps.logger?.log('warn', 'notifications.fcm_send_failed', { status: answer.status });
        return 'failed';
      } catch {
        // A time limit or a network failure: this push failed; the notice is in the centre.
        return 'failed';
      }
    },
  };
}

/** The app's phone sender: FCM when its three variables are set, none otherwise. */
export function phoneSender(
  env: Readonly<Record<string, string | undefined>> = process.env,
  deps: FcmDeps = {},
): PhoneSender | undefined {
  const config = fcmConfig(env);
  return config === undefined ? undefined : fcmSender(config, deps);
}

/** A stand-in for tests: records what it would send, answering each token as told. */
export function fakePhoneSender(
  answers: Readonly<Record<string, PhoneOutcome>> = {},
): PhoneSender & {
  sent: { token: string; message: PhoneMessage }[];
} {
  const sent: { token: string; message: PhoneMessage }[] = [];
  return {
    sent,
    send(token, message) {
      sent.push({ token, message });
      return Promise.resolve(answers[token] ?? 'ok');
    },
  };
}
