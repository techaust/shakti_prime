import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/index';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '../../src/testing/index';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5, SECURITY §3.4, the run file
// docs/runs/phase6/vc1-voice-command.md): a spoken request's proposals are filed only by the
// person's own live Command session, read only by that person in a request covering the
// proposal's company (on both pools), and decided only by that person as themselves, once, before
// they expire, through the column grants. The role × company read is in
// role-entity-matrix.test.ts. The suites never clean these tables, so every row here is found by
// this run's own ids.

afterAll(closeDb);

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

async function rows<T = Record<string, unknown>>(principal: Principal, query: SQL): Promise<T[]> {
  return asPrincipal(principal, async ({ tx }) => (await tx.execute(query)) as unknown as T[]);
}

async function readerRows<T = Record<string, unknown>>(
  principal: Principal,
  query: SQL,
): Promise<T[]> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    { reader: true },
  );
}

/** Opens a live session of `person` in `mode` over `entityIds`; answers its voice principal. */
async function session(
  person: Principal,
  mode: 'command' | 'ask' = 'command',
  entityIds: readonly number[] = [1],
): Promise<Principal> {
  const id = newId();
  const [opened] = await rows<{ outcome: string }>(
    person,
    sql`select outcome from app.voice_session_open(${id}::uuid,
          ${`{${entityIds.join(',')}}`}::smallint[], ${mode}::text, false, 30, 20000, 15)`,
  );
  expect(opened?.outcome).toBe('started');
  return { ...person, kind: 'voice_session', voiceSessionId: id, entityIds: [...entityIds] };
}

/** The insert a voice session makes for one reading of a callback in company `entityId`. */
function filing(voice: Principal, id: string, entityId = 1, state = 'proposed', groupId = id): SQL {
  const input = JSON.stringify({
    entityId,
    opportunityId: newId(),
    kind: 'callback',
    dueAt: '2098-06-01T04:30:00.000Z',
  });
  return sql`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type,
                                         input_json, state, expires_at)
             values (${id}, ${entityId}, ${voice.voiceSessionId ?? null}, ${voice.id}, ${groupId},
                     'crm.task.create', ${input}::jsonb, ${state}, now() + interval '1 hour')`;
}

/** A proposal of `person` filed through a fresh live Command session. */
async function filed(person: Principal, entityId = 1): Promise<string> {
  const voice = await session(person, 'command', [entityId]);
  const id = newId();
  await rows(voice, filing(voice, id, entityId));
  return id;
}

interface StoredRow {
  state: string;
  decided_at: Date | null;
  result_id: string | null;
  created_at: Date;
  expires_at: Date;
}

async function stored(id: string): Promise<StoredRow | undefined> {
  const [row] = await asMigrator(
    (m) => m<StoredRow[]>`
      select state, decided_at, result_id, created_at, expires_at from voice_commands where id = ${id}`,
  );
  return row;
}

