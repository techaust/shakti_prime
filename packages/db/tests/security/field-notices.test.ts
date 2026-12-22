import { newId, NOTICE_TYPES } from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  closeDb,
  createTestUser,
  withoutContext,
  type TestUser,
} from '../../src/testing/index';

// F5 (docs/runs/phase4/f5-uploads-push.md point 6): the notify worker's definers for the four
// phone kinds and the phones' tokens, callable by the request role alone and each checking the
// notify sender inside (the domain suite `field-notices.test.ts` proves the refusals); a phone's
// token read by neither request pool; a token cleared whenever a phone is signed out; and the two
// type checks carrying every kind of notice.

const DEFINERS = [
  'app.notice_phone_targets(smallint, uuid[])',
  'app.forget_phone_push_tokens(smallint, text[])',
  'app.notice_visit_people(smallint, uuid)',
  'app.notice_qc_submitter(smallint, uuid)',
  'app.notice_dispatch_project_people(smallint, uuid)',
];

let engineer: TestUser;

beforeAll(async () => {
  engineer = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
});

afterAll(async () => {
  await asMigrator((m) => m`delete from mobile_devices where user_id = ${engineer.id}`);
  await closeDb();
});

describe('the F5 notice definers', () => {
  it.each(DEFINERS)(
    '%s runs as its owner with no search path, for the request role only',
    async (fn) => {
      const [row] = await withoutContext(sql`
      select p.prosecdef as definer,
             p.proconfig as config,
             has_function_privilege('app_user', ${fn}, 'execute') as app,
             has_function_privilege('app_reader', ${fn}, 'execute') as reader,
             has_function_privilege('auth_service', ${fn}, 'execute') as auth,
             has_function_privilege('outbox_publisher', ${fn}, 'execute') as outbox,
             has_function_privilege('readonly_reporter', ${fn}, 'execute') as reporter,
             has_function_privilege('public', ${fn}, 'execute') as pub
        from pg_proc p where p.oid = ${fn}::regprocedure`);
      expect(row).toEqual({
        definer: true,
        config: ['search_path=""'],
        app: true,
        reader: false,
        auth: false,
        outbox: false,
        reporter: false,
        pub: false,
      });
    },
  );

  it('each checks the notify sender before it reads anything', async () => {
    const bodies = await withoutContext<{ name: string; body: string }>(sql`
      select p.proname as name, p.prosrc as body from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app'
         and p.proname in ('notice_phone_targets', 'forget_phone_push_tokens', 'notice_visit_people',
                           'notice_qc_submitter', 'notice_dispatch_project_people')`);
    expect(bodies).toHaveLength(DEFINERS.length);
    for (const { body } of bodies) {
      const check = body.indexOf('app.require_notice_sender(p_entity)');
      expect(check).toBeGreaterThan(-1);
      expect(body.indexOf('public.')).toBeGreaterThan(check);
    }
  });
});

describe("a phone's alert token", () => {
  it('is read by neither request pool', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_column_privilege('app_user', 'mobile_devices', 'push_token', 'SELECT') as app,
             has_column_privilege('app_reader', 'mobile_devices', 'push_token', 'SELECT') as reader,
             has_column_privilege('app_user', 'mobile_devices', 'push_token', 'UPDATE') as write`);
    expect(row).toEqual({ app: false, reader: false, write: false });
  });

  it('is cleared whenever the phone is signed out, whoever signs it out', async () => {
    const id = newId();
    const hash = createHash('sha256').update(id).digest('hex');
    await asMigrator(
      (m) => m`insert into mobile_devices (id, user_id, device_id, app_version, refresh_token_hash,
                 refresh_family_id, refresh_expires_at, signed_in_at, push_token)
               values (${id}, ${engineer.id}, ${newId()}, '1.0.0', ${hash}, ${newId()},
                       now() + interval '30 days', now(), 'token-of-the-phone')`,
    );
    const token = () =>
      asMigrator(
        (m) => m<{ push_token: string | null }[]>`
        select push_token from mobile_devices where id = ${id}`,
      );
    expect((await token())[0]?.push_token).toBe('token-of-the-phone');
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
               where id = ${id}`,
    );
    expect((await token())[0]?.push_token).toBeNull();
    // Nor can a signed-out phone be given one again.
    await asMigrator(
      (m) => m`update mobile_devices set push_token = 'another-token' where id = ${id}`,
    );
    expect((await token())[0]?.push_token).toBeNull();
  });
});

describe('the kinds of notice', () => {
  it.each(['notifications_type_check', 'notification_preferences_type_check'])(
    '%s carries every kind',
    async (name) => {
      const [row] = await withoutContext<{ def: string }>(sql`
        select pg_get_constraintdef(oid) as def from pg_constraint where conname = ${name}`);
      const kinds = [...(row?.def ?? '').matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]);
      expect([...kinds].sort()).toEqual([...NOTICE_TYPES].sort());
    },
  );
});
