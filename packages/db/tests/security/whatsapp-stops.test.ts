import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testPhone,
  whatsappCustomer,
} from '../../src/testing';

/**
 * The numbers that stopped WhatsApp messages and are gone (docs/runs/phase7/fu-stop-kept.md): who may
 * reach the list and what each function answers. What the commands do with them is proved in
 * packages/domain (stop-kept.test.ts).
 */

afterAll(closeDb);

type Who = Awaited<ReturnType<typeof createTestPrincipal>>;
let exec: Who;
let caller: Who;
const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1]);
  caller = await createTestPrincipal('tele_caller_cc', [1]);
});

const TABLES = ['whatsapp_stops', 'whatsapp_stopped_phones', 'app.whatsapp_stop_scope'];
const ROLES = ['app_user', 'app_reader', 'readonly_reporter', 'auth_service', 'outbox_publisher'];
/** A sign of the right shape, of nobody's number. */
const signLike = (letter: string) => letter.repeat(43);

const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause;
    return cause?.code ?? (e as { code?: string }).code;
  }
  return undefined;
};

describe('the list of stopped numbers', () => {
  it('is granted to no role of the app and has no policy; the two in public force row security', async () => {
    const granted = await asMigrator(
      (m) => m<{ t: string; r: string; p: string }[]>`
        select t, r, p from unnest(${TABLES}::text[]) t, unnest(${ROLES}::text[]) r,
               unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES']) p
         where has_table_privilege(r, t, p) or (p <> 'DELETE' and p <> 'TRUNCATE' and has_any_column_privilege(r, t, p))`,
    );
    expect(granted).toEqual([]);
    const [state] = await asMigrator(
      (m) => m<{ forced: number; policies: number }[]>`
        select count(*) filter (where relrowsecurity and relforcerowsecurity)::int as forced,
               (select count(*)::int from pg_policy p where p.polrelid = any (${TABLES}::regclass[])) as policies
          from pg_class where oid = any (${TABLES.slice(0, 2)}::regclass[])`,
    );
    expect(state).toEqual({ forced: 2, policies: 0 });
  });

  it('cannot be read, planned or counted by the widest person, on either pool', async () => {
    for (const table of TABLES) {
      const statements = [
        `select count(*) from ${table}`,
        `explain select * from ${table}`,
        `explain analyze select 1 from ${table} limit 1`,
      ];
      for (const statement of statements) {
        const asked = asPrincipal(exec, ({ tx }) => tx.execute(sql.raw(statement)));
        expect(await codeOf(asked)).toBe('42501');
      }
    }
  });

  it('is reached by these functions alone, each with an empty search path, and none open to all', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; who: string[]; definer: boolean; path: boolean }[]>`
        select p.proname as name, p.prosecdef as definer,
               'search_path=""' = any (p.proconfig) as path,
               array(select r from unnest(${ROLES}::text[]) r
                      where has_function_privilege(r, p.oid, 'execute') order by r) as who
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app'
           and p.prosrc ~ '(public|app)[.]whatsapp_(stops|stopped_phones|stop_scope|stop_keys_known)([^a-z_]|$)'
         order by 1`,
    );
    const callable = ['app_user'];
    expect(rows).toEqual(
      [
        ['keep_whatsapp_stops', [], false],
        ['whatsapp_erased_chat', [], false],
        ['whatsapp_erased_sign', callable, true],
        ['whatsapp_erased_word', callable, true],
        ['whatsapp_lift_stop', [], false],
        ['whatsapp_number_opted_out', [], false],
        ['whatsapp_number_stopped_at', [], false],
        ['whatsapp_stop_keys_known', callable, true],
        ['whatsapp_stop_leaves', [], true],
        ['whatsapp_stops_arrived', callable, true],
      ].map(([name, who, definer]) => ({ name, who, definer, path: true })),
    );
  });
});

/** A phone of the caller's own customer, written in the transaction at hand. */
async function writePhone(
  tx: Parameters<Parameters<typeof asPrincipal>[1]>[0]['tx'],
  contactId: string,
  by: string,
): Promise<string> {
  const id = newId();
  await tx.execute(
    sql`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${id}, ${contactId}, ${`+91${testPhone()}`}, false, ${by})`,
  );
  return id;
}

