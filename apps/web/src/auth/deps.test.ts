import { describe, expect, it } from 'vitest';
import { hostedRuntime, productionConfigProblems } from './deps';

// Values shaped like real ones; none of them is a real credential.
const GOOD: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  // Every Amplify environment sets the plain hosted marker (new-deployment.md §3.1).
  BOS_HOSTING: 'amplify',
  BOS_ENVIRONMENT: 'staging',
  BETTER_AUTH_SECRET: 'a private value of forty characters okay',
  BETTER_AUTH_URL: 'https://bos.example.in',
  TURNSTILE_SITE_KEY: '0x4AAAAAAAsitekeyvalue',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAsecretkeyvalue',
  UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'upstash-value',
  MAILER: 'log',
  DATABASE_URL_OUTBOX: 'postgres://outbox_publisher:value@db.example.in:6543/postgres',
  QSTASH_TOKEN: 'qstash-value',
  QSTASH_CURRENT_SIGNING_KEY: 'qstash-current-value',
  QSTASH_NEXT_SIGNING_KEY: 'qstash-next-value',
  WHATSAPP_STOP_KEYS: 'now:a private phrase for the stopped numbers',
};

/** A DSN of the shape Sentry gives, naming no real project. */
const DSN = 'https://publickey@o4501.ingest.us.sentry.io/4502';

/** Production names the bucket of its database copies, whose age the jobs check reads. */
const BACKUP = { BACKUP_BUCKET: 'shakti-prime-production-backups' };

/**
 * F5: production holds the field app's key pair. Shaped as P-256 JWKs (the check reads the shape,
 * not the key); low-entropy stand-ins, never a real key.
 */
const MOBILE_KEYS = {
  MOBILE_JWT_PRIVATE_KEY: JSON.stringify({
    kty: 'EC',
    crv: 'P-256',
    x: 'point-x-of-the-test-pair',
    y: 'point-y-of-the-test-pair',
    d: 'private-part-of-the-test-pair',
  }),
  MOBILE_JWT_PUBLIC_KEY: JSON.stringify({
    kty: 'EC',
    crv: 'P-256',
    x: 'point-x-of-the-test-pair',
    y: 'point-y-of-the-test-pair',
  }),
};

/** F5: FCM's service account, shaped as Google makes them; the key a stand-in, never a real one. */
const FCM = {
  FCM_PROJECT_ID: 'shakti-field-test',
  FCM_CLIENT_EMAIL: 'fcm-sender@shakti-field-test.iam.gserviceaccount.com',
  FCM_PRIVATE_KEY:
    '-----BEGIN PRIVATE KEY-----\\nc3RhbmQtaW4ga2V5IGZvciB0ZXN0cw==\\n-----END PRIVATE KEY-----\\n',
};

