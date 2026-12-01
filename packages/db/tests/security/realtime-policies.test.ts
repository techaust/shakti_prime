import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgDialect } from 'drizzle-orm/pg-core';
import type postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { checkRealtimePoliciesReady, spikePolicyCount } from '../../src/ready';
import { asMigrator, closeDb } from '../../src/testing/index';

// SR1-L12: the Realtime channel policies are a migration, a no-op where Supabase's Realtime schema
// is absent, and readiness is down while the spike's send policy exists.
//
// Locally `realtime` and `auth` exist but are owned by `supabase_admin`, hold no `messages` table,
// `realtime.topic()` or `auth.jwt()`, and the migrating role cannot create anything in them. So the
// channel test of the spike (docs/04-architecture-appendix/realtime.md §4) runs the migration's own
// text against stand-in schemas (`realtime` → `sr1_rt`, `auth` → `sr1_auth`, `bos_realtime` →
// `sr1_bos_rt`) inside one transaction that is rolled back. The hosted run of the spike remains the
// proof against Supabase's own Realtime server.

afterAll(closeDb);

const migrations = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');
const file = readdirSync(migrations).find((f) => f.endsWith('_sr1_realtime_policies.sql'));
if (file === undefined) throw new Error('the Realtime policies migration is missing');
const MIGRATION = readFileSync(resolve(migrations, file), 'utf8');

/** The migration's text with every schema it names moved to a stand-in. */
const STAND_IN = MIGRATION.replaceAll('bos_realtime', 'sr1_bos_rt')
  .replaceAll('realtime.', 'sr1_rt.')
  .replaceAll("to_regclass('realtime.messages')", "to_regclass('sr1_rt.messages')")
  .replaceAll('auth.jwt()', 'sr1_auth.jwt()');

class Rollback extends Error {}

/** Runs `fn` as the migrator in a transaction that is always rolled back. */
async function inRolledBack(fn: (tx: postgres.TransactionSql) => Promise<void>): Promise<void> {
  await asMigrator(async (m) => {
    await m
      .begin(async (tx) => {
        await fn(tx);
        throw new Rollback();
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e;
      });
  });
}

/** Supabase's Realtime pieces, reduced to what the policies read. */
async function standIns(tx: postgres.TransactionSql): Promise<void> {
  await tx.unsafe(`
    create schema sr1_rt;
    create schema sr1_auth;
    grant usage on schema sr1_rt, sr1_auth to authenticated;
    create table sr1_rt.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb
    );
    alter table sr1_rt.messages enable row level security;
    grant select, insert on sr1_rt.messages to authenticated;
    grant usage on sequence sr1_rt.messages_id_seq to authenticated;
    create function sr1_rt.topic() returns text language sql stable as
      $$ select nullif(current_setting('realtime.topic', true), '') $$;
    create function sr1_auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    grant execute on function sr1_rt.topic(), sr1_auth.jwt() to authenticated;
  `);
}

const USER_A = '0190a000-0000-7000-8000-00000000000a';
const USER_B = '0190a000-0000-7000-8000-00000000000b';

const claims = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    sub: USER_A,
    aud: 'shakti-realtime',
    role: 'authenticated',
    entity_ids: [1],
    ...overrides,
  });

/** Whether a token with these claims may listen on the topic: one broadcast row is visible. */
async function mayListen(
  tx: postgres.TransactionSql,
  topic: string,
  tokenClaims: string,
): Promise<boolean> {
  await tx`savepoint listen`;
  await tx`insert into sr1_rt.messages (topic, extension) values (${topic}, 'broadcast')`;
  await tx`set local role authenticated`;
  await tx`select set_config('realtime.topic', ${topic}, true), set_config('request.jwt.claims', ${tokenClaims}, true)`;
  const [row] = await tx<{ n: number }[]>`select count(*)::int as n from sr1_rt.messages`;
  await tx`rollback to savepoint listen`;
  return (row?.n ?? 0) > 0;
}

/** Readiness's own question (`spikePolicyCount`), asked of the stand-in schema in `tx`. */
async function spikePolicies(tx: postgres.TransactionSql): Promise<number> {
  const question = new PgDialect().sqlToQuery(spikePolicyCount('sr1_rt'));
  const rows = await tx.unsafe<{ found: number }[]>(
    question.sql,
    question.params as postgres.ParameterOrJSON<never>[],
  );
  return rows[0]?.found ?? 0;
}

