import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AMPLIFY_VARIABLES,
  BUILD_AND_LOCAL_VARIABLES,
  SECRET_VARIABLES,
  type SecretRead,
} from './config/hosted-secrets';
import { readSecretsManager } from './config/secrets-manager-read';
import { onRequestError, register } from './instrumentation';
import { logger } from './log';

// The hosted read reaches AWS; every case here answers for it instead.
vi.mock('./config/secrets-manager-read', () => ({ readSecretsManager: vi.fn() }));

type ErrorRequest = Parameters<typeof onRequestError>[1];
type ErrorContext = Parameters<typeof onRequestError>[2];

const context: ErrorContext = {
  routerKind: 'App Router',
  routePath: '/leads',
  routeType: 'render',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
};

function failedRequest(headers: ErrorRequest['headers']): ErrorRequest {
  return { path: '/leads?page=2', method: 'GET', headers };
}

async function loggedRequestId(headers: ErrorRequest['headers']): Promise<unknown> {
  const log = vi.spyOn(logger, 'log').mockImplementation(() => undefined);
  await onRequestError(new Error('render failed'), failedRequest(headers), context);
  const [, event, fields] = log.mock.calls.at(-1) ?? [];
  expect(event).toBe('request.failed');
  return fields?.requestId;
}

describe('onRequestError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("logs the platform's request id ahead of one the caller chose", async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await expect(
      loggedRequestId({
        'x-amz-cf-id': 'SOX4xwn4XV6Q4rgb7XiVGOHms_BGlTAC4KyHmureZmBNrjGdRLiNIQ==',
        'x-request-id': 'mine',
      }),
    ).resolves.toBe('SOX4xwn4XV6Q4rgb7XiVGOHms_BGlTAC4KyHmureZmBNrjGdRLiNIQ==');
  });

  it("logs a caller's id only when it is safe to write, and never a raw header", async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await expect(loggedRequestId({ 'x-request-id': 'monitor-7' })).resolves.toBe('monitor-7');
    await expect(
      loggedRequestId({ 'x-request-id': 'forged\n{"level":"info"}' }),
    ).resolves.toBeUndefined();
    await expect(loggedRequestId({ 'x-request-id': ['a', 'b'] })).resolves.toBeUndefined();
  });

  it('logs a render the browser left at info level, and every other error at error level', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    const log = vi.spyOn(logger, 'log').mockImplementation(() => undefined);
    const left = new Error('The destination stream closed early.');
    await onRequestError(left, failedRequest({}), context);
    expect(log.mock.calls.at(-1)?.slice(0, 2)).toEqual(['info', 'request.client_left']);
    // Another stream error is the app's.
    await onRequestError(new Error('The stream was closed'), failedRequest({}), context);
    expect(log.mock.calls.at(-1)?.slice(0, 2)).toEqual(['error', 'request.failed']);
  });
});

describe('register', () => {
  // Shaped like real values; none of them is a real credential.
  const ARN =
    'arn:aws:secretsmanager:ap-south-1:123456789012:secret:shakti-prime/production/app-AbC123';
  /** Shaped as the field app's P-256 key; a stand-in, never a real one. */
  const MOBILE_KEY = {
    kty: 'EC',
    crv: 'P-256',
    x: 'point-x-of-the-test',
    y: 'point-y-of-the-test',
  };
  const SECRET = {
    BETTER_AUTH_SECRET: 'a private value of forty characters okay',
    TURNSTILE_SECRET_KEY: '0x4AAAAAAAsecretkeyvalue',
    UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'upstash-private-value',
    DATABASE_URL: 'postgres://app_user:private@db.example.in:6543/postgres',
    DATABASE_URL_AUTH: 'postgres://auth_service:private@db.example.in:6543/postgres',
    DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----',
    DATABASE_URL_OUTBOX: 'postgres://outbox_publisher:private@db.example.in:6543/postgres',
    QSTASH_TOKEN: 'qstash-private-value',
    QSTASH_CURRENT_SIGNING_KEY: 'qstash-current-private-value',
    QSTASH_NEXT_SIGNING_KEY: 'qstash-next-private-value',
    BACKUP_BUCKET: 'shakti-prime-production-backups',
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify({ ...MOBILE_KEY, d: 'private-part-of-the-test' }),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify(MOBILE_KEY),
  };

  /** A hosted instance whose plain variables are set and whose secrets are not. */
  function hostedInstance(read: SecretRead): void {
    for (const name of [...AMPLIFY_VARIABLES, ...SECRET_VARIABLES, ...BUILD_AND_LOCAL_VARIABLES]) {
      vi.stubEnv(name, '');
    }
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BOS_HOSTING', 'amplify');
    vi.stubEnv('BOS_ENVIRONMENT', 'production');
    vi.stubEnv('BOS_SECRETS_ARN', ARN);
    vi.stubEnv('BETTER_AUTH_URL', 'https://shaktiprime.com');
    vi.stubEnv('TURNSTILE_SITE_KEY', '0x4AAAAAAAsitekeyvalue');
    vi.stubEnv('FILES_BUCKET', 'shakti-prime-production-files');
    vi.stubEnv('FILES_KMS_KEY_ID', 'alias/shakti-prime-production-files');
    vi.stubEnv('MAILER', 'ses');
    vi.stubEnv('SES_FROM', 'no-reply@shakti.example.in');
    vi.stubEnv('SENTRY_DSN', 'https://publickey@o4501.ingest.us.sentry.io/4502');
    vi.mocked(readSecretsManager).mockReset().mockImplementation(read);
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('loads the secret on a hosted runtime before the configuration check, and logs only a count', async () => {
    const log = vi.spyOn(logger, 'log').mockImplementation(() => undefined);
    hostedInstance(() => Promise.resolve(JSON.stringify(SECRET)));
    // Without the secret's values the configuration check refuses; with them the instance starts.
    await expect(register()).resolves.toBeUndefined();
    expect(readSecretsManager).toHaveBeenCalledWith(ARN, expect.any(AbortSignal));
    expect(process.env.QSTASH_TOKEN).toBe(SECRET.QSTASH_TOKEN);
    expect(log.mock.calls).toEqual([['info', 'config.secrets_loaded', { count: 14 }]]);
    const written = JSON.stringify(log.mock.calls);
    for (const value of Object.values(SECRET)) expect(written).not.toContain(value);
  });

  it('refuses to start when the secret cannot be read, before the configuration is checked', async () => {
    hostedInstance(() => Promise.reject(new Error('no route to the service')));
    await expect(register()).rejects.toThrow(
      'the hosted secrets could not be loaded: the read failed (Error)',
    );
  });

  it('refuses to start without the secret, naming what is missing and no value', async () => {
    hostedInstance(() => Promise.resolve(JSON.stringify(SECRET)));
    vi.stubEnv('BOS_SECRETS_ARN', '');
    await expect(register()).rejects.toThrow(
      /this deployment cannot start: missing BETTER_AUTH_SECRET/,
    );
    expect(readSecretsManager).not.toHaveBeenCalled();
  });

  it('reads no secret where the runtime is not hosted', async () => {
    hostedInstance(() => Promise.resolve(JSON.stringify(SECRET)));
    vi.stubEnv('NODE_ENV', 'development');
    await expect(register()).resolves.toBeUndefined();
    expect(readSecretsManager).not.toHaveBeenCalled();
    expect(process.env.QSTASH_TOKEN).toBe('');
  });
});
