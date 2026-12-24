import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertNamed, assertOwnShell, cleanStartTarget } from './address';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const [refA, refB] = ['a'.repeat(20), 'b'.repeat(20)];
const pooler = (login: string, ref: string, rest = ':5432/postgres') =>
  `postgresql://${login}.${ref}:made-up@aws-0-ap-south-1.pooler.supabase.com${rest}`;
const local = {
  DATABASE_URL_MIGRATOR: 'postgres://postgres:made-up@localhost:54399/bench',
  CLEAN_START_LOCAL_SITE: 'http://localhost:3999',
  CLEAN_START_LOCAL_COPIES: '/tmp/copies',
};
const codeOf = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return (error as { code?: unknown }).code;
  }
  return undefined;
};

describe('cleanStartTarget', () => {
  it("takes the owner's address of a hosted project, whose site is always the group's own", () => {
    const target = cleanStartTarget({ DATABASE_URL_MIGRATOR: pooler('postgres', refA) });
    expect(target).toMatchObject({ kind: 'hosted', site: 'https://shaktiprime.com' });
    assertNamed(target, ` ${refA}\n`);
    expect(codeOf(() => { assertNamed(target, refB); })).toBe('project-differs');
  });

  it('takes a database, a site and copies of this machine', () => {
    const target = cleanStartTarget(local);
    expect(target).toMatchObject({ kind: 'local', site: 'http://localhost:3999' });
    assertNamed(target, '127.0.0.1:54399/bench');
  });

  it('refuses every other form of a hosted address', () => {
    for (const address of [
      pooler('postgres', refA, ':6543/postgres'),
      pooler('postgres', refA, '/postgres'),
      pooler('postgres', refA, ':5432/other'),
      pooler('postgres', refA, ':5432/postgres?sslmode=disable'),
      pooler('app_user', refA),
      pooler('postgres', 'a'.repeat(19)),
      `postgresql://postgres.${refA}:made-up@aws-0-ap-south-1.pooler.supabase.com.example.com:5432/postgres`,
      `postgresql://postgres.${refA}:made-up@localhost@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`,
      'postgres://postgres:made-up@localhost/bench',
      'postgres://localhost:54399/bench',
      'postgres://postgres:made-up@localhost:54399/bench?host=example.com',
      'https://localhost:54399/bench',
    ]) {
      expect([address, codeOf(() => cleanStartTarget({ DATABASE_URL_MIGRATOR: address }))]).toEqual([
        address,
        'address-unreadable',
      ]);
    }
  });

  it('refuses a local site or copies left over beside a hosted database, and one missing beside a local one', () => {
    const url = { DATABASE_URL_MIGRATOR: pooler('postgres', refA) };
    for (const env of [
      { ...url, CLEAN_START_LOCAL_SITE: 'http://localhost:3999' },
      { ...url, CLEAN_START_LOCAL_COPIES: '/tmp/copies' },
      { ...url, DATABASE_URL_READER: 'postgres://app_reader:made-up@127.0.0.1:54399/bench' },
      { ...local, CLEAN_START_LOCAL_SITE: '' },
      { ...local, CLEAN_START_LOCAL_SITE: 'http://localhost.example.com' },
      { ...local, CLEAN_START_LOCAL_COPIES: '' },
      { ...local, DATABASE_URL: pooler('app_user', refA) },
    ]) {
      expect(codeOf(() => cleanStartTarget(env))).toBe('address-mixed');
    }
  });

  it('compares what is typed with every address there is', () => {
    const target = cleanStartTarget({
      DATABASE_URL_MIGRATOR: pooler('postgres', refA),
      DATABASE_URL: pooler('app_user', refA, ':6543/postgres'),
      DATABASE_URL_WEBHOOKS: pooler('webhook_receiver', refB, ':6543/postgres'),
    });
    expect(codeOf(() => { assertNamed(target, refA); })).toBe('project-differs');
    expect(codeOf(() => { assertNamed(target, refB); })).toBe('project-differs');
    expect(codeOf(() => { assertNamed(target, ''); })).toBe('project-not-typed');
  });
});

describe('assertOwnShell', () => {
  it('refuses the example file copied whole, and each setting a hosted environment must have', () => {
    const example = Object.fromEntries(
      readFileSync(join(root, '.env.example'), 'utf8')
        .split('\n')
        .filter((line) => /^[A-Z]/.test(line))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    );
    expect(Object.keys(example).length).toBeGreaterThan(30);
    expect(codeOf(() => { assertOwnShell(example); })).toBe('app-settings');
    for (const name of ['BETTER_AUTH_URL', 'BOS_HOSTING', 'TURNSTILE_SECRET_KEY', 'MAILER']) {
      expect(codeOf(() => { assertOwnShell({ [name]: 'x' }); })).toBe('app-settings');
    }
    expect(codeOf(() => { assertOwnShell({ BOS_ENVIRONMENT: 'production' }); })).toBe(
      'environment-named',
    );
    expect(codeOf(() => { assertOwnShell({ NODE_TLS_REJECT_UNAUTHORIZED: '0' }); })).toBe(
      'app-settings',
    );
    expect(codeOf(() => { assertOwnShell({ ...local, PATH: '/bin', BOS_ENVIRONMENT: '' }); })).toBe(
      undefined,
    );
  });
});
