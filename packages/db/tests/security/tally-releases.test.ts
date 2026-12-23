// TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2): the releases and the
// connectors' update reports on real row security. An Executive reads both and publishes a
// release only through its definer, newer than every release before it and only at the
// repository's GitHub release address; a release is never changed; a live connector reads the
// latest release and writes its own update report through their definers and reads no table;
// nobody else reaches either definer.
import { hasGrant, newId, type Principal, ROLE_KEYS, SYSTEM_MATRIX } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

const SEALED = { v: 1, keyId: 'local', ciphertext: 'current' };
const connector = newId();
const revoked = newId();
/** Every active company: a release serves the whole group (ADR 0016). */
const ALL = [1, 2, 3, 4];
const owner = newId();
const published: string[] = [];
let exec: Principal;

/**
 * Versions newer than any an earlier run published (releases are append-only and must grow): the
 * run's time in seconds as the minor and patch numbers, plus `step`.
 */
const BASE_SECONDS = Math.floor(Date.now() / 1000);
function version(step: number): string {
  const s = BASE_SECONDS + step;
  return `1.${String(Math.floor(s / 1_000_000))}.${String(s % 1_000_000)}`;
}
const url = (v: string) =>
  `https://github.com/techaust/shakti_prime/releases/download/tally-connector-v${v}/shakti-tally-connector.exe`;
const SHA = 'ab'.repeat(32);
const SIGNATURE = Buffer.alloc(64, 7).toString('base64');

function connectorPrincipal(id: string, entityIds: number[]): Principal {
  return {
    id,
    kind: 'system',
    roleKey: 'system:tally_connector',
    entityIds,
    permissions: [...SYSTEM_MATRIX['system:tally_connector']],
  };
}

async function failure(promise: Promise<unknown>): Promise<{ code: string; constraint?: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = (e instanceof Error && e.cause instanceof Error ? e.cause : e) as {
      code?: unknown;
      constraint_name?: unknown;
    };
    return {
      code: typeof cause.code === 'string' ? cause.code : 'unknown',
      ...(typeof cause.constraint_name === 'string' ? { constraint: cause.constraint_name } : {}),
    };
  }
  throw new Error('expected the statement to fail');
}

function run<T = Record<string, unknown>>(
  principal: Principal,
  entityIds: number[],
  query: SQL,
  reader = false,
): Promise<T[]> {
  return withRequestContext(
    principal,
    { entityIds },
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    reader ? { reader: true, readOnly: true } : {},
  );
}

const publish = (v: string, address = url(v), id = newId()): SQL => {
  published.push(id);
  return sql`select app.tally_release_publish(${id}::uuid, ${v}::text, ${address}::text,
                                              ${SHA}::text, ${SIGNATURE}::text)`;
};

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  await asMigrator(async (m) => {
    await m`insert into principals (id, kind, display_name) values (${owner}, 'user', 'tc4 test owner')`;
    for (const [id, name] of [
      [connector, 'tc4 test connector'],
      [revoked, 'tc4 test revoked'],
    ] as const) {
      await m`insert into principals (id, kind, display_name) values (${id}, 'system', ${name})`;
    }
    await m`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
      values (${connector}, 'tc4 test connector', ${m.json(SEALED)}, 'ab12', ${owner})`;
    await m`insert into tally_connectors (id, name, key_sealed, key_hint, revoked_at, revoked_by, created_by)
      values (${revoked}, 'tc4 test revoked', ${m.json(SEALED)}, 'ef56', now(), ${owner}, ${owner})`;
  });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`delete from tally_connector_update_reports where connector_id in (${connector}, ${revoked})`;
    if (published.length > 0) {
      await m`delete from tally_connector_releases where id = any (${published}::uuid[])`;
    }
    await m`delete from tally_connectors where id in (${connector}, ${revoked})`;
    await m`delete from principals where id in (${connector}, ${revoked}, ${owner})`;
  });
  await closeDb();
});

