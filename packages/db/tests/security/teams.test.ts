import { newId, STAFF_ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AGENT_PRINCIPAL_SEED,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  createTestVoicePrincipal,
  principalFor,
  roleId,
  testTag,
  withoutContext,
} from '../../src/testing/index';

// What the database holds of a team, tried by SQL past every command (docs/05-database.md §4.1 and
// §6.1): the team on a role, the names of the live teams, the archive, and the definer through which
// a person's work takes their team. `packages/domain/tests/commands/teams.test.ts` tries the commands.

afterAll(closeDb);

const TAG = testTag(8);

let exec: Principal;
let team1: string;
let team2: string;
let group: string;
beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  team1 = await createTestTeam(1, 'teams suite one');
  team2 = await createTestTeam(2, 'teams suite two');
  group = await createTestTeam(null, 'teams suite group');
});

interface Refusal {
  code?: string;
  constraint?: string;
}

/** How many rows the statement wrote, or the refusal; always rolled back. */
async function tried(who: Principal, ...statements: SQL[]): Promise<number | Refusal> {
  const rollback = new Error('rollback');
  let count = 0;
  try {
    await asPrincipal(who, async ({ tx }) => {
      for (const statement of statements) {
        count = ((await tx.execute(statement)) as unknown as { count: number }).count;
      }
      throw rollback;
    });
  } catch (e) {
    if (e === rollback) return count;
    const cause = (e instanceof Error && e.cause ? e.cause : e) as {
      code?: string;
      constraint_name?: string;
    };
    return {
      ...(cause.code === undefined ? {} : { code: cause.code }),
      ...(cause.constraint_name === undefined ? {} : { constraint: cause.constraint_name }),
    };
  }
  return count;
}

const NOT_THE_COMPANYS = { code: '23514', constraint: 'user_entity_roles_team_company' };

