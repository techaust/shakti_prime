import type { Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listSalespeople } from '../../src/queries/sales/salespeople';

// Whose quotes and orders a list may be kept to. The people are this file's own, made as Admin
// makes them: a row, a role in a company and a team there.
let team: string;
let other: string;
let mine: Principal;
let colleague: Principal;
let elsewhere: Principal;
let gone: Principal;
let caller: Principal;

async function person(
  role: 'tele_caller_lc' | 'tele_caller_cc',
  entityId: number,
  teamId: string,
): Promise<Principal> {
  const who = await createTestPrincipal(role, [entityId], { teamId });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // First by name: the choice stops at 200 people, and a database keeps those of earlier runs.
      await tx`update principals set display_name = ${`0 salespeople ${role}`} where id = ${who.id}`;
      await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
        select app.uuid_v7(), ${who.id}, ${entityId}, r.id, ${teamId} from roles r where r.key = ${role}`;
    }),
  );
  return who;
}

const people = async (who: Principal, entityIds?: number[]) =>
  (
    await withRequestContext(who, entityIds === undefined ? {} : { entityIds }, listSalespeople)
  ).map((p) => p.id);

beforeAll(async () => {
  team = await createTestTeam(1, 'salespeople team');
  other = await createTestTeam(1, 'salespeople other team');
  mine = await person('tele_caller_lc', 1, team);
  colleague = await person('tele_caller_lc', 1, other);
  elsewhere = await person('tele_caller_lc', 2, await createTestTeam(2, 'salespeople team 2'));
  gone = await person('tele_caller_lc', 1, team);
  // Calls, and makes no quote.
  caller = await person('tele_caller_cc', 1, team);
  await asMigrator((m) => m`update principals set archived_at = now() where id = ${gone.id}`);
});

afterAll(async () => {
  await asMigrator(
    (m) =>
      m`delete from user_entity_roles where user_id in ${m(
        [mine, colleague, elsewhere, gone, caller].map((p) => p.id),
      )}`,
  );
  await closeDb();
});

describe('whose quotes and orders a list may be kept to', () => {
  it('are the people who make quotes in the request’s companies', async () => {
    const manager = await createTestPrincipal('general_manager', [1]);
    const found = await people(manager);
    expect(found).toEqual(expect.arrayContaining([mine.id, colleague.id]));
    for (const p of [elsewhere, gone, caller]) expect(found).not.toContain(p.id);
    const exec = await createTestPrincipal('executive');
    expect(await people(exec)).toContain(elsewhere.id);
    expect(await people(exec, [1])).not.toContain(elsewhere.id);
    expect(await people(await createTestPrincipal('accounts', [1]))).toContain(mine.id);
  });

  it('are for a team lead those of their own team', async () => {
    const lead = await createTestPrincipal('sales_team_lead', [1], { teamId: team });
    expect(await people(lead)).toEqual([mine.id]);
  });

  it('are not told to someone who sees only their own, nor to a voice session', async () => {
    for (const who of [mine, caller, await createTestPrincipal('inventory_manager', [1])]) {
      await expect(people(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(people(await createTestVoicePrincipal('executive', [1]))).rejects.toMatchObject({
      details: { reason: 'people_only' },
    });
  });
});