/** Readiness's verdict on the stand-in schema in `tx`. */
const standInReadiness = (tx: postgres.TransactionSql) =>
  checkRealtimePoliciesReady(3_000, () => spikePolicies(tx));

describe('the Realtime channel policies migration (SR1-L12)', () => {
  it('did nothing on this database, which has no realtime.messages', async () => {
    const [row] = await asMigrator(
      (m) => m<{ messages: string | null; helpers: string | null }[]>`
        select to_regclass('realtime.messages')::text as messages,
               to_regnamespace('bos_realtime')::text as helpers`,
    );
    expect(row).toEqual({ messages: null, helpers: null });
  });

  it('opens the channels the spike asks for and no other, and drops the spike send policy', async () => {
    await inRolledBack(async (tx) => {
      await standIns(tx);
      // The spike's send policy, left behind on an environment.
      await tx.unsafe(`
        create policy bos_spike_self_send on sr1_rt.messages for insert to authenticated
          with check (true)`);
      expect(await spikePolicies(tx)).toBe(1);
      // Readiness is down while it is there, and ok once the migration has dropped it.
      expect(await standInReadiness(tx)).toBe('down');
      await tx.unsafe(STAND_IN);
      expect(await spikePolicies(tx)).toBe(0);
      expect(await standInReadiness(tx)).toBe('ok');

      const policies = await tx<{ policyname: string; cmd: string; roles: string[] }[]>`
        select policyname, cmd, roles::text[] as roles from pg_policies
         where schemaname = 'sr1_rt' order by policyname`;
      expect(policies).toEqual([
        { policyname: 'bos_entity_channel_listen', cmd: 'SELECT', roles: ['authenticated'] },
        { policyname: 'bos_user_channel_listen', cmd: 'SELECT', roles: ['authenticated'] },
      ]);

      // User A joins their own channel and the queue and board of an entity in the token.
      expect(await mayListen(tx, `user:${USER_A}`, claims())).toBe(true);
      expect(await mayListen(tx, 'entity:1:queue', claims())).toBe(true);
      expect(await mayListen(tx, 'entity:1:board', claims())).toBe(true);
      // User A is refused user B's channel and another entity's queue.
      expect(await mayListen(tx, `user:${USER_B}`, claims())).toBe(false);
      expect(await mayListen(tx, 'entity:2:queue', claims())).toBe(false);
      // A topic only like an entity's names nothing.
      expect(await mayListen(tx, 'entity:1:queue:x', claims())).toBe(false);
      expect(await mayListen(tx, 'entity:01:queue', claims())).toBe(false);
      // A token with another audience (the mobile or voice token) opens no channel.
      for (const other of [claims({ aud: 'shakti-mobile' }), claims({ role: 'anon' })]) {
        expect(await mayListen(tx, `user:${USER_A}`, other)).toBe(false);
        expect(await mayListen(tx, 'entity:1:queue', other)).toBe(false);
      }
      // A token cannot send: there is no insert policy any more.
      await tx`savepoint send`;
      await tx`set local role authenticated`;
      await tx`select set_config('realtime.topic', ${`user:${USER_A}`}, true), set_config('request.jwt.claims', ${claims()}, true)`;
      await expect(
        tx`insert into sr1_rt.messages (topic, extension) values (${`user:${USER_A}`}, 'broadcast')`,
      ).rejects.toThrow(/row-level security/);
      await tx`rollback to savepoint send`;

      // Applying it again (an environment that ran the hand-run file first) changes nothing.
      await tx.unsafe(STAND_IN);
      const again = await tx<{ n: number }[]>`
        select count(*)::int as n from pg_policies where schemaname = 'sr1_rt'`;
      expect(again[0]?.n).toBe(2);
    });
  });
});

describe('readiness of the Realtime channel policies (SR1-L12)', () => {
  it('is ok where the spike send policy is absent', async () => {
    expect(await checkRealtimePoliciesReady()).toBe('ok');
  });

  it("asks Supabase's own schema for the policy the spike makes, by its name", () => {
    const question = new PgDialect().sqlToQuery(spikePolicyCount());
    expect(question.params).toEqual(['realtime']);
    expect(question.sql).toContain("tablename = 'messages'");
    expect(question.sql).toContain("policyname = 'bos_spike_self_send'");
    const spike = readFileSync(
      resolve(
        migrations,
        '..',
        '..',
        '..',
        'docs/04-architecture-appendix/realtime/spike-only-latency.sql',
      ),
      'utf8',
    );
    expect(spike).toContain('create policy bos_spike_self_send\non realtime.messages');
  });
});
