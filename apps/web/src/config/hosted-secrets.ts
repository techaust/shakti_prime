/**
 * The hosted runtime's secrets (docs/03-roadmap-appendix/new-deployment.md §3.5, ADR 0023): one
 * AWS Secrets Manager secret per Amplify environment holds every secret value as one JSON object of
 * names and strings, read once when an instance starts, before the configuration check. Amplify's
 * own variables hold only the plain values (§3.6), which stay under its 4 KB limit.
 *
 * Every name of `.env.example` is in exactly one of the three lists below, and a test holds them to
 * it, so a value cannot quietly live in two places or in none.
 */

/**
 * The plain Amplify variables (§3.6): what the browser, the proxy or the build reads, and the
 * switches. The secret may never set one of them.
 */
export const AMPLIFY_VARIABLES = [
  'BOS_ENVIRONMENT',
  'BOS_HOSTING',
  'BOS_SECRETS_ARN',
  // The owner's switch that shuts the site, which the proxy reads (`src/site-shut.ts`).
  'BOS_SITE_SHUT',
  'BETTER_AUTH_URL',
  'MAILER',
  'SES_FROM',
  'NEXT_PUBLIC_SENTRY_DSN',
  'SENTRY_DSN',
  'TURNSTILE_SITE_KEY',
  'VAPID_PUBLIC_KEY',
  'VAPID_SUBJECT',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SCREEN_POP_TRANSPORT',
  // The file and map values `proxy.ts` reads for its Content-Security-Policy. AWS's compute sets
  // `AWS_REGION` itself; without it the app takes Mumbai.
  'FILES_BUCKET',
  'FILES_KMS_KEY_ID',
  'AWS_REGION',
  'SCHEDULE_MAP_TILE_URL',
  'QSTASH_URL',
  'FIELD_MIN_APP_VERSION',
  'FIELD_LATEST_APP_VERSION',
  'WHATSAPP_GRAPH_VERSION',
  // Sarvam's model names and settings.
  'SARVAM_STT_MODEL',
  'SARVAM_STT_MODE',
  'SARVAM_TTS_MODEL',
  'SARVAM_TTS_SPEAKER',
  // The feature switches.
  'KNOWLEDGE_TRANSCRIBE',
  'CALL_TRANSCRIBE',
  'WHATSAPP_MEDIA_RETENTION',
  'WHATSAPP_MEDIA_ORPHAN_SWEEP',
  'EXOTEL_RECORDING_HOSTS',
  'OCR_LANG_PATH',
] as const;

/** Every other value a hosted runtime reads: the secret may set these, and nothing else. */
export const SECRET_VARIABLES = [
  'DATABASE_URL',
  'DATABASE_URL_AUTH',
  'DATABASE_URL_OUTBOX',
  'DATABASE_URL_READER',
  'DATABASE_URL_WEBHOOKS',
  'DATABASE_CA_CERT',
  'BETTER_AUTH_SECRET',
  'TURNSTILE_SECRET_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'BACKUP_BUCKET',
  'ANTHROPIC_API_KEY',
  'VOYAGE_API_KEY',
  'VAPID_PRIVATE_KEY',
  'FCM_PROJECT_ID',
  'FCM_CLIENT_EMAIL',
  'FCM_PRIVATE_KEY',
  'BOS_JWT_CURRENT_KEY',
  'BOS_JWT_NEXT_KEY',
  'MOBILE_JWT_PRIVATE_KEY',
  'MOBILE_JWT_PUBLIC_KEY',
  'EXOTEL_ACCOUNT_SID',
  'EXOTEL_API_KEY',
  'EXOTEL_API_TOKEN',
  'EXOTEL_SUBDOMAIN',
  'EXOTEL_CALLBACK_SECRET',
  'EXOTEL_INCOMING_SECRET',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_BUTTON_SECRET',
  'META_LEADGEN_APP_SECRET',
  'META_LEADGEN_VERIFY_TOKEN',
  'GOOGLE_LEADFORM_KEY',
  'SARVAM_API_KEY',
  'VOICE_SPIKE_MODEL',
  'VOICE_SPIKE_EFFORT',
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
] as const;

/**
 * Names a hosted runtime never reads from its environment, so neither Amplify nor the secret holds
 * them: the commit and Sentry's upload values the release's build reads, the migrations' owner
 * connection and role passwords, and what only this machine, the tests or a spike reads. The
 * migrator's connection in particular never reaches a running instance.
 */
export const BUILD_AND_LOCAL_VARIABLES = [
  'BOS_COMMIT_SHA',
  'SENTRY_AUTH_TOKEN',
  'SENTRY_ORG',
  'SENTRY_PROJECT',
  'DATABASE_URL_MIGRATOR',
  'APP_USER_PASSWORD',
  'AUTH_SERVICE_PASSWORD',
  'OUTBOX_PUBLISHER_PASSWORD',
  'APP_READER_PASSWORD',
  'WEBHOOK_RECEIVER_PASSWORD',
  'ALLOW_REMOTE_TEST_DB',
  'E2E_BASE_URL',
  'AI_TRANSPORT',
  'FIELD_ENCRYPTION_KEY',
  'TALLY_URL',
  'TALLY_CONNECTOR_ID',
  'TALLY_CONNECTOR_KEY',
] as const;