describe('the team on a role', () => {
  const role = (userId: string, entityId: number, teamId: string | null) =>
    sql`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
        values (${newId()}, ${userId}, ${entityId}, ${roleId('tele_caller_cc')}, ${teamId})`;

  it("is one of the role's company, one of no company, or none", async () => {
    const user = await createTestUser([{ entityId: 3, roleKey: 'tele_caller_cc' }]);
    expect(await tried(exec, role(user.id, 1, team1))).toBe(1);
    expect(await tried(exec, role(user.id, 1, group))).toBe(1);
    expect(await tried(exec, role(user.id, 1, null))).toBe(1);
    expect(await tried(exec, role(user.id, 1, team2))).toEqual(NOT_THE_COMPANYS);
    expect(await tried(exec, role(user.id, 1, newId()))).toEqual(NOT_THE_COMPANYS);
  });

  it('is held to that on a change of the team or the company too', async () => {
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team1 }]);
    const set = (change: SQL) =>
      sql`update user_entity_roles set ${change} where user_id = ${user.id}`;
    expect(await tried(exec, set(sql`team_id = ${team2}`))).toEqual(NOT_THE_COMPANYS);
    expect(await tried(exec, set(sql`entity_id = 2`))).toEqual(NOT_THE_COMPANYS);
    expect(await tried(exec, set(sql`entity_id = 2, team_id = ${team2}`))).toBe(1);
    // The table's owner is held to it as well.
    await expect(
      asMigrator(
        (m) => m`update user_entity_roles set team_id = ${team2} where user_id = ${user.id}`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('is never an archived team, and the team never moves from under a person', async () => {
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
    const archived = await createTestTeam(1, 'teams suite archived');
    await asMigrator((m) => m`update teams set archived_at = now() where id = ${archived}`);
    expect(
      await tried(
        exec,
        sql`update user_entity_roles set team_id = ${archived} where user_id = ${user.id}`,
      ),
    ).toEqual({ code: '23514', constraint: 'user_entity_roles_team_live' });
    const held = await createTestTeam(1, 'teams suite held');
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = ${held} where user_id = ${user.id}`,
    );
    expect(await tried(exec, sql`update teams set entity_id = 2 where id = ${held}`)).toEqual(
      NOT_THE_COMPANYS,
    );
    expect(await tried(exec, sql`update teams set name = 'Moved' where id = ${held}`)).toBe(1);
  });
});

describe('a team', () => {
  const add = (entityId: number, name: string) =>
    sql`insert into teams (id, entity_id, name) values (${newId()}, ${entityId}, ${name})`;

  it('shares its name with no live team of its company, whatever the capitals or spaces', async () => {
    const taken = { code: '23505', constraint: 'teams_live_name_unique' };
    const name = `Sikar ${TAG}`;
    expect(await tried(exec, add(1, name), add(1, ` ${name.toUpperCase()}  `))).toEqual(taken);
    expect(await tried(exec, add(1, name), add(2, name))).toBe(1);
    expect(
      await tried(
        exec,
        add(1, name),
        sql`update teams set archived_at = now() where name = ${name}`,
        add(1, name),
      ),
    ).toBe(1);
  });

  it('is not archived with anybody in it but somebody who has left', async () => {
    const archive = (id: string) => sql`update teams set archived_at = now() where id = ${id}`;
    for (const status of ['invited', 'active', 'suspended']) {
      const team = await createTestTeam(1, `teams suite ${status}`);
      await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team }], { status });
      expect({ status, is: await tried(exec, archive(team)) }).toEqual({
        status,
        is: { code: '23514', constraint: 'teams_archive_empty' },
      });
    }
    const team = await createTestTeam(1, 'teams suite left');
    await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team }], {
      status: 'offboarded',
    });
    expect(await tried(exec, archive(team))).toBe(1);
  });
});

describe('app.move_work_to_team()', () => {
  const move = (userId: string, entityId: number | null) =>
    sql`select * from app.move_work_to_team(${userId}::uuid, ${entityId}::smallint)`;
  const denied = { code: '42501' };

  it('answers an Executive for a company of the request alone', async () => {
    const user = await createTestUser([{ entityId: 2, roleKey: 'tele_caller_cc', teamId: team2 }]);
    expect(await tried(exec, move(user.id, 2))).toBe(1);
    const narrowed = await createTestPrincipal('executive', [1]);
    expect(await tried(narrowed, move(user.id, 2))).toEqual(denied);
    expect(await tried(exec, move(user.id, null))).toEqual(denied);
    // A person with no role in the company: nothing moves.
    const rows = await asPrincipal(exec, ({ tx }) => tx.execute(move(user.id, 1)));
    expect([...(rows as unknown as Record<string, number>[])]).toEqual([
      { leads: 0, customers: 0, tasks: 0, inbox_items: 0 },
    ]);
  });

  it('refuses every other role, an agent, a voice session and a call with no context', async () => {
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team1 }]);
    for (const role of STAFF_ROLE_KEYS.filter((r) => r !== 'executive')) {
      expect({ role, is: await tried(await createTestPrincipal(role), move(user.id, 1)) }).toEqual({
        role,
        is: denied,
      });
    }
    const grant = { permissions: [{ key: 'admin.users.write' as const, scope: 'all' as const }] };
    const agent = AGENT_PRINCIPAL_SEED[0];
    if (!agent) throw new Error('no seeded agent');
    for (const who of [
      principalFor(agent.roleKey, [1], { ...grant, id: agent.id }),
      await createTestPrincipal(agent.roleKey, [1], { ...grant, kind: 'user' }),
      await createTestPrincipal('system:workers', [1], { ...grant, kind: 'user' }),
      await createTestVoicePrincipal('executive', [1], grant),
    ]) {
      expect({ role: who.roleKey, is: await tried(who, move(user.id, 1)) }).toEqual({
        role: who.roleKey,
        is: denied,
      });
    }
    await expect(withoutContext(move(user.id, 1))).rejects.toThrow();
  });

  it('is the only way: the application writes no team on a task or an inbox item', async () => {
    for (const table of ['tasks', 'inbox_items']) {
      expect(
        await tried(exec, sql`update ${sql.identifier(table)} set team_id = null where false`),
      ).toEqual(denied);
    }
  });
});