describe('publishing a release', () => {
  it('an Executive in person publishes, newer than every release before it', async () => {
    await run(exec, ALL, publish(version(0)));
    expect(await failure(run(exec, ALL, publish(version(0))))).toEqual({
      code: '23505',
      constraint: 'tally_release_not_newer',
    });
    expect(await failure(run(exec, ALL, publish(version(-1))))).toEqual({
      code: '23505',
      constraint: 'tally_release_not_newer',
    });
    await run(exec, ALL, publish(version(1)));
    const [row] = await asMigrator(
      (m) => m<{ n: number; by: string }[]>`
        select count(*)::int as n, min(published_by::text) as by
          from tally_connector_releases where id = any (${published}::uuid[])`,
    );
    expect(row).toEqual({ n: 2, by: exec.id });
  });

  it('refuses any address but the release on the repository’s GitHub page, and bad values', async () => {
    const v = version(2);
    for (const address of [
      `https://example.com/tally-connector-v${v}/shakti-tally-connector.exe`,
      url(version(3)),
      url(v).replace('https://', 'http://'),
    ]) {
      expect(await failure(run(exec, ALL, publish(v, address)))).toEqual({
        code: '23514',
        constraint: 'tally_connector_releases_url_check',
      });
    }
    expect(
      await failure(
        run(
          exec,
          ALL,
          sql`select app.tally_release_publish(${newId()}::uuid, ${v}::text, ${url(v)}::text,
                                               ${'AB'.repeat(32)}::text, ${SIGNATURE}::text)`,
        ),
      ),
    ).toMatchObject({ code: '23514', constraint: 'tally_connector_releases_sha256_check' });
    expect(await failure(run(exec, ALL, publish('1.2', url('1.2'))))).toMatchObject({
      code: '23514',
    });
  });

  it('refuses everyone else: other roles, agents, the workers and a connector', async () => {
    const others: Principal[] = [
      principalFor('general_manager', ALL),
      principalFor('accounts', ALL),
      principalFor('agent:chief', ALL),
      principalFor('system:workers', ALL),
      connectorPrincipal(connector, ALL),
      // The Executive's grants on an agent.
      { ...principalFor('executive', ALL), kind: 'agent', roleKey: 'agent:chief' },
    ];
    for (const principal of others) {
      expect(await failure(run(principal, ALL, publish(version(4))))).toMatchObject({
        code: '42501',
      });
    }
  });

  it('refuses an Executive acting in one company, and leaves no release', async () => {
    const v = version(4);
    for (const entityIds of [[1], [2], [1, 2, 3]]) {
      expect(await failure(run(exec, entityIds, publish(v)))).toMatchObject({ code: '42501' });
    }
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from tally_connector_releases where version = ${v}`,
    );
    expect(row).toEqual({ n: 0 });
  });

  it('no request role writes a release, or an update report, directly', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_table_privilege('app_user', 'tally_connector_releases', 'INSERT, UPDATE, DELETE') as uw,
             has_table_privilege('app_reader', 'tally_connector_releases', 'INSERT, UPDATE, DELETE') as rw,
             has_table_privilege('app_user', 'tally_connector_update_reports', 'INSERT, UPDATE, DELETE') as ur,
             has_table_privilege('app_reader', 'tally_connector_update_reports', 'INSERT, UPDATE, DELETE') as rr,
             has_any_column_privilege('readonly_reporter', 'tally_connector_releases', 'SELECT') as rep,
             has_any_column_privilege('readonly_reporter', 'tally_connector_update_reports', 'SELECT') as rep2
    `);
    expect(row).toEqual({ uw: false, rw: false, ur: false, rr: false, rep: false, rep2: false });
    expect(
      await failure(
        run(exec, [1], sql`update tally_connector_releases set sha256 = ${SHA} where true`),
      ),
    ).toMatchObject({ code: '42501' });
  });
});

