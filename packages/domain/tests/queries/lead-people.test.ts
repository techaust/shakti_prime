import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  stageId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listLeadPeople } from '../../src/queries/crm/lead-people';
import { listLeadAssignees } from '../../src/queries/crm/list-lead-assignees';

// Give to someone else (docs/runs/phase7/vs-leads.md, read R7), by role and company: who a manager
// may give a lead to, who is present, and the open leads of each beside their limit.

let team: string;
let otherTeam: string;
let ids: Record<'away' | 'busy' | 'free' | 'unset' | 'other', string>;
let lead: Principal;

const load = (who: Principal, entityId = 4) =>
  withRequestContext(who, { entityIds: [entityId] }, (ctx) => listLeadPeople(ctx, { entityId }));

async function person(
  name: string,
  teamId: string,
  leads: { open?: number; nurture?: number; archived?: number } = {},
  profile?: { presence: string; maxOpen: number | null },
): Promise<string> {
  const user = await createTestUser([{ entityId: 4, roleKey: 'tele_caller_cc', teamId }], { name });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (profile !== undefined) {
        await tx`insert into caller_profiles (id, user_id, entity_id, is_converter, presence, max_open)
                 values (${newId()}, ${user.id}, 4, false, ${profile.presence}, ${profile.maxOpen})`;
      }
      const states = [
        ...Array<string>(leads.open ?? 0).fill('open'),
        ...Array<string>(leads.nurture ?? 0).fill('nurture'),
        ...Array<string>(leads.archived ?? 0).fill('archived'),
      ];
      for (const state of states) {
        const account = newId();
        await tx`insert into accounts (id, type, name, created_by)
                 values (${account}, 'farm', 'Lead people account', ${user.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
                 values (${newId()}, ${account}, 4, ${user.id}, ${teamId}, ${user.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                            team_id, state, archived_at, created_by)
                 select ${newId()}, 4, ${account}, s.pipeline_id, s.id, ${user.id}, ${teamId},
                        ${state === 'archived' ? 'open' : state},
                        ${state === 'archived' ? new Date() : null}, ${user.id}
                   from pipeline_stages s where s.id = ${stageId(1, 1)}`;
      }
    }),
  );
  return user.id;
}

beforeAll(async () => {
  team = await createTestTeam(4, 'lead people');
  otherTeam = await createTestTeam(4, 'lead people, other');
  ids = {
    away: await person('Aarti Away', team, { open: 1 }, { presence: 'away', maxOpen: 40 }),
    busy: await person(
      'Bala Busy',
      team,
      { open: 3, nurture: 1, archived: 1 },
      { presence: 'present', maxOpen: 3 },
    ),
    free: await person('Asha Free', team, {}, { presence: 'present', maxOpen: null }),
    unset: await person('Dev Unset', team),
    other: await person('Omar Other', otherTeam, { open: 2 }, { presence: 'present', maxOpen: 9 }),
  };
  lead = await createTestPrincipal('sales_team_lead', [4], { teamId: team });
});

afterAll(closeDb);

describe('listLeadPeople', () => {
  it('shows a team lead their team, those present first, with what each has', async () => {
    expect(await load(lead)).toEqual([
      {
        id: ids.free,
        teamId: team,
        name: 'Asha Free',
        presence: 'present',
        openLeads: 0,
        maxOpen: null,
      },
      {
        id: ids.busy,
        teamId: team,
        name: 'Bala Busy',
        presence: 'present',
        openLeads: 3,
        maxOpen: 3,
      },
      {
        id: ids.away,
        teamId: team,
        name: 'Aarti Away',
        presence: 'away',
        openLeads: 1,
        maxOpen: 40,
      },
      {
        id: ids.unset,
        teamId: team,
        name: 'Dev Unset',
        presence: 'away',
        openLeads: 0,
        maxOpen: null,
      },
    ]);
  });

  it('offers a manager the very people the assignment takes', async () => {
    const gm = await createTestPrincipal('general_manager', [4]);
    const exec = await createTestPrincipal('executive');
    for (const who of [lead, gm, exec]) {
      const offered = await withRequestContext(who, { entityIds: [4] }, (ctx) =>
        listLeadAssignees(ctx, { entityId: 4 }),
      );
      const people = await load(who);
      expect(people.map((p) => p.id).sort()).toEqual([...new Set(offered.map((p) => p.id))].sort());
    }
    expect((await load(gm)).find((p) => p.id === ids.other)).toMatchObject({ openLeads: 2 });
  });

  it('shows a lead of two companies the team they lead in the one asked for', async () => {
    const both = await createTestPrincipal('sales_team_lead', [2, 4], {
      entityTeams: [
        { entityId: 2, teamId: await createTestTeam(2, 'lead people abroad') },
        { entityId: 4, teamId: otherTeam },
      ],
    });
    expect((await load(both)).map((p) => p.name)).toEqual(['Omar Other']);
    expect(await load(both, 2)).toEqual([]);
  });

  it('counts the leads a person has in the company asked for alone', async () => {
    const user = await createTestUser(
      [
        { entityId: 4, roleKey: 'tele_caller_cc', teamId: team },
        {
          entityId: 2,
          roleKey: 'tele_caller_cc',
          teamId: await createTestTeam(2, 'lead people 2'),
        },
      ],
      { name: 'Tara Two Companies' },
    );
    for (const entityId of [4, 2, 2]) {
      const account = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into accounts (id, type, name, created_by)
                   values (${account}, 'farm', 'Lead people account', ${user.id})`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
                   values (${newId()}, ${account}, ${entityId}, ${user.id}, ${user.id})`;
          await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                              state, created_by)
                   select ${newId()}, ${entityId}, ${account}, s.pipeline_id, s.id, ${user.id}, 'open', ${user.id}
                     from pipeline_stages s where s.id = ${stageId(1, 1)}`;
        }),
      );
    }
    const both = await createTestPrincipal('general_manager', [2, 4]);
    const people = (entityId: number) =>
      withRequestContext(both, { entityIds: [2, 4] }, (ctx) => listLeadPeople(ctx, { entityId }));
    const open = async (entityId: number) =>
      (await people(entityId)).find((p) => p.id === user.id)?.openLeads;
    expect(await open(4)).toBe(1);
    expect(await open(2)).toBe(2);
  });

  it.each([
    'tele_caller_cc',
    'tele_caller_lc',
    'store_manager',
    'accounts',
    'project_manager',
    'hr_admin',
  ] as const)('is refused to %s, who gives no leads out', async (role) => {
    const who = await createTestPrincipal(role, [4], { teamId: team });
    await expect(load(who)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is refused to an assistant, and for a company outside the request', async () => {
    const agent = principalFor('agent:copilot', [4], {
      id: AGENT_PRINCIPAL_IDS['agent:copilot'],
      permissions: lead.permissions,
    });
    await expect(load(agent)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      withRequestContext(lead, { entityIds: [4] }, (ctx) => listLeadPeople(ctx, { entityId: 2 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
