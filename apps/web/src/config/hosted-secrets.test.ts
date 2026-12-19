import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AMPLIFY_VARIABLES,
  BUILD_AND_LOCAL_VARIABLES,
  HostedSecretsError,
  loadHostedSecrets,
  refusedSecretName,
  SECRET_VARIABLES,
  SECRETS_READ_TIMEOUT_MS,
  secretRegion,
  type SecretRead,
} from './hosted-secrets';

// Shaped like a real ARN; no such account or secret exists.
const ARN =
  'arn:aws:secretsmanager:ap-south-1:123456789012:secret:shakti-prime/production/app-AbC123';

/** Values shaped like real ones; none of them is a real credential. */
const SECRET = {
  BETTER_AUTH_SECRET: 'a private value of forty characters okay',
  DATABASE_URL: 'postgres://app_user:private-db-value@db.example.in:6543/postgres',
  QSTASH_TOKEN: 'private-qstash-value',
};

/** A read that answers `text`, and records what it was asked for. */
function answering(text: string | undefined): SecretRead & { calls: string[] } {
  const calls: string[] = [];
  const read = (arn: string): Promise<string | undefined> => {
    calls.push(arn);
    return Promise.resolve(text);
  };
  return Object.assign(read, { calls });
}

const hosted = (more: Partial<NodeJS.ProcessEnv> = {}): NodeJS.ProcessEnv => ({
  NODE_ENV: 'production',
  BOS_HOSTING: 'amplify',
  BOS_SECRETS_ARN: ARN,
  ...more,
});

