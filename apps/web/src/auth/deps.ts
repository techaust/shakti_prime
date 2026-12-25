import {
  consoleMailer,
  memoryKeyValue,
  recipientOnlyMailer,
  stopKeyProblems,
  type KeyValue,
  type Logger,
  type Mailer,
} from '@shakti/domain';
import { after } from 'next/server';
import { AWS_DEFAULT_REGION } from '../aws-region';
import { onHostedPlatform } from '../hosting';
import { logger } from '../log';
import { sesMailer } from '../mail/ses-mailer';
import { fcmConfigProblems } from '../notifications/fcm';
import { MOBILE_KEY_ENV, mobileKeyProblems } from './mobile-keys';
import { fieldVersionProblems } from './mobile-version';
import { upstashKeyValue } from './upstash-key-value';

/** What the auth module needs from the outside world, injectable for tests. */
export interface AuthDeps {
  keyValue: KeyValue;
  mailer: Mailer;
  /** Used for Turnstile verification; the breached-password check has its own client. */
  fetch: typeof fetch;
  now: () => Date;
  turnstileSecretKey: string;
  /** Where the auth module reports what it cannot handle; the app's redacting logger by default. */
  logger?: Logger;
  /** The hostname a Turnstile answer must come from; unchecked with Cloudflare's test keys. */
  turnstileHostname?: string | undefined;
  /**
   * Keeps work that outlives the answer running (a sign-in details mail past its bound): Next.js's
   * `after()` in a request, so the function is not frozen with it. Unset, the work runs unheld.
   */
  background?: (task: Promise<unknown>) => void;
}

/** Variables a hosted deployment cannot run without (docs/07-security.md §2). */
const PRODUCTION_ENV = [
  'BOS_ENVIRONMENT',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'MAILER',
  'DATABASE_URL_OUTBOX',
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'WHATSAPP_STOP_KEYS',
] as const;

/** Secrets that sit in the repository (the example file, CI, tests) and so protect nothing. */
const PUBLISHED_SECRETS = new Set([
  'local-only-secret-change-me-0123456789',
  'ci-only-secret-0123456789abcdef',
  'test-only-secret-test-only-secret-test-only-secret',
]);
const MIN_SECRET_LENGTH = 32;
/**
 * Which hosted environment this is. The platform's own markers say only that a runtime is hosted,
 * not which environment it serves; this variable does.
 */
const BOS_ENVIRONMENTS = ['dev', 'staging', 'production'] as const;
/** Cloudflare's published Turnstile test keys, which pass or fail every visitor. */
const TURNSTILE_TEST_KEY = /^[123]x0+AA$/;

/**
 * `BOS_ENVIRONMENT=local` marks a production build started on a developer's machine or a CI
 * runner (`next start` for the end-to-end journeys and Lighthouse), which uses the local stores
 * and the console mailer. It counts only with `BETTER_AUTH_URL` on this machine (localhost,
 * 127.0.0.1 or [::1]) and never on a hosted platform (`onHostedPlatform`). Any other production
 * runtime is hosted and fails closed: with the marker, `BOS_ENVIRONMENT` is not one of the three
 * hosted names, so it refuses to start.
 */
const LOCAL_PRODUCTION = 'local';
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

function onThisMachine(url: string | undefined): boolean {
  if (url === undefined || url === '') return false;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * True for a runtime that carries the local marker (`BOS_ENVIRONMENT=local`) with its address on
 * this machine and is not on a hosted platform: the only runtime that may honour a test-only
 * switch, such as the journeys' calling-hours clock (`src/test-clock.ts`). A development server
 * without the marker is not one.
 */
export function localRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    !onHostedPlatform(env) &&
    env.BOS_ENVIRONMENT === LOCAL_PRODUCTION &&
    onThisMachine(env.BETTER_AUTH_URL)
  );
}

/** True at runtime of a hosted deployment; false locally, in tests and during `next build`. */
export function hostedRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== 'production' || env.NEXT_PHASE === 'phase-production-build') return false;
  return !localRuntime(env);
}

