import { describe, expect, it } from 'vitest';
import { hostedRuntime, productionConfigProblems } from './deps';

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

// Values shaped like real ones; none of them is a real credential.
const GOOD: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  // Amplify sets the plain hosted marker (new-deployment.md §3.1).
  BOS_HOSTING: 'amplify',
  BOS_ENVIRONMENT: 'production',
  BETTER_AUTH_SECRET: 'a private value of forty characters okay',
  BETTER_AUTH_URL: 'https://shaktiprime.com',
  TURNSTILE_SITE_KEY: '0x4AAAAAAAsitekeyvalue',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAsecretkeyvalue',
  UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'upstash-value',
  MAILER: 'ses',
  SES_FROM: 'no-reply@shakti.example.in',
  SENTRY_DSN: DSN,
  ...BACKUP,
  ...MOBILE_KEYS,
  DATABASE_URL: 'postgres://app_user:value@db.example.in:6543/postgres',
  DATABASE_URL_AUTH: 'postgres://auth_service:value@db.example.in:6543/postgres',
  DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----',
  FILES_BUCKET: 'shakti-prime-production-files',
  FILES_KMS_KEY_ID: 'alias/shakti-prime-production-files',
  DATABASE_URL_OUTBOX: 'postgres://outbox_publisher:value@db.example.in:6543/postgres',
  QSTASH_TOKEN: 'qstash-value',
  QSTASH_CURRENT_SIGNING_KEY: 'qstash-current-value',
  QSTASH_NEXT_SIGNING_KEY: 'qstash-next-value',
};

/** F5: FCM's service account, shaped as Google makes them; the key a stand-in, never a real one. */
const FCM = {
  FCM_PROJECT_ID: 'shakti-field-test',
  FCM_CLIENT_EMAIL: 'fcm-sender@shakti-field-test.iam.gserviceaccount.com',
  FCM_PRIVATE_KEY:
    '-----BEGIN PRIVATE KEY-----\\nc3RhbmQtaW4ga2V5IGZvciB0ZXN0cw==\\n-----END PRIVATE KEY-----\\n',
};