/** Loads, and answers the error it threw (failing the case when it threw none). */
async function refusal(env: NodeJS.ProcessEnv, read: SecretRead): Promise<HostedSecretsError> {
  const error: unknown = await loadHostedSecrets(env, read).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HostedSecretsError);
  return error as HostedSecretsError;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('loadHostedSecrets', () => {
  it('loads every value of a good secret into the environment, and counts them', async () => {
    const env = hosted({ QSTASH_TOKEN: '' });
    const read = answering(JSON.stringify(SECRET));
    await expect(loadHostedSecrets(env, read)).resolves.toBe(3);
    expect(read.calls).toEqual([ARN]);
    expect(env).toMatchObject(SECRET);
  });

  it('loads nothing, and reads nothing, without BOS_SECRETS_ARN', async () => {
    for (const env of [hosted({ BOS_SECRETS_ARN: undefined }), hosted({ BOS_SECRETS_ARN: '' })]) {
      const read = answering(JSON.stringify(SECRET));
      const before = { ...env };
      await expect(loadHostedSecrets(env, read)).resolves.toBe(0);
      expect(read.calls).toEqual([]);
      expect(env).toEqual(before);
    }
  });

  it('refuses to start when the secret gives no answer within 5 seconds, and stops the read', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const never: SecretRead = (_arn, given) => {
      signal = given;
      return new Promise(() => undefined);
    };
    const env = hosted();
    const loading = refusal(env, never);
    await vi.advanceTimersByTimeAsync(SECRETS_READ_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await loading).message).toContain('no answer within 5000 ms');
    expect(signal?.aborted).toBe(true);
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('refuses to start when the read fails, naming only the kind of failure', async () => {
    class AccessDeniedException extends Error {
      override name = 'AccessDeniedException';
    }
    const failing: SecretRead = () =>
      Promise.reject(new AccessDeniedException(`no access; it holds ${SECRET.QSTASH_TOKEN}`));
    const error = await refusal(hosted(), failing);
    expect(error.message).toBe(
      'the hosted secrets could not be loaded: the read failed (AccessDeniedException)',
    );
    expect(error.message).not.toContain(SECRET.QSTASH_TOKEN);
    expect(error.cause).toBeUndefined();
  });

  it.each([
    ['no text', undefined, 'the secret holds no text'],
    ['text that is not JSON', `{"QSTASH_TOKEN": ${SECRET.QSTASH_TOKEN}}`, 'the secret is not JSON'],
    ['a list', JSON.stringify([SECRET]), 'not one object of names and values'],
    ['a string', JSON.stringify(SECRET.QSTASH_TOKEN), 'not one object of names and values'],
    ['null', 'null', 'not one object of names and values'],
    ['a number value', JSON.stringify({ ...SECRET, FCM_PROJECT_ID: 42 }), 'FCM_PROJECT_ID is not'],
    ['an object value', JSON.stringify({ QSTASH_TOKEN: { v: 'x' } }), 'QSTASH_TOKEN is not text'],
    ['a null value', JSON.stringify({ QSTASH_TOKEN: null }), 'QSTASH_TOKEN is not text'],
    ['a lower-case name', JSON.stringify({ qstash_token: 'x' }), 'a name that is not valid'],
    ['an empty name', JSON.stringify({ '': 'x' }), 'a name that is not valid'],
    ['a prototype name', '{"__proto__": {"QSTASH_TOKEN": "x"}}', 'a name that is not valid'],
  ])('refuses to start on a secret holding %s', async (_label, text, reason) => {
    const env = hosted();
    const error = await refusal(env, answering(text));
    expect(error.message).toContain(reason);
    expect(error.message).not.toContain(SECRET.QSTASH_TOKEN);
    // Nothing is set from a secret that is refused.
    expect(env.QSTASH_TOKEN).toBeUndefined();
    expect(env.BETTER_AUTH_SECRET).toBeUndefined();
  });

  it.each([
    'BOS_ENVIRONMENT',
    'BOS_HOSTING',
    'BOS_SECRETS_ARN',
    'BOS_COMMIT_SHA',
    'NEXT_PUBLIC_SENTRY_DSN',
    'NEXT_RUNTIME',
    'NODE_OPTIONS',
    'NODE_ENV',
    'AWS_REGION',
    'AWS_ACCESS_KEY_ID',
    'BETTER_AUTH_URL',
    'TURNSTILE_SITE_KEY',
    // Not refused by name, and not a secret the app reads: refused all the same.
    'DATABASE_URL_MIGRATOR',
    'FIELD_ENCRYPTION_KEY',
    'LD_PRELOAD',
    'PATH',
  ])('refuses to start on a secret that sets %s, and sets nothing', async (name) => {
    const env = hosted();
    const before = { ...env };
    const error = await refusal(env, answering(JSON.stringify({ ...SECRET, [name]: 'chosen' })));
    expect(error.message).toBe(
      `the hosted secrets could not be loaded: the secret may not set ${name}`,
    );
    expect(env).toEqual(before);
  });

  it('refuses to start on a name that is set in the environment as well, and keeps both apart', async () => {
    const env = hosted({ QSTASH_TOKEN: 'from-amplify' });
    const read = answering(JSON.stringify(SECRET));
    const error = await refusal(env, read);
    expect(error.message).toBe(
      'the hosted secrets could not be loaded: the environment holds what only the secret may hold: QSTASH_TOKEN',
    );
    expect(error.message).not.toContain(SECRET.QSTASH_TOKEN);
    expect(env.QSTASH_TOKEN).toBe('from-amplify');
    expect(env.DATABASE_URL).toBeUndefined();
    expect(read.calls).toEqual([]);
  });

  it('refuses to start on a secret’s name set as a plain variable, though the secret lacks it', async () => {
    const env = hosted({ DATABASE_URL_READER: 'from-amplify', BETTER_AUTH_SECRET: 'pasted-too' });
    const read = answering(JSON.stringify({ QSTASH_TOKEN: SECRET.QSTASH_TOKEN }));
    const error = await refusal(env, read);
    // Names only, never the values, and nothing is read or set.
    expect(error.message).toBe(
      'the hosted secrets could not be loaded: the environment holds what only the secret may hold: DATABASE_URL_READER, BETTER_AUTH_SECRET',
    );
    expect(error.message).not.toMatch(/from-amplify|pasted-too/);
    expect(read.calls).toEqual([]);
    expect(env.QSTASH_TOKEN).toBeUndefined();
  });

  it('takes an empty plain variable of a secret’s name as unset', async () => {
    const env = hosted({ QSTASH_TOKEN: '', DATABASE_URL: '' });
    await expect(loadHostedSecrets(env, answering(JSON.stringify(SECRET)))).resolves.toBe(3);
    expect(env.QSTASH_TOKEN).toBe(SECRET.QSTASH_TOKEN);
  });

  it('reads a secret’s name set in the environment freely without BOS_SECRETS_ARN', async () => {
    const env = hosted({ BOS_SECRETS_ARN: '', QSTASH_TOKEN: 'a local value' });
    await expect(loadHostedSecrets(env, answering(JSON.stringify(SECRET)))).resolves.toBe(0);
    expect(env.QSTASH_TOKEN).toBe('a local value');
  });

  it('refuses to start on a BOS_SECRETS_ARN that is not a secret’s full ARN, before any read', async () => {
    for (const arn of [
      'shakti-prime/production/app',
      'arn:aws:s3:::shakti-prime-production',
      'arn:aws:secretsmanager:ap-south-1:1234:secret:app',
      `${ARN} `,
    ]) {
      const read = answering(JSON.stringify(SECRET));
      const error = await refusal(hosted({ BOS_SECRETS_ARN: arn }), read);
      expect(error.message).toContain('BOS_SECRETS_ARN is not the full ARN of a secret');
      expect(read.calls).toEqual([]);
    }
  });

  it('puts no value in any message it throws', async () => {
    const values = Object.values(SECRET);
    const cases: [NodeJS.ProcessEnv, SecretRead][] = [
      [hosted({ DATABASE_URL: SECRET.DATABASE_URL }), answering(JSON.stringify(SECRET))],
      [hosted(), answering(`${JSON.stringify(SECRET)},`)],
      [hosted(), answering(JSON.stringify({ ...SECRET, AWS_REGION: SECRET.DATABASE_URL }))],
      [hosted(), () => Promise.reject(new Error(SECRET.BETTER_AUTH_SECRET))],
    ];
    for (const [env, read] of cases) {
      const error = await refusal(env, read);
      for (const value of values) {
        expect(error.message).not.toContain(value);
        expect(String(error.stack)).not.toContain(value);
      }
    }
  });
});