/** How long the read may take, the SDK's own retries included, before the instance refuses. */
export const SECRETS_READ_TIMEOUT_MS = 5_000;

/**
 * Reads the secret named by its full ARN and answers its text (`SecretString`), or undefined when
 * it holds none. Injected, so the tests need no AWS; the hosted one is `readSecretsManager`
 * (`./secrets-manager-read`). It stops when `signal` aborts.
 */
export type SecretRead = (arn: string, signal: AbortSignal) => Promise<string | undefined>;

/** The instance must not start. The message names a cause and at most a key, never a value. */
export class HostedSecretsError extends Error {
  constructor(cause: string) {
    super(`the hosted secrets could not be loaded: ${cause}`);
    this.name = 'HostedSecretsError';
  }
}

const KEY = /^[A-Z][A-Z0-9_]*$/;
const SECRET_ARN =
  /^arn:aws[a-z-]*:secretsmanager:([a-z]{2}(?:-[a-z]+)+-\d):\d{12}:secret:[\w/+=.@-]+$/;

/** Names the secret may never set (§3.5), whatever the lists say. */
const REFUSED_NAMES: ReadonlySet<string> = new Set([
  'BOS_ENVIRONMENT',
  'BOS_HOSTING',
  'BOS_SECRETS_ARN',
  'BOS_COMMIT_SHA',
  ...AMPLIFY_VARIABLES,
]);
const REFUSED_PREFIXES = ['NEXT_', 'NODE_', 'AWS_'] as const;
const ALLOWED: ReadonlySet<string> = new Set(SECRET_VARIABLES);

/** True for a name the secret may never set, by the design's own rule. */
export function refusedSecretName(name: string): boolean {
  return REFUSED_NAMES.has(name) || REFUSED_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/** The region of a Secrets Manager secret's full ARN, or undefined for anything else. */
export function secretRegion(arn: string): string | undefined {
  return SECRET_ARN.exec(arn)?.[1];
}

const isSet = (value: string | undefined): boolean => value !== undefined && value !== '';

async function readWithin(read: SecretRead, arn: string): Promise<string | undefined> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new HostedSecretsError(`no answer within ${String(SECRETS_READ_TIMEOUT_MS)} ms`));
    }, SECRETS_READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(arn, controller.signal), timeout]);
  } catch (error) {
    if (error instanceof HostedSecretsError) throw error;
    // Only the error's kind: an SDK message may quote what it was given.
    const kind = error instanceof Error ? error.name : 'an unknown error';
    throw new HostedSecretsError(`the read failed (${kind})`);
  } finally {
    clearTimeout(timer);
  }
}

/** The secret's text as names and values, checked whole before anything is set. */
function secretValues(text: string | undefined): [string, string][] {
  if (text === undefined) throw new HostedSecretsError('the secret holds no text');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // JSON.parse's own message quotes the text, so it is not passed on.
    throw new HostedSecretsError('the secret is not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HostedSecretsError('the secret is not one object of names and values');
  }
  const values: [string, string][] = [];
  for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!KEY.test(name)) throw new HostedSecretsError('the secret holds a name that is not valid');
    if (typeof value !== 'string') {
      throw new HostedSecretsError(`the value of ${name} is not text`);
    }
    if (refusedSecretName(name) || !ALLOWED.has(name)) {
      throw new HostedSecretsError(`the secret may not set ${name}`);
    }
    values.push([name, value]);
  }
  return values;
}

/**
 * Loads the secret named by `BOS_SECRETS_ARN` into `env` and answers how many values it set. With
 * no ARN nothing is loaded, and the configuration check names what is missing. Fails closed: no
 * answer within 5 seconds, a read that fails, an ARN or a value of the wrong shape, a name the
 * secret may not set, or a secret's name already set in the environment throws
 * `HostedSecretsError`, and nothing is set. No value is ever logged or put in an error.
 *
 * Each value lives in one place (ADR 0023): with the ARN set, a name of `SECRET_VARIABLES` that
 * the environment already holds stops the start before the read, whether or not the secret holds
 * it too, so no secret can sit in Amplify's variables (and in what the release downloads).
 */
export async function loadHostedSecrets(env: NodeJS.ProcessEnv, read: SecretRead): Promise<number> {
  const arn = env.BOS_SECRETS_ARN ?? '';
  if (arn === '') return 0;
  if (secretRegion(arn) === undefined) {
    throw new HostedSecretsError('BOS_SECRETS_ARN is not the full ARN of a secret');
  }
  const outside = SECRET_VARIABLES.filter((name) => isSet(env[name]));
  if (outside.length > 0) {
    throw new HostedSecretsError(
      `the environment holds what only the secret may hold: ${outside.join(', ')}`,
    );
  }
  const values = secretValues(await readWithin(read, arn));
  for (const [name, value] of values) env[name] = value;
  return values.length;
}