describe('productionConfigProblems (AUDIT M8, M9)', () => {
  it('accepts a complete hosted configuration, under either hosted marker', () => {
    for (const marker of [{}, { BOS_HOSTING: '', AWS_LAMBDA_FUNCTION_NAME: 'shakti-prime-ssr' }]) {
      expect(productionConfigProblems({ ...GOOD, ...marker })).toEqual([]);
    }
  });

  it('refuses every other name of a hosted environment, whatever else is set', () => {
    for (const BOS_ENVIRONMENT of ['dev', 'staging', 'preview', 'trial', 'prod', 'Production']) {
      expect(productionConfigProblems({ ...GOOD, BOS_ENVIRONMENT })).toEqual([
        'BOS_ENVIRONMENT must be production: there is no other hosted one',
      ]);
    }
  });

  it('gives no other name a softer rule: mail to a log, no Sentry, no copies and no field keys', () => {
    for (const BOS_ENVIRONMENT of ['dev', 'staging', 'production']) {
      const problems = productionConfigProblems({
        ...GOOD,
        BOS_ENVIRONMENT,
        MAILER: 'log',
        SENTRY_DSN: '',
        BACKUP_BUCKET: '',
        MOBILE_JWT_PRIVATE_KEY: '',
        MOBILE_JWT_PUBLIC_KEY: '',
      }).join('\n');
      for (const named of ['MAILER=log', 'SENTRY_DSN', 'BACKUP_BUCKET', 'MOBILE_JWT_PRIVATE_KEY']) {
        expect(problems).toContain(named);
      }
    }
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

  it('refuses to start without SES', () => {
    expect(productionConfigProblems({ ...GOOD, MAILER: 'log' })).toEqual([
      'MAILER=log is not a mail provider; production needs ses',
    ]);
  });

  it('refuses to start without a Sentry DSN (OPS-4)', () => {
    for (const SENTRY_DSN of [undefined, '', ' ']) {
      expect(productionConfigProblems({ ...GOOD, SENTRY_DSN })).toEqual([
        'SENTRY_DSN is required in production, or no failure or alert reaches the owner',
      ]);
    }
  });

  it('refuses SES without its sender', () => {
    expect(productionConfigProblems({ ...GOOD, SES_FROM: '' })).toEqual([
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

  it('starts with no login for reports or webhooks and no live calls: each has a way without it', () => {
    const none = { DATABASE_URL_READER: '', DATABASE_URL_WEBHOOKS: '', SUPABASE_URL: '' };
    expect(productionConfigProblems({ ...GOOD, ...none })).toEqual([]);
  });

  it('refuses every address but the one site, however it is written', () => {
    for (const BETTER_AUTH_URL of [
      'https://localhost',
      'https://localhost:3000',
      `https://${['preview', 'shaktiprime.com'].join('.')}`,
      'https://www.shaktiprime.com',
      'https://shaktiprime.com.example.in',
      'https://shaktiprime.com:8443',
      'https://shaktiprime.com/home',
      'http://shaktiprime.com',
      ' https://shaktiprime.com',
      'shaktiprime.com',
    ]) {
      expect(productionConfigProblems({ ...GOOD, BETTER_AUTH_URL })).toEqual([
        'BETTER_AUTH_URL must be https://shaktiprime.com: there is no other hosted site',
      ]);
    }
  });

  it('refuses every test key Cloudflare publishes, with blanks around it too', () => {
    const zeros = (n: number) => '0'.repeat(n);
    for (const TURNSTILE_SITE_KEY of ['1x~AA', '2x~AB', '1x~BB', '2x~BB', '3x~FF', ' 3x~FF ']) {
      expect(
        productionConfigProblems({
          ...GOOD,
          TURNSTILE_SITE_KEY: TURNSTILE_SITE_KEY.replace('~', zeros(20)),
        }),
      ).toEqual(['TURNSTILE_SITE_KEY is a Cloudflare test key, which turns the bot check off']);
    }
    for (const first of ['1', '2', '3']) {
      const TURNSTILE_SECRET_KEY = `${first}x${zeros(31)}AA`;
      expect(productionConfigProblems({ ...GOOD, TURNSTILE_SECRET_KEY })).toHaveLength(1);
    }
  });

  it('refuses a published secret with a blank after it, and blanks in place of a secret', () => {
    for (const secret of ['local-only-secret-change-me-0123456789 ', ` ${'a'.repeat(31)} `]) {
      expect(productionConfigProblems({ ...GOOD, BETTER_AUTH_SECRET: secret })).toEqual([
        'BETTER_AUTH_SECRET must be a private value of at least 32 characters',
      ]);
    }
    expect(productionConfigProblems({ ...GOOD, BETTER_AUTH_SECRET: ' '.repeat(40) })).toEqual([
      'missing BETTER_AUTH_SECRET',
    ]);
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
    'DATABASE_URL',
    'DATABASE_URL_AUTH',
    'DATABASE_URL_OUTBOX',
    'DATABASE_CA_CERT',
    'FILES_BUCKET',
    'FILES_KMS_KEY_ID',
    'QSTASH_TOKEN',
    'QSTASH_CURRENT_SIGNING_KEY',
    'QSTASH_NEXT_SIGNING_KEY',
    'SES_FROM',
    'SENTRY_DSN',
    'BACKUP_BUCKET',
  ])('refuses to start without %s, with blanks and with one letter, and names it', (name) => {
    for (const value of [undefined, '', '   ', 'x']) {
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

  it("refuses to start without the field app's key pair", () => {
    const none = { MOBILE_JWT_PRIVATE_KEY: '', MOBILE_JWT_PUBLIC_KEY: undefined };
    expect(productionConfigProblems({ ...PRODUCTION, ...none })).toEqual([
      'MOBILE_JWT_PRIVATE_KEY and MOBILE_JWT_PUBLIC_KEY must be set in production, or the field app cannot sign in',
    ]);
    // One half alone is named once.
    expect(productionConfigProblems({ ...PRODUCTION, MOBILE_JWT_PUBLIC_KEY: '' })).toEqual([
      'MOBILE_JWT_PRIVATE_KEY and MOBILE_JWT_PUBLIC_KEY are set together or not at all',
    ]);
  });

  it('starts with FCM all set or not at all', () => {
    expect(productionConfigProblems(PRODUCTION)).toEqual([]);
    expect(productionConfigProblems({ ...PRODUCTION, ...FCM })).toEqual([]);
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
      'BOS_ENVIRONMENT must be production: there is no other hosted one',
      'BETTER_AUTH_URL must be https://shaktiprime.com: there is no other hosted site',
    ]);
    expect(productionConfigProblems({ ...env, BETTER_AUTH_URL: GOOD.BETTER_AUTH_URL })).toEqual([
      'BOS_ENVIRONMENT must be production: there is no other hosted one',
    ]);
  });
});