describe('secretRegion', () => {
  it('is the region of the ARN itself', () => {
    expect(secretRegion(ARN)).toBe('ap-south-1');
    expect(secretRegion(ARN.replace('ap-south-1', 'us-east-1'))).toBe('us-east-1');
    expect(secretRegion('arn:aws:secretsmanager::123456789012:secret:app')).toBeUndefined();
  });
});

describe('the lists of names', () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const exampleNames = [
    ...readFileSync(`${root}.env.example`, 'utf8').matchAll(/^(?:# )?([A-Z][A-Z0-9_]*)=/gm),
  ].map((m) => String(m[1]));
  const lists = { AMPLIFY_VARIABLES, SECRET_VARIABLES, BUILD_AND_LOCAL_VARIABLES };

  it('reads the names of .env.example', () => {
    expect(exampleNames).toContain('DATABASE_URL');
    expect(exampleNames).toContain('BOS_SECRETS_ARN');
    expect(exampleNames.length).toBeGreaterThan(80);
  });

  it('puts every name of .env.example in exactly one list', () => {
    for (const name of exampleNames) {
      const holders = Object.entries(lists)
        .filter(([, list]) => (list as readonly string[]).includes(name))
        .map(([list]) => list);
      expect({ name, holders }).toEqual({ name, holders: [expect.any(String)] });
    }
  });

  it('names nothing that .env.example does not', () => {
    const notInExample = Object.values(lists)
      .flat()
      .filter((name) => !exampleNames.includes(name));
    expect(notInExample).toEqual([]);
  });

  it('keeps every name the secret may set clear of the design’s refused names', () => {
    expect(SECRET_VARIABLES.filter(refusedSecretName)).toEqual([]);
    expect(SECRET_VARIABLES).toEqual(
      expect.arrayContaining(['BOS_JWT_CURRENT_KEY', 'BOS_JWT_NEXT_KEY']),
    );
    for (const list of Object.values(lists)) {
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('keeps the migrations’ owner connection and this machine’s key out of the secret', () => {
    for (const name of ['DATABASE_URL_MIGRATOR', 'APP_USER_PASSWORD', 'FIELD_ENCRYPTION_KEY']) {
      expect(BUILD_AND_LOCAL_VARIABLES).toContain(name);
    }
  });
});
