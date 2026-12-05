// HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4, the HP1 row security
// migration): a person sends feedback as themselves, in a company of the request, and nobody
// changes or removes it; only a holder of help.feedback.read in its company (the Executives) reads
// it. app.notice_feedback_people() answers the notify worker alone, with the company's active
// Executives other than the person who sent it. Company 3 holds this file's rows.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
} from '../../src/testing/index';

const E = 3;
const OTHER = 4;

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

const written: string[] = [];

/** `by` sends feedback as `author` in `entityId`; answers its id. */
async function send(by: Principal, entityId = E, author = by.id): Promise<string> {
  const id = newId();
  written.push(id);
  await asPrincipal(by, ({ tx }) =>
    tx.execute(sql`insert into help_feedback (id, entity_id, author_id, screen, body)
                   values (${id}, ${entityId}, ${author}, 'leads', 'The filters are hard to find')`),
  );
  return id;
}

async function seen(by: Principal, id: string): Promise<number> {
  const rows = await asPrincipal(
    by,
    async ({ tx }) =>
      (await tx.execute(
        sql`select id from help_feedback where id = ${id}`,
      )) as unknown as unknown[],
  );
  return rows.length;
}

/** A signed-in person of `role` in the companies named, with a `users` row and a role in each. */
async function person(
  role: 'executive' | 'general_manager' | 'tele_caller_cc',
  entityIds: readonly number[],
  status = 'active',
): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { status },
  );
  return principalFor(role, entityIds, { id: user.id });
}

let caller: Principal;
let exec: Principal;
let gm: Principal;
let otherExec: Principal;
let suspendedExec: Principal;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

beforeAll(async () => {
  caller = await person('tele_caller_cc', [E]);
  exec = await person('executive', [E]);
  gm = await person('general_manager', [E]);
  otherExec = await person('executive', [OTHER]);
  suspendedExec = await person('executive', [E], 'suspended');
});

afterAll(async () => {
  await asMigrator((m) => m`delete from help_feedback where id in ${m(written)}`);
  await closeDb();
});

describe('help_feedback (HP1)', () => {
  it('a person sends their own feedback in a company of the request, and cannot read it back', async () => {
    const id = await send(caller);
    expect(await seen(caller, id)).toBe(0);
  });

  it('refuses feedback written as someone else, or in a company outside the request', async () => {
    expect(await failure(send(caller, E, exec.id))).toMatch(/row-level security/);
    expect(await failure(send(caller, OTHER))).toMatch(/row-level security/);
  });

  it('only a holder of help.feedback.read in its company reads it', async () => {
    const id = await send(caller);
    expect(await seen(exec, id)).toBe(1);
    expect(await seen(gm, id)).toBe(0);
    expect(await seen(otherExec, id)).toBe(0);
  });

  it('nobody changes or removes feedback, an Executive included', async () => {
    const id = await send(caller);
    expect(
      await failure(
        asPrincipal(exec, ({ tx }) =>
          tx.execute(sql`update help_feedback set body = 'changed' where id = ${id}`),
        ),
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(
        asPrincipal(exec, ({ tx }) => tx.execute(sql`delete from help_feedback where id = ${id}`)),
      ),
    ).toMatch(/permission denied/);
  });

  it('keeps the screen a code and the text within its length', async () => {
    const bad = (screen: string, body: string) =>
      asPrincipal(caller, ({ tx }) =>
        tx.execute(sql`insert into help_feedback (id, entity_id, author_id, screen, body)
                       values (${newId()}, ${E}, ${caller.id}, ${screen}, ${body})`),
      );
    expect(await failure(bad('Leads page', 'ok'))).toMatch(/help_feedback_screen_check/);
    expect(await failure(bad('leads', ''))).toMatch(/help_feedback_body_check/);
    expect(await failure(bad('leads', 'x'.repeat(1001)))).toMatch(/help_feedback_body_check/);
  });

  it('app.notice_feedback_people() answers the notify worker alone, with the active Executives of the company but the sender', async () => {
    const fromCaller = await send(caller);
    const people = async (feedback: string) =>
      (
        (await asPrincipal(workers(), ({ tx }) =>
          tx.execute(
            sql`select user_id from app.notice_feedback_people(${E}::smallint, ${feedback}::uuid)`,
          ),
        )) as unknown as { user_id: string }[]
      ).map((r) => r.user_id);
    const told = await people(fromCaller);
    expect(told).toContain(exec.id);
    for (const not of [caller, gm, otherExec, suspendedExec]) expect(told).not.toContain(not.id);
    // An Executive's own feedback is not told back to them.
    const fromExec = await send(exec);
    expect(await people(fromExec)).not.toContain(exec.id);
    // A person cannot ask who is told.
    expect(
      await failure(
        asPrincipal(exec, ({ tx }) =>
          tx.execute(
            sql`select * from app.notice_feedback_people(${E}::smallint, ${fromCaller}::uuid)`,
          ),
        ),
      ),
    ).toMatch(/notifications.send is required/);
  });
});