describe('app.whatsapp_stops_arrived()', () => {
  const signs = (id: string, ...pairs: [string, string][]) => JSON.stringify({ [id]: pairs });
  const arrive = (who: Who, phones: string[], json: string) =>
    asPrincipal(who, ({ tx }) =>
      tx.execute(
        sql`select app.whatsapp_stops_arrived(${`{${phones.join(',')}}`}::uuid[], '{}', ${json}::jsonb)`,
      ),
    );

  it('answers of a number only to the request that wrote it, so nobody can ask about another', async () => {
    const c = await whatsappCustomer(1);
    // Their own customer's phone, written before; somebody else's; one that is not there.
    for (const id of [c.phoneId, newId()]) {
      const json = signs(id, ['local', signLike('A')]);
      expect(await codeOf(arrive(c.owner, [id], json))).toBe('42501');
      expect(await codeOf(arrive(exec, [id], json))).toBe('42501');
    }
  });

  it('is refused to whoever may not write a customer', async () => {
    const reader = await createTestPrincipal('accounts', [1]);
    expect(await codeOf(arrive({ ...reader, permissions: [] }, [], '{}'))).toBe('42501');
  });

  it('stops the write when a number comes without its sign, with a wrong one, or by a lost secret', async () => {
    const c = await whatsappCustomer(1);
    const write = (json: (id: string) => string) =>
      asPrincipal(c.owner, async ({ tx }) => {
        const id = await writePhone(tx, c.contactId, c.owner.id);
        await tx.execute(
          sql`select app.whatsapp_stops_arrived(${`{${id}}`}::uuid[], '{}', ${json(id)}::jsonb)`,
        );
      });
    expect(await codeOf(write(() => '{}'))).toBe('XX000');
    expect(await codeOf(write((id) => signs(id, ['local', 'short'])))).toBe('XX000');
    // The list holds a sign of another secret for as long as this test runs.
    await asMigrator(
      (m) =>
        m`insert into whatsapp_stops (key_id, sign, stopped_on) values ('lost', ${signLike('L')}, '2026-01-05')`,
    );
    try {
      expect(await codeOf(write((id) => signs(id, ['local', signLike('A')])))).toBe('XX000');
      expect(
        await codeOf(write((id) => signs(id, ['local', signLike('A')], ['lost', signLike('B')]))),
      ).toBe(undefined);
    } finally {
      await asMigrator((m) => m`delete from whatsapp_stops where key_id = 'lost'`);
    }
  });
});

describe('the functions that name numbers to sign', () => {
  it('are for whoever may take them away: the platform for its rounds, the handler of the case', async () => {
    const asked = (who: Who, statement: ReturnType<typeof sql>) =>
      codeOf(asPrincipal(who, ({ tx }) => tx.execute(statement)));
    const leads = (entity: number) =>
      sql`select * from app.stale_lead_stops(${entity}::smallint, '{}'::uuid[])`;
    const chats = (entity: number, limit = 10) =>
      sql`select * from app.stale_chat_stops(${entity}::smallint, 24, ${limit}::integer)`;
    const subject = sql`select * from app.privacy_subject_stops(1::smallint, ${newId()}::uuid)`;
    for (const who of [exec, caller]) {
      expect(await asked(who, leads(1))).toBe('42501');
      expect(await asked(who, chats(1))).toBe('42501');
    }
    expect(await asked(workers, leads(2))).toBe('42501');
    expect(await asked(workers, chats(2))).toBe('42501');
    expect(await asked(workers, chats(1, 501))).toBe('22023');
    expect(await asked(workers, leads(1))).toBeUndefined();
    expect(await asked(workers, subject)).toBe('42501');
    expect(await asked(caller, subject)).toBe('42501');
    // The handler, for a case that is none.
    expect(await asked(exec, subject)).toBe('42501');
  });
});

describe('a word of an erased chat', () => {
  it('is the platform’s alone, and only for a chat of the company that lost its number', async () => {
    const at = sql`now()`;
    const say = (who: Who, thread: string) =>
      codeOf(
        asPrincipal(who, ({ tx }) =>
          tx.execute(
            sql`select app.whatsapp_erased_word(${thread}::uuid, '919800000000', true, ${at})`,
          ),
        ),
      );
    const sign = (who: Who, thread: string) =>
      codeOf(
        asPrincipal(who, ({ tx }) =>
          tx.execute(
            sql`select app.whatsapp_erased_sign(${thread}::uuid, ${JSON.stringify([['local', signLike('Z')]])}::jsonb, true, ${at})`,
          ),
        ),
      );
    for (const who of [exec, caller, workers]) {
      expect(await say(who, newId())).toBe('42501');
      expect(await sign(who, newId())).toBe('42501');
    }
  });
});