/** The problems that stop a hosted deployment from starting; empty when it may start. */
export function productionConfigProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const problems: string[] = [];
  const missing = PRODUCTION_ENV.filter((name) => env[name] === undefined || env[name] === '');
  if (missing.length > 0) problems.push(`missing ${missing.join(', ')}`);

  const secret = env.BETTER_AUTH_SECRET ?? '';
  if (secret !== '' && (secret.length < MIN_SECRET_LENGTH || PUBLISHED_SECRETS.has(secret))) {
    problems.push(
      `BETTER_AUTH_SECRET must be a private value of at least ${String(MIN_SECRET_LENGTH)} characters`,
    );
  }
  const environment = env.BOS_ENVIRONMENT ?? '';
  if (environment !== '' && !(BOS_ENVIRONMENTS as readonly string[]).includes(environment)) {
    problems.push(`BOS_ENVIRONMENT must be one of ${BOS_ENVIRONMENTS.join(', ')}`);
  }
  const url = env.BETTER_AUTH_URL ?? '';
  if (url !== '' && !url.startsWith('https://')) problems.push('BETTER_AUTH_URL must use https');
  for (const name of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const) {
    if (TURNSTILE_TEST_KEY.test(env[name] ?? '')) {
      problems.push(`${name} is a Cloudflare test key, which turns the bot check off`);
    }
  }

  // Mail goes through SES (`MAILER=ses`, from the verified `SES_FROM`). A hosted environment other
  // than production may instead log that a message went out, never the message: a set-password
  // link in a log opens the account (AUDIT M9). Production sends through SES only.
  const mailer = env.MAILER ?? '';
  if (mailer === 'ses') {
    if ((env.SES_FROM ?? '') === '') problems.push('MAILER=ses needs SES_FROM');
  } else if (environment === 'production') {
    if (mailer !== '')
      problems.push(`MAILER=${mailer} is not a mail provider; production needs ses`);
  } else if (mailer !== '' && mailer !== 'log') {
    problems.push('MAILER must be "ses" or "log" on a hosted environment');
  }
  // Production reports its failures and alerts to the owner through Sentry; without a DSN no
  // alert is ever sent (audit 2026-10, OPS-4). Dev and staging may run without one.
  if (environment === 'production' && (env.SENTRY_DSN ?? '').trim() === '') {
    problems.push('SENTRY_DSN is required in production, or no failure or alert reaches the owner');
  }
  // The hourly jobs check reads the age of production's newest database copy there; without it no
  // one is told when the copies stop (docs/05-database.md §10).
  if (environment === 'production' && (env.BACKUP_BUCKET ?? '').trim() === '') {
    problems.push(
      'BACKUP_BUCKET is required in production, or no one is told when the copies stop',
    );
  }
  // The development master key for field encryption never protects hosted data; KMS does.
  if ((env.FIELD_ENCRYPTION_KEY ?? '') !== '') {
    problems.push('FIELD_ENCRYPTION_KEY is for development; a hosted environment uses its KMS key');
  }
  // The two webhook secrets a caller sends as they are (Google's form key, Exotel's inbound path
  // segment) are compared directly, so a short one could be guessed (phase 2 design §5.1). Unset,
  // the route is off.
  for (const name of ['GOOGLE_LEADFORM_KEY', 'EXOTEL_INCOMING_SECRET'] as const) {
    const value = env[name] ?? '';
    if (value !== '' && value.length < MIN_SECRET_LENGTH) {
      problems.push(`${name} must be at least ${String(MIN_SECRET_LENGTH)} characters when set`);
    }
  }
  // The secret of a WhatsApp quote's Accept button (phase 2 design §7.1): a short one could be
  // guessed and would let anyone make a button that accepts a quote. Unset, no quote goes by
  // WhatsApp.
  const buttonSecret = env.WHATSAPP_BUTTON_SECRET ?? '';
  if (buttonSecret !== '' && buttonSecret.length < MIN_SECRET_LENGTH) {
    problems.push(
      `WHATSAPP_BUTTON_SECRET must be at least ${String(MIN_SECRET_LENGTH)} characters when set`,
    );
  }
  // The secrets a stopped number is remembered by once it is erased (docs/07-security.md §5): each
  // private and long, since a mobile number is easily guessed.
  problems.push(...stopKeyProblems(env.WHATSAPP_STOP_KEYS));
  // The field app's key pair (F1): when set, both halves of one P-256 key. F5: required in
  // production, where the app is rolled out; dev and staging may run without it (the mobile
  // routes then answer unavailable).
  problems.push(...mobileKeyProblems(env));
  // One half alone is already named by mobileKeyProblems(); production refuses neither.
  const keyNames = [MOBILE_KEY_ENV.private, MOBILE_KEY_ENV.public];
  if (environment === 'production' && keyNames.every((name) => (env[name] ?? '').trim() === '')) {
    problems.push(
      `${keyNames.join(' and ')} must be set in production, or the field app cannot sign in`,
    );
  }
  // F5: the field app's push through FCM, all three variables or none (none: phones get no push
  // until the final phase's Firebase project); the key a PEM private key. No message names a value.
  problems.push(...fcmConfigProblems(env));
  // The field app's minimum and newest versions: unset, the workshop default applies; set, each
  // must be readable, so a minimum meant to stop old apps is never silently ignored.
  problems.push(...fieldVersionProblems(env));
  // The fake AI transport stands in for the vendors on a developer's machine and in the journeys.
  if ((env.AI_TRANSPORT ?? '') !== '') {
    problems.push('AI_TRANSPORT is for development; a hosted environment calls the AI services');
  }
  return problems;
}