describe('productionConfigProblems (AUDIT M8, M9)', () => {
  it('accepts a complete hosted configuration that is not production', () => {
    expect(productionConfigProblems(GOOD)).toEqual([]);
  });

  it('names every missing variable', () => {
    expect(productionConfigProblems({ NODE_ENV: 'production' })[0]).toContain(
      'BOS_ENVIRONMENT, BETTER_AUTH_SECRET, BETTER_AUTH_URL',
    );
  });

  it('refuses to start without the outbox connection and the queue', () => {
    const without = { ...GOOD, DATABASE_URL_OUTBOX: '', QSTASH_NEXT_SIGNING_KEY: '' };
    expect(productionConfigProblems(without)).toEqual([
      'missing DATABASE_URL_OUTBOX, QSTASH_NEXT_SIGNING_KEY',
    ]);
  });

  it.each([
    ['the example-file secret', { BETTER_AUTH_SECRET: 'local-only-secret-change-me-0123456789' }],
    ['the CI secret', { BETTER_AUTH_SECRET: 'ci-only-secret-0123456789abcdef' }],
    ['a short secret', { BETTER_AUTH_SECRET: 'short' }],
    ['a plain http address', { BETTER_AUTH_URL: 'http://bos.example.in' }],
    ['the always-pass Turnstile site key', { TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }],
    [
      'the always-fail Turnstile secret',
      { TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA' },
    ],
    ['a mailer that prints whole messages', { MAILER: 'console' }],
    ['an unknown environment name', { BOS_ENVIRONMENT: 'prod' }],
  ])('refuses %s', (_label, change) => {
    expect(productionConfigProblems({ ...GOOD, ...change })).toHaveLength(1);
  });

  it('accepts the log mailer on dev and staging, under either hosted marker', () => {
    for (const BOS_ENVIRONMENT of ['dev', 'staging']) {
      for (const marker of [
        {},
        { BOS_HOSTING: '', AWS_LAMBDA_FUNCTION_NAME: 'shakti-prime-ssr' },
      ]) {
        expect(productionConfigProblems({ ...GOOD, BOS_ENVIRONMENT, ...marker })).toEqual([]);
      }
    }
  });

  it('refuses production without SES', () => {
    expect(
      productionConfigProblems({
        ...GOOD,
        ...BACKUP,
        ...MOBILE_KEYS,
        BOS_ENVIRONMENT: 'production',
        SENTRY_DSN: DSN,
      }),
    ).toEqual(['MAILER=log is not a mail provider; production needs ses']);
  });

  it('accepts SES from its verified sender, in production and elsewhere', () => {
    const ses = { MAILER: 'ses', SES_FROM: 'no-reply@shakti.example.in' };
    for (const BOS_ENVIRONMENT of ['dev', 'staging', 'production']) {
      expect(
        productionConfigProblems({
          ...GOOD,
          ...ses,
          ...BACKUP,
          ...MOBILE_KEYS,
          BOS_ENVIRONMENT,
          SENTRY_DSN: DSN,
        }),
      ).toEqual([]);
    }
  });

  it('refuses production without a Sentry DSN, and lets dev and staging run without one (OPS-4)', () => {
    const ses = { MAILER: 'ses', SES_FROM: 'no-reply@shakti.example.in' };
    expect(
      productionConfigProblems({
        ...GOOD,
        ...ses,
        ...BACKUP,
        ...MOBILE_KEYS,
        BOS_ENVIRONMENT: 'production',
      }),
    ).toEqual(['SENTRY_DSN is required in production, or no failure or alert reaches the owner']);
    expect(
      productionConfigProblems({
        ...GOOD,
        ...ses,
        ...BACKUP,
        ...MOBILE_KEYS,
        BOS_ENVIRONMENT: 'production',
        SENTRY_DSN: ' ',
      }),
    ).toHaveLength(1);
    for (const BOS_ENVIRONMENT of ['dev', 'staging']) {
      expect(productionConfigProblems({ ...GOOD, BOS_ENVIRONMENT })).toEqual([]);
    }
  });

  it('refuses SES without its sender', () => {
    expect(productionConfigProblems({ ...GOOD, MAILER: 'ses' })).toEqual([
      'MAILER=ses needs SES_FROM',
    ]);
  });

  it('refuses the development key for field encryption', () => {
    expect(
      productionConfigProblems({
        ...GOOD,
        FIELD_ENCRYPTION_KEY: Buffer.from('development key for the configuration test').toString(
          'base64',
        ),
      }),
    ).toEqual(['FIELD_ENCRYPTION_KEY is for development; a hosted environment uses its KMS key']);
  });

  it('refuses the stand-in AI transport', () => {
    expect(productionConfigProblems({ ...GOOD, AI_TRANSPORT: 'fake' })).toEqual([
      'AI_TRANSPORT is for development; a hosted environment calls the AI services',
    ]);
  });

  it('refuses a short Google form key or Exotel inbound secret, and starts with neither (P5)', () => {
    const short = 'a'.repeat(31);
    const long = 'a long webhook secret of at least thirty-two characters';
    expect(productionConfigProblems({ ...GOOD, GOOGLE_LEADFORM_KEY: short })).toEqual([
      'GOOGLE_LEADFORM_KEY must be at least 32 characters when set',
    ]);
    expect(productionConfigProblems({ ...GOOD, EXOTEL_INCOMING_SECRET: short })).toEqual([
      'EXOTEL_INCOMING_SECRET must be at least 32 characters when set',
    ]);
    expect(
      productionConfigProblems({
        ...GOOD,
        GOOGLE_LEADFORM_KEY: long,
        EXOTEL_INCOMING_SECRET: long,
      }),
    ).toEqual([]);
    expect(productionConfigProblems({ ...GOOD, GOOGLE_LEADFORM_KEY: '' })).toEqual([]);
  });

  it('refuses a short WhatsApp button secret, and the local phrase, when one is set', () => {
    expect(
      productionConfigProblems({ ...GOOD, WHATSAPP_BUTTON_SECRET: 'local-whatsapp-button-phrase' }),
    ).toEqual(['WHATSAPP_BUTTON_SECRET must be at least 32 characters when set']);
    expect(productionConfigProblems({ ...GOOD, WHATSAPP_BUTTON_SECRET: 'b'.repeat(40) })).toEqual(
      [],
    );
    expect(productionConfigProblems({ ...GOOD, WHATSAPP_BUTTON_SECRET: '' })).toEqual([]);
  });

  it('refuses a field app version setting it cannot read, and starts with none or readable ones', () => {
    expect(productionConfigProblems({ ...GOOD, FIELD_MIN_APP_VERSION: '1.2' })).toEqual([
      'FIELD_MIN_APP_VERSION must be a version of three numbers, such as 1.2.0, when set',
    ]);
    expect(productionConfigProblems({ ...GOOD, FIELD_LATEST_APP_VERSION: 'v2' })).toEqual([
      'FIELD_LATEST_APP_VERSION must be a version of three numbers, such as 1.2.0, when set',
    ]);
    expect(
      productionConfigProblems({
        ...GOOD,
        FIELD_MIN_APP_VERSION: '1.2.0',
        FIELD_LATEST_APP_VERSION: ' 1.3.0 ',
      }),
    ).toEqual([]);
    expect(productionConfigProblems({ ...GOOD, FIELD_MIN_APP_VERSION: '' })).toEqual([]);
  });

  it('starts without any file storage or key settings', () => {
    const none = { FILES_BUCKET: '', FILES_KMS_KEY_ID: '', AWS_ACCESS_KEY_ID: '' };
    expect(productionConfigProblems({ ...GOOD, ...none })).toEqual([]);
  });
});

describe('productionConfigProblems for production (G1)', () => {
  /** Production as its Amplify environment is set up: SES from the verified sender, and Sentry. */
  const PRODUCTION: NodeJS.ProcessEnv = {
    ...GOOD,
    BOS_ENVIRONMENT: 'production',
    BETTER_AUTH_URL: 'https://shaktiprime.com',
    MAILER: 'ses',
    SES_FROM: 'no-reply@shaktiprime.com',
    SENTRY_DSN: DSN,
    ...BACKUP,
    ...MOBILE_KEYS,
  };

  it('starts with every required value', () => {
    expect(productionConfigProblems(PRODUCTION)).toEqual([]);
  });

  it.each([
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
    'SES_FROM',
    'SENTRY_DSN',
    'BACKUP_BUCKET',
  ])('refuses to start without %s, and names it', (name) => {
    for (const value of [undefined, '']) {
      const problems = productionConfigProblems({ ...PRODUCTION, [name]: value });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(name);
    }
  });
});

describe('productionConfigProblems for the field app (F5)', () => {
  const PRODUCTION: NodeJS.ProcessEnv = {
    ...GOOD,
    BOS_ENVIRONMENT: 'production',
    BETTER_AUTH_URL: 'https://shaktiprime.com',
    MAILER: 'ses',
    SES_FROM: 'no-reply@shaktiprime.com',
    SENTRY_DSN: DSN,
    ...BACKUP,
    ...MOBILE_KEYS,
  };

  it("refuses production without the field app's key pair, and lets dev and staging run without it", () => {
    const none = { MOBILE_JWT_PRIVATE_KEY: '', MOBILE_JWT_PUBLIC_KEY: undefined };
    expect(productionConfigProblems({ ...PRODUCTION, ...none })).toEqual([
      'MOBILE_JWT_PRIVATE_KEY and MOBILE_JWT_PUBLIC_KEY must be set in production, or the field app cannot sign in',
    ]);
    // One half alone is named once, as on every environment.
    expect(productionConfigProblems({ ...PRODUCTION, MOBILE_JWT_PUBLIC_KEY: '' })).toEqual([
      'MOBILE_JWT_PRIVATE_KEY and MOBILE_JWT_PUBLIC_KEY are set together or not at all',
    ]);
    for (const BOS_ENVIRONMENT of ['dev', 'staging']) {
      expect(productionConfigProblems({ ...GOOD, BOS_ENVIRONMENT })).toEqual([]);
      expect(productionConfigProblems({ ...GOOD, ...MOBILE_KEYS, BOS_ENVIRONMENT })).toEqual([]);
    }
  });

  it('starts with FCM all set or not at all, on every environment', () => {
    expect(productionConfigProblems(PRODUCTION)).toEqual([]);
    expect(productionConfigProblems({ ...PRODUCTION, ...FCM })).toEqual([]);
    expect(productionConfigProblems({ ...GOOD, ...FCM })).toEqual([]);
  });

  it('refuses one or two of the FCM variables, and a malformed one, naming no value', () => {
    for (const name of Object.keys(FCM)) {
      expect(productionConfigProblems({ ...PRODUCTION, ...FCM, [name]: '' })).toEqual([
        'FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY are set together or not at all',
      ]);
    }
    const bad = {
      FCM_PROJECT_ID: 'Not A Project',
      FCM_CLIENT_EMAIL: 'someone@example.in',
      FCM_PRIVATE_KEY: 'a key pasted without its lines',
    };
    const problems = productionConfigProblems({ ...PRODUCTION, ...bad });
    expect(problems).toEqual([
      'FCM_PROJECT_ID must be a Firebase project id',
      "FCM_CLIENT_EMAIL must be the service account's address",
      'FCM_PRIVATE_KEY must be a private key in PEM form',
    ]);
    for (const value of Object.values(bad)) {
      expect(problems.join(' ')).not.toContain(value);
    }
  });
});

describe('hostedRuntime', () => {
  it('is false during the build and outside production', () => {
    expect(hostedRuntime({ NODE_ENV: 'production' })).toBe(true);
    expect(hostedRuntime({ NODE_ENV: 'production', NEXT_PHASE: 'phase-production-build' })).toBe(
      false,
    );
    expect(hostedRuntime({ NODE_ENV: 'development' })).toBe(false);
  });

  it('is false only for a local production build that runs on this machine, never on Amplify', () => {
    const local: NodeJS.ProcessEnv = { NODE_ENV: 'production', BOS_ENVIRONMENT: 'local' };
    for (const url of ['http://localhost:3031', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
      expect(hostedRuntime({ ...local, BETTER_AUTH_URL: url })).toBe(false);
    }
    // The marker with any other address, or with none, is a hosted runtime and fails closed.
    for (const url of [
      'https://bos.example.in',
      'http://192.168.1.67:3031',
      'http://localhost.example.in',
      'not a url',
      '',
    ]) {
      expect(hostedRuntime({ ...local, BETTER_AUTH_URL: url })).toBe(true);
    }
    expect(hostedRuntime(local)).toBe(true);
    // Either platform marker, set and not empty, makes the runtime hosted whatever the address.
    const onThisMachine = { ...local, BETTER_AUTH_URL: 'http://localhost:3031' };
    expect(hostedRuntime({ ...onThisMachine, BOS_HOSTING: 'amplify' })).toBe(true);
    expect(hostedRuntime({ ...onThisMachine, BOS_HOSTING: 'anything' })).toBe(true);
    expect(hostedRuntime({ ...onThisMachine, AWS_LAMBDA_FUNCTION_NAME: 'shakti-prime-ssr' })).toBe(
      true,
    );
    // An empty marker is no marker: the local build keeps its marker.
    expect(hostedRuntime({ ...onThisMachine, BOS_HOSTING: '', AWS_LAMBDA_FUNCTION_NAME: '' })).toBe(
      false,
    );
    expect(
      hostedRuntime({
        NODE_ENV: 'production',
        BOS_ENVIRONMENT: 'staging',
        BETTER_AUTH_URL: 'http://localhost:3031',
      }),
    ).toBe(true);
    expect(
      hostedRuntime({
        ...local,
        BOS_ENVIRONMENT: 'Local',
        BETTER_AUTH_URL: 'http://localhost:3031',
      }),
    ).toBe(true);
  });

  it.each([
    ['BOS_HOSTING', { BOS_HOSTING: 'amplify' }],
    ['AWS_LAMBDA_FUNCTION_NAME', { BOS_HOSTING: undefined, AWS_LAMBDA_FUNCTION_NAME: 'ssr' }],
  ])('refuses to start on Amplify with the local marker, under %s', (_name, marker) => {
    const env = {
      ...GOOD,
      BOS_ENVIRONMENT: 'local',
      BETTER_AUTH_URL: 'http://localhost:3031',
      ...marker,
    };
    // Hosted even with its address on this machine, so the marker is not one of the hosted names
    // and the instance refuses to start (beside the address's own problem).
    expect(hostedRuntime(env)).toBe(true);
    expect(productionConfigProblems(env)).toEqual([
      'BOS_ENVIRONMENT must be one of dev, staging, production',
      'BETTER_AUTH_URL must use https',
    ]);
    expect(productionConfigProblems({ ...env, BETTER_AUTH_URL: GOOD.BETTER_AUTH_URL })).toEqual([
      'BOS_ENVIRONMENT must be one of dev, staging, production',
    ]);
  });
});
