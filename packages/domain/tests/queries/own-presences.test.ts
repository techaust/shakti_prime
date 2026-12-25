import type { Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { setPresence } from '../../src/commands/crm/caller-profiles';
import { loadOwnPresences } from '../../src/queries/crm/caller-profiles';

// A person's presence in each of their companies, for the switches in the person's menu: their own
// rows alone, in the companies of the request alone. The people are this run's own.

afterAll(closeDb);

let person: Principal;
let colleague: Principal;
let teamLead: Principal;

beforeAll(async () => {
  const team = await createTestTeam(3, 'presences team');
  const make = (roleKey: 'tele_caller_lc' | 'sales_team_lead', entityIds: number[]) =>
    createTestUser(
      entityIds.map((entityId) => ({
        entityId,
        roleKey,
        ...(entityId === 3 ? { teamId: team } : {}),
      })),
    );
  person = principalFor('tele_caller_lc', [2, 3, 4], {
    id: (await make('tele_caller_lc', [2, 3, 4])).id,
  });
  colleague = principalFor('tele_caller_lc', [3], {
    id: (await make('tele_caller_lc', [3])).id,
    teamId: team,
  });
  teamLead = principalFor('sales_team_lead', [3], {
    id: (await make('sales_team_lead', [3])).id,
    teamId: team,
  });
  for (const [entityId, presence] of [
    [2, 'away'],
    [3, 'present'],
    [4, 'present'],
  ] as const) {
    await executeCommand(person, { entityIds: [entityId] }, setPresence, { entityId, presence });
  }
});

const own = (principal: Principal, entityIds?: number[]) =>
  executeQuery(
    principal,
    entityIds === undefined ? {} : { entityIds },
    (context) => loadOwnPresences(context),
    { name: 'ownPresences' },
  );

describe('loadOwnPresences', () => {
  it("answers each company of the request once, with the person's own presence there", async () => {
    expect(await own(person)).toEqual([
      { entityId: 2, presence: 'away', notSet: true },
      { entityId: 3, presence: 'present', notSet: true },
      { entityId: 4, presence: 'present', notSet: true },
    ]);
  });

  it('says where a converter is not set to take qualified leads, and nothing of it to a lead', async () => {
    await asMigrator(
      (m) => m`
        update caller_profiles set is_converter = true
        where user_id = ${person.id} and entity_id = 4`,
    );
    const notSet = async (of: Principal) => (await own(of)).map((o) => [o.entityId, o.notSet]);
    expect(await notSet(person)).toEqual([
      [2, true],
      [3, true],
      [4, false],
    ]);
    expect(await notSet(teamLead)).toEqual([[3, false]]);
  });

  it('is away in a company where the person never said', async () => {
    expect(await own(colleague)).toEqual([{ entityId: 3, presence: 'away', notSet: true }]);
  });

  it("never answers with somebody else's presence, though a team lead may read it", async () => {
    // The policy shows a team lead the profiles of their team, so the query itself must not.
    const [seen] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from caller_profiles where user_id = ${person.id} and entity_id = 3`,
    );
    expect(seen?.n).toBe(1);
    expect(await own(teamLead)).toEqual([{ entityId: 3, presence: 'away', notSet: false }]);
  });

  it('says nothing of a company outside the request, and refuses one the person has no role in', async () => {
    expect(await own(person, [2])).toEqual([{ entityId: 2, presence: 'away', notSet: true }]);
    expect(await own(person, [])).toEqual([]);
    await expect(own(colleague, [3, 4])).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('reads nothing when the row security has no company to let through', async () => {
    const rows = await asPrincipal({ ...person, entityIds: [] }, (context) =>
      loadOwnPresences({ ...context, entityIds: [3] }),
    );
    // The row is there and says present; without the company in the request it stays unread.
    // Their role is their own row, which a person may read in any company.
    expect(rows).toEqual([{ entityId: 3, presence: 'away', notSet: true }]);
  });
});
