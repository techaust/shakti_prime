import {
  consoleMailer,
  memoryKeyValue,
  recipientOnlyMailer,
  type KeyValue,
  type Logger,
  type Mailer,
} from '@shakti/domain';
import { after } from 'next/server';
import { AWS_DEFAULT_REGION } from '../aws-region';
import { onHostedPlatform, SITE_ORIGIN } from '../hosting';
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

/**
 * Variables a hosted deployment cannot run without (docs/07-security.md §2). What has a sentence of
 * its own below, because more than its absence can be wrong, is not repeated here. Left out on
 * purpose: `DATABASE_URL_READER`, `DATABASE_URL_WEBHOOKS` and the Supabase address, without which
 * the app reads on its own login, keeps the webhook routes shut and asks for new calls by itself.
 */
const PRODUCTION_ENV = [
  'BOS_ENVIRONMENT',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'MAILER',
  'DATABASE_URL',
  'DATABASE_URL_AUTH',
  'DATABASE_URL_OUTBOX',
  // Every pool refuses a hosted database it cannot check against its certificate.
  'DATABASE_CA_CERT',
  // The customers' documents, and the key that seals them and the bank details.
  'FILES_BUCKET',
  'FILES_KMS_KEY_ID',
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
] as const;

/** Secrets that sit in the repository (the example file, CI, tests) and so protect nothing. */
const PUBLISHED_SECRETS = new Set([
  'local-only-secret-change-me-0123456789',
  'ci-only-secret-0123456789abcdef',
  'test-only-secret-test-only-secret-test-only-secret',
]);
const MIN_SECRET_LENGTH = 32;
/** No real value of a required variable is shorter: one that is, is a slip of the hand. */
const MIN_VALUE_LENGTH = 8;
/**
 * The one hosted environment there is (DECISIONS, 20-12-2026). A hosted runtime under any other name
 * refuses to start, so nothing softer than production's rules can be reached on a hosted site.
 */
const HOSTED_ENVIRONMENT = 'production';
/** Cloudflare's published Turnstile test keys, which pass, fail or ask every visitor. */
const TURNSTILE_TEST_KEY = /^[123]x0+[ABF]{2}$/;

/**
 * `BOS_ENVIRONMENT=local` marks a production build started on a developer's machine or a CI
 * runner (`next start` for the end-to-end journeys and Lighthouse), which uses the local stores
 * and the console mailer. It counts only with `BETTER_AUTH_URL` on this machine (localhost,
 * 127.0.0.1 or [::1]) and never on a hosted platform (`onHostedPlatform`). Any other production
 * runtime is hosted and fails closed: with the marker, `BOS_ENVIRONMENT` is not `production`, so
 * it refuses to start.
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
  // Blanks alone are no value, and blanks around one do not make it longer or another.
  const given = (name: string) => (env[name] ?? '').trim();
  const missing = PRODUCTION_ENV.filter((name) => given(name) === '');
  if (missing.length > 0) problems.push(`missing ${missing.join(', ')}`);
  // `MAILER` and the name of the environment are held to their one value below.
  const cut = [...PRODUCTION_ENV, 'SES_FROM', 'SENTRY_DSN', 'BACKUP_BUCKET'].filter(
    (name) =>
      !['MAILER', 'BOS_ENVIRONMENT', 'BETTER_AUTH_URL', 'BETTER_AUTH_SECRET'].includes(name) &&
      given(name) !== '' &&
      given(name).length < MIN_VALUE_LENGTH,
  );
  if (cut.length > 0) problems.push(`too short to be a real value: ${cut.join(', ')}`);

  const secret = given('BETTER_AUTH_SECRET');
  if (secret !== '' && (secret.length < MIN_SECRET_LENGTH || PUBLISHED_SECRETS.has(secret))) {
    problems.push(
      `BETTER_AUTH_SECRET must be a private value of at least ${String(MIN_SECRET_LENGTH)} characters`,
    );
  }
  const environment = env.BOS_ENVIRONMENT ?? '';
  if (environment.trim() !== '' && environment !== HOSTED_ENVIRONMENT) {
    problems.push(`BOS_ENVIRONMENT must be ${HOSTED_ENVIRONMENT}: there is no other hosted one`);
  }
  // Links in mails, the sign-in cookies' site and the field app's tokens all come from it.
  if (given('BETTER_AUTH_URL') !== '' && env.BETTER_AUTH_URL !== SITE_ORIGIN) {
    problems.push(`BETTER_AUTH_URL must be ${SITE_ORIGIN}: there is no other hosted site`);
  }
  for (const name of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const) {
    if (TURNSTILE_TEST_KEY.test(given(name))) {
      problems.push(`${name} is a Cloudflare test key, which turns the bot check off`);
    }
  }

  // Mail goes through SES alone (`MAILER=ses`, from the verified `SES_FROM`): a set-password link
  // in a log opens the account (AUDIT M9).
  const mailer = env.MAILER ?? '';
  if (mailer === 'ses') {
    if (given('SES_FROM') === '') problems.push('MAILER=ses needs SES_FROM');
  } else if (mailer.trim() !== '') {
    problems.push(`MAILER=${mailer} is not a mail provider; production needs ses`);
  }
  // Production reports its failures and alerts to the owner through Sentry; without a DSN no
  // alert is ever sent (audit 2026-10, OPS-4).
  if (given('SENTRY_DSN') === '') {
    problems.push('SENTRY_DSN is required in production, or no failure or alert reaches the owner');
  }
  // The hourly jobs check reads the age of production's newest database copy there; without it no
  // one is told when the copies stop (docs/05-database.md §10).
  if (given('BACKUP_BUCKET') === '') {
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
    const value = given(name);
    if (value !== '' && value.length < MIN_SECRET_LENGTH) {
      problems.push(`${name} must be at least ${String(MIN_SECRET_LENGTH)} characters when set`);
    }
  }
  // The secret of a WhatsApp quote's Accept button (phase 2 design §7.1): a short one could be
  // guessed and would let anyone make a button that accepts a quote. Unset, no quote goes by
  // WhatsApp.
  const buttonSecret = given('WHATSAPP_BUTTON_SECRET');
  if (buttonSecret !== '' && buttonSecret.length < MIN_SECRET_LENGTH) {
    problems.push(
      `WHATSAPP_BUTTON_SECRET must be at least ${String(MIN_SECRET_LENGTH)} characters when set`,
    );
  }
  // The field app's key pair (F1): both halves of one P-256 key, required where the app is rolled
  // out (F5).
  problems.push(...mobileKeyProblems(env));
  // One half alone is already named by mobileKeyProblems(); production refuses neither.
  const keyNames = [MOBILE_KEY_ENV.private, MOBILE_KEY_ENV.public];
  if (keyNames.every((name) => given(name) === '')) {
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