/** Sets a proposal's time to confirm into the past, as the owner with the guard held. */
async function expire(id: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table voice_commands disable trigger voice_commands_guard`;
      await tx`update voice_commands set created_at = now() - interval '20 minutes',
                                         expires_at = now() - interval '5 minutes' where id = ${id}`;
      await tx`alter table voice_commands enable trigger voice_commands_guard`;
    }),
  );
}

const confirm = (id: string) => sql`
  update voice_commands set state = 'confirmed', decided_at = now(), result_id = ${newId()}
   where id = ${id} returning id`;

describe('voice_commands', () => {
  it('is read only by its person, in a request covering its company, on both pools', async () => {
    const exec = await createTestPrincipal('executive', [1, 2]);
    const id = await filed(exec, 1);
    const read = sql`select id from voice_commands where id = ${id}`;
    expect(await rows(exec, read)).toHaveLength(1);
    expect(await readerRows(exec, read)).toHaveLength(1);
    // Acting in another company, even the person does not read it.
    expect(await rows({ ...exec, entityIds: [2] }, read)).toHaveLength(0);
    // Another Executive of the group, the GM of the same company and a person of another
    // company read none, on either pool.
    for (const other of [
      principalFor('executive', [1, 2]),
      principalFor('general_manager', [1]),
      principalFor('general_manager', [2]),
    ]) {
      expect(await rows(other, read)).toHaveLength(0);
      expect(await readerRows(other, read)).toHaveLength(0);
    }
    const [reporter] = await asMigrator(
      (m) => m<{ ok: boolean }[]>`
        select has_table_privilege('readonly_reporter', 'voice_commands', 'select') as ok`,
    );
    expect(reporter?.ok).toBe(false);
  });

  it('is filed only by a live Command session of the person, as proposed, with its times set', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const voice = await session(exec);
    const id = newId();
    await rows(voice, filing(voice, id));
    const row = await stored(id);
    expect(row).toMatchObject({ state: 'proposed', decided_at: null, result_id: null });
    // Times from the database: filed now, open for the minutes to confirm (not the hour asked).
    const minutes = ((row?.expires_at.getTime() ?? 0) - (row?.created_at.getTime() ?? 0)) / 60_000;
    expect(minutes).toBe(15);
    const [fn] = await asMigrator(
      (m) => m<{ minutes: number }[]>`select app.voice_command_confirm_minutes() as minutes`,
    );
    expect(fn?.minutes).toBe(15);

    // As decided already, or in a company the session does not cover: refused.
    expect(await failure(rows(voice, filing(voice, newId(), 1, 'confirmed')))).toMatch(
      /filed as proposed/,
    );
    expect(await failure(rows({ ...voice, entityIds: [1, 2] }, filing(voice, newId(), 2)))).toMatch(
      /row-level security/,
    );
  });

  it('refuses the person directly, another person’s session, an ended or Ask session and an agent', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const voice = await session(exec);
    // The person at the keyboard has no session in the request.
    expect(
      await failure(rows(exec, filing({ ...exec, voiceSessionId: voice.voiceSessionId }, newId()))),
    ).toMatch(/row-level security/);
    // Another person's request naming this session, as itself or as the session's person.
    const other = await createTestPrincipal('executive', [1]);
    const borrowed: Principal = {
      ...other,
      kind: 'voice_session',
      voiceSessionId: voice.voiceSessionId,
    };
    expect(await failure(rows(borrowed, filing(borrowed, newId())))).toMatch(/row-level security/);
    // An Ask session of the person.
    const ask = await session(exec, 'ask');
    expect(await failure(rows(ask, filing(ask, newId())))).toMatch(/row-level security/);
    // The session ended.
    const ended = await session(exec);
    await asMigrator(
      (m) =>
        m`update voice_sessions set ended_at = now(), minutes = 0 where id = ${ended.voiceSessionId ?? ''}`,
    );
    expect(await failure(rows(ended, filing(ended, newId())))).toMatch(/row-level security/);
    // An agent, whatever it names: no voice session is set for it.
    const agent = principalFor('agent:copilot', [1], { voiceSessionId: newId() });
    expect(await failure(rows(agent, filing(agent, newId())))).toMatch(
      /row-level security|permission denied/,
    );
  });

  it('is decided only by its person as themselves, once, before it expires', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const voice = await session(exec);
    const id = newId();
    await rows(voice, filing(voice, id));
    // Not by the voice session, an agent, another Executive or the person in another company.
    expect(await rows(voice, confirm(id))).toHaveLength(0);
    expect(
      await rows(principalFor('agent:copilot', [1], { id: exec.id }), confirm(id)),
    ).toHaveLength(0);
    expect(await rows(principalFor('executive', [1]), confirm(id))).toHaveLength(0);
    expect(await rows({ ...exec, entityIds: [2] }, confirm(id))).toHaveLength(0);
    expect((await stored(id))?.state).toBe('proposed');
    // The person, as themselves.
    expect(await rows(exec, confirm(id))).toHaveLength(1);
    expect(await stored(id)).toMatchObject({ state: 'confirmed' });
    // Not again, from confirmed or from discarded.
    expect(await failure(rows(exec, confirm(id)))).toMatch(/decided once/);
    const other = await filed(exec);
    await rows(
      exec,
      sql`update voice_commands set state = 'discarded', decided_at = now() where id = ${other}`,
    );
    expect(await failure(rows(exec, confirm(other)))).toMatch(/decided once/);
    // Not after it expired.
    const late = await filed(exec);
    await expire(late);
    expect(await failure(rows(exec, confirm(late)))).toMatch(/expired/);
    expect((await stored(late))?.state).toBe('proposed');
    // A decision with no time, or a confirm naming nothing made, is refused.
    const bare = await filed(exec);
    expect(
      await failure(
        rows(exec, sql`update voice_commands set state = 'discarded' where id = ${bare}`),
      ),
    ).toMatch(/only its decision/);
    expect(
      await failure(
        rows(
          exec,
          sql`update voice_commands set state = 'confirmed', decided_at = now() where id = ${bare}`,
        ),
      ),
    ).toMatch(/voice_commands_decided_check/);
  });

  it('holds one confirmed reading per group, across companies, and locks the group for its person', async () => {
    // One spoken request heard in two companies: a reading in each, one group.
    const exec = await createTestPrincipal('executive', [1, 2]);
    const voice = await session(exec, 'command', [1, 2]);
    const [group, inOne, inTwo] = [newId(), newId(), newId()];
    await rows(voice, filing(voice, inOne, 1, 'proposed', group));
    await rows(voice, filing(voice, inTwo, 2, 'proposed', group));
    const lock = sql`select app.voice_command_group_lock(${group}::uuid) as readings`;
    // The person as themselves counts the whole group, even in a request covering one company.
    for (const entityIds of [[1], [2], [1, 2]]) {
      expect(await rows({ ...exec, entityIds }, lock)).toEqual([{ readings: 2 }]);
    }
    // Their voice session, another Executive and an agent count none; the reader may not call it.
    for (const other of [
      voice,
      principalFor('executive', [1, 2]),
      principalFor('agent:copilot', [1, 2], { id: exec.id }),
    ]) {
      expect(await rows(other, lock)).toEqual([{ readings: 0 }]);
    }
    expect(await failure(readerRows(exec, lock))).toMatch(/permission denied/);
    // Confirmed in one company, the other reading cannot be confirmed from a request narrowed to
    // the other company: the database holds one confirmed reading per group.
    expect(await rows({ ...exec, entityIds: [1] }, confirm(inOne))).toHaveLength(1);
    expect(await failure(rows({ ...exec, entityIds: [2] }, confirm(inTwo)))).toMatch(
      /voice_commands_group_confirmed_idx/,
    );
    expect((await stored(inTwo))?.state).toBe('proposed');
    // Put aside, it may still be.
    await rows(
      { ...exec, entityIds: [2] },
      sql`update voice_commands set state = 'discarded', decided_at = now() where id = ${inTwo}`,
    );
    expect((await stored(inTwo))?.state).toBe('discarded');
  });

  it('grants a decision its own columns only, and no removal', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const id = await filed(exec);
    for (const column of ['input_json', 'expires_at', 'user_id', 'entity_id', 'action_type']) {
      expect(
        await failure(
          rows(
            exec,
            sql`update voice_commands set ${sql.raw(column)} = ${sql.raw(column)} where id = ${id}`,
          ),
        ),
      ).toMatch(/permission denied/);
    }
    expect(await failure(rows(exec, sql`delete from voice_commands where id = ${id}`))).toMatch(
      /permission denied/,
    );
    const [grants] = await asMigrator(
      (m) => m<{ select: boolean; insert: boolean; update: boolean; reader_insert: boolean }[]>`
        select has_table_privilege('app_user', 'voice_commands', 'select') as select,
               has_table_privilege('app_user', 'voice_commands', 'insert') as insert,
               has_table_privilege('app_user', 'voice_commands', 'update') as update,
               has_table_privilege('app_reader', 'voice_commands', 'insert') as reader_insert`,
    );
    expect(grants).toEqual({ select: true, insert: true, update: false, reader_insert: false });
    const columns = await asMigrator(
      (m) => m<{ column_name: string }[]>`
        select column_name from information_schema.column_privileges
         where table_name = 'voice_commands' and grantee = 'app_user' and privilege_type = 'UPDATE'
         order by column_name`,
    );
    expect(columns.map((c) => c.column_name)).toEqual(['decided_at', 'result_id', 'state']);
  });

  it('goes with the lead the anonymisation names, decided or not', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const voice = await session(exec);
    const [kept, gone] = [newId(), newId()];
    await rows(voice, filing(voice, kept));
    await rows(voice, filing(voice, gone));
    const [lead] = await asMigrator(
      (m) => m<{ lead: string }[]>`
        select input_json ->> 'opportunityId' as lead from voice_commands where id = ${gone}`,
    );
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into app.lead_anonymise_scope (tx, subject_id)
                 values (pg_current_xact_id(), ${lead?.lead ?? ''})`;
        await tx`delete from app.lead_anonymise_scope where subject_id = ${lead?.lead ?? ''}`;
      }),
    );
    expect(await stored(gone)).toBeUndefined();
    expect(await stored(kept)).toBeDefined();
  });
});

describe('the VC1 definers in DATABASE §4.1', () => {
  it('are each a row of the definers table, closed to the reader and reporting', async () => {
    const doc = readFileSync(
      fileURLToPath(new URL('../../../../docs/05-database.md', import.meta.url)),
      'utf8',
    );
    const names = [
      'voice_command_session_ok',
      'voice_command_group_lock',
      'voice_commands_guard',
      'drop_anonymised_voice_commands',
    ];
    const defined = await asMigrator(
      (m) => m<{ name: string; definer: boolean; reader: boolean }[]>`
        select p.proname as name, p.prosecdef as definer,
               has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname = any(${names})`,
    );
    expect(defined.map((d) => d.name).sort()).toEqual([...names].sort());
    for (const d of defined) {
      expect({ name: d.name, definer: d.definer, reader: d.reader }).toEqual({
        name: d.name,
        definer: true,
        reader: false,
      });
    }
    for (const name of names) {
      expect({ name, row: doc.includes(`| \`app.${name}(`) }).toEqual({ name, row: true });
    }
  });
});