describe('reading the releases', () => {
  it.each(ROLE_KEYS)(
    '%s reads them exactly when it holds admin.integrations.write',
    async (role) => {
      const principal = principalFor(role, [1]);
      const holds = hasGrant(principal.permissions, 'admin.integrations.write', 'all');
      for (const reader of [false, true]) {
        const rows = await run<{ n: number }>(
          principal,
          [1],
          sql`select count(*)::int as n from tally_connector_releases
               where id = any (${`{${published.join(',')}}`}::uuid[])`,
          reader,
        );
        expect(rows[0]?.n).toBe(holds ? 2 : 0);
      }
    },
  );

  it('an Executive whose request names no company reads none', async () => {
    const rows = await run<{ n: number }>(
      principalFor('executive', []),
      [],
      sql`select count(*)::int as n from tally_connector_releases`,
    );
    expect(rows[0]?.n).toBe(0);
  });

  it('a live connector reads the latest release through its definer, and no table', async () => {
    for (const reader of [false, true]) {
      const self = connectorPrincipal(connector, [1]);
      const [latest] = await run<{ version: string; download_url: string }>(
        self,
        [1],
        sql`select version, download_url from app.tally_release_latest()`,
        reader,
      );
      // The highest version, compared number by number: this run's newest unless a later run's
      // is still there, which is newer still.
      expect(latest?.version.startsWith('1.')).toBe(true);
      const [newest] = await asMigrator(
        (m) => m<{ version: string }[]>`
          select version from tally_connector_releases
           order by string_to_array(version, '.')::int[] desc limit 1`,
      );
      expect(latest?.version).toBe(newest?.version);
      expect(latest?.download_url).toBe(url(latest?.version ?? ''));
      const [count] = await run<{ n: number }>(
        self,
        [1],
        sql`select count(*)::int as n from tally_connector_releases`,
        reader,
      );
      expect(count?.n).toBe(0);
    }
  });

  it('nobody but a live connector reads the latest release through the definer', async () => {
    for (const principal of [
      principalFor('executive', [1]),
      principalFor('system:workers', [1]),
      principalFor('agent:chief', [1]),
      connectorPrincipal(revoked, [1]),
      connectorPrincipal(newId(), [1]),
    ]) {
      expect(
        await failure(run(principal, [1], sql`select * from app.tally_release_latest()`)),
      ).toMatchObject({ code: '42501' });
    }
  });
});

describe('a connector’s update report', () => {
  const report = (v: string | null, problem: string | null): SQL =>
    sql`select app.tally_update_report_write(${v}::text, ${problem}::text)`;
  const stored = () =>
    asMigrator(
      (m) => m<{ version: string; problem: string; reported_at: Date }[]>`
        select version, problem, reported_at from tally_connector_update_reports
         where connector_id = ${connector}`,
    );

  it('is written by the connector itself, kept while unchanged, and removed with none', async () => {
    const self = connectorPrincipal(connector, [1]);
    await run(self, [1], report('1.0.1', 'bad_signature'));
    const [first] = await stored();
    expect(first).toMatchObject({ version: '1.0.1', problem: 'bad_signature' });
    await run(self, [1], report('1.0.1', 'bad_signature'));
    const [again] = await stored();
    expect(again?.reported_at).toEqual(first?.reported_at);
    await run(self, [1], report('1.0.2', 'no_heartbeat'));
    expect((await stored())[0]).toMatchObject({ version: '1.0.2', problem: 'no_heartbeat' });
    expect(await failure(run(self, [1], report('1.0.2', 'not_a_problem')))).toMatchObject({
      code: '23514',
    });
    await run(self, [1], report(null, null));
    expect(await stored()).toEqual([]);
  });

  it('an Executive reads it; the connector itself and other roles do not', async () => {
    await run(connectorPrincipal(connector, [1]), [1], report('1.0.3', 'wrong_hash'));
    const count = (principal: Principal) =>
      run<{ n: number }>(
        principal,
        [1],
        sql`select count(*)::int as n from tally_connector_update_reports where connector_id = ${connector}`,
      ).then((rows) => rows[0]?.n);
    expect(await count(exec)).toBe(1);
    expect(await count(connectorPrincipal(connector, [1]))).toBe(0);
    expect(await count(principalFor('accounts', [1]))).toBe(0);
  });

  it('nobody but a live connector writes one', async () => {
    for (const principal of [
      principalFor('executive', [1]),
      principalFor('system:workers', [1]),
      connectorPrincipal(revoked, [1]),
    ]) {
      expect(await failure(run(principal, [1], report('1.0.4', 'too_large')))).toMatchObject({
        code: '42501',
      });
    }
  });
});