/**
 * A hosted deployment fails to start rather than degrade: lockouts and the principal cache must
 * be shared across function instances, the bot check must be real, and a set-password link must
 * never be printed to a log. Called from `instrumentation.ts` at start and again before first use.
 */
export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env): void {
  const problems = productionConfigProblems(env);
  if (problems.length > 0) {
    throw new Error(`this deployment cannot start: ${problems.join('; ')}`);
  }
}

/** Upstash Redis when configured, otherwise the in-memory store (local development and CI). */
function upstashOrMemoryKeyValue(): KeyValue {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url === undefined || url === '' || token === undefined || token === '') {
    return memoryKeyValue();
  }
  return upstashKeyValue({ url, token });
}

function hostnameOf(url: string | undefined): string | undefined {
  if (url === undefined || url === '') return undefined;
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/**
 * SES on a hosted runtime that names it; otherwise a hosted runtime logs the recipient only, and a
 * developer's machine prints whole messages, so an invite or reset link can be followed there.
 */
function hostedMailer(hosted: boolean, env: NodeJS.ProcessEnv = process.env): Mailer {
  if (!hosted) return consoleMailer();
  if (env.MAILER === 'ses' && (env.SES_FROM ?? '') !== '') {
    const region = (env.AWS_REGION ?? '') === '' ? AWS_DEFAULT_REGION : String(env.AWS_REGION);
    return sesMailer({ from: String(env.SES_FROM), region });
  }
  return recipientOnlyMailer();
}

/** `after()` for work begun in a request; outside one (a script) the process outlives it. */
function keepAfterAnswer(task: Promise<unknown>): void {
  try {
    after(() => task);
  } catch {
    // Outside a request: nothing freezes the process before the task ends.
  }
}

let deps: AuthDeps | undefined;

export function defaultAuthDeps(): AuthDeps {
  const hosted = hostedRuntime();
  if (deps === undefined && hosted) assertProductionConfig();
  deps ??= {
    keyValue: upstashOrMemoryKeyValue(),
    mailer: hostedMailer(hosted),
    fetch: (...args) => fetch(...args),
    now: () => new Date(),
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY ?? '',
    logger,
    turnstileHostname: hostnameOf(process.env.BETTER_AUTH_URL),
    background: keepAfterAnswer,
  };
  return deps;
}
