import {
  newId,
  STAFF_ROLE_KEYS,
  type Principal,
  type StaffRoleKey,
  type TeamDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { archiveTeam, createTeam } from '../../src/commands/admin/teams';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listUsers } from '../../src/queries/admin/list-users';
import {
  countOpenLeads,
  listTeamOptions,
  listTeamPeople,
  teamsScreen,
} from '../../src/queries/admin/teams';

// Admin › Teams and the choice of a team (docs/07-security.md §3.1): the teams, who
// leads and fills them, who should be in one and is not, and the open leads a move takes along.
// The rows are this file's own, in companies 2 and 3.

afterAll(closeDb);

const E = 2;
const OTHER = 3;
const RUN = testTag(6);

let exec: Principal;
beforeAll(async () => {
  exec = await createTestExecutive();
});

/** The Executive looking at some companies only, as the company switcher narrows them. */
const viewing = (...entityIds: number[]): Principal => ({ ...exec, entityIds });

const run = <T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> =>
  asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;

/** A person with one role in the company, in the team given or in none. */
const person = (roleKey: StaffRoleKey, teamId?: string) =>
  createTestUser([{ entityId: E, roleKey, ...(teamId === undefined ? {} : { teamId }) }]);

const newTeam = (entityId = E) =>
  run<TeamDto>(exec, createTeam, { entityId, name: `Team ${RUN} ${testTag(4)}` });

const screen = (principal: Principal = viewing(E)) =>
  asPrincipal(principal, (context) => teamsScreen(context));

const reads: [string, (principal: Principal) => Promise<unknown>][] = [
  ['the teams', (p) => asPrincipal(p, (c) => teamsScreen(c))],
  ['the choice of teams', (p) => asPrincipal(p, (c) => listTeamOptions(c))],
  ['the people of a team', (p) => asPrincipal(p, (c) => listTeamPeople(c, { teamId: newId() }))],
  ['the open leads', (p) => asPrincipal(p, (c) => countOpenLeads(c, { userId: newId() }))],
];

describe.each(reads)('%s', (_label, read) => {
  it('is for a user administrator only: every other staff role is refused', async () => {
    for (const role of STAFF_ROLE_KEYS.filter((key) => key !== 'executive')) {
      const principal = await createTestPrincipal(role, [E]);
      await expect(read(principal), role).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('Admin › Teams', () => {
  it('lists a team with its lead and its people, whoever has left counted nowhere', async () => {
    const team = await newTeam();
    const lead = await person('sales_team_lead', team.id);
    await person('tele_caller_cc', team.id);
    const gone = await person('sales_team_lead', team.id);
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${gone.id}`);

    const [name] = await asMigrator(
      (m) => m<{ name: string }[]>`select name from users where id = ${lead.id}`,
    );
    const row = (await screen()).teams.find((t) => t.id === team.id);
    expect(row).toMatchObject({
      entityId: E,
      archivedAt: null,
      people: 2,
      leads: [{ displayName: name?.name, invited: false }],
      leadsLeft: 0,
    });

    const { people, leadsLeft } = await asPrincipal(viewing(E), (c) =>
      listTeamPeople(c, { teamId: team.id }),
    );
    expect(people.map((p) => p.roleKey)).toEqual(['sales_team_lead', 'tele_caller_cc']);
    expect(people[0]?.userId).toBe(lead.id);
    expect(leadsLeft).toEqual([]);
  });

  it('marks a team lead who never signed in as invited: nobody leads the team yet', async () => {
    const team = await newTeam();
    const lead = await person('sales_team_lead', team.id);
    const status = (to: string) =>
      asMigrator((m) => m`update users set status = ${to} where id = ${lead.id}`);
    const seen = async () => {
      const row = (await screen()).teams.find((t) => t.id === team.id);
      const options = await asPrincipal(viewing(E), (c) => listTeamOptions(c));
      return {
        invited: row?.leads.map((l) => l.invited),
        hasLead: options.teams.find((t) => t.id === team.id)?.hasLead,
      };
    };
    await status('invited');
    expect(await seen()).toEqual({ invited: [true], hasLead: false });
    await status('active');
    expect(await seen()).toEqual({ invited: [false], hasLead: true });
    await status('suspended');
    expect(await seen()).toEqual({ invited: [], hasLead: false });
  });

  it('says whose open leads are left on a team they are not in, and which nobody has', async () => {
    const team = await newTeam();
    const { id: callerId } = await person('tele_caller_cc', team.id);
    const caller = principalFor('tele_caller_cc', [E], { id: callerId, teamId: team.id });
    const leads: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const made = await run<{ id: string }>(caller, createLead, {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Left ${testTag(4)}`, phone: testPhone() },
        account: { type: 'farm' },
      });
      leads.push(made.id);
    }
    const left = async () => ({
      row: (await screen()).teams.find((t) => t.id === team.id)?.leadsLeft,
      sheet: (await asPrincipal(viewing(E), (c) => listTeamPeople(c, { teamId: team.id })))
        .leadsLeft,
    });
    expect(await left()).toEqual({ row: 0, sheet: [] });

    // They work only in the other company now, whose rows this request does not show.
    await run(exec, setUserRoles, {
      userId: caller.id,
      entityRoles: [{ entityId: OTHER, roleKey: 'tele_caller_cc', teamId: null }],
    });
    const [name] = await asMigrator(
      (m) => m<{ name: string }[]>`select display_name as name from principals
                                    where id = ${caller.id}`,
    );
    const theirs = { userId: caller.id, displayName: name?.name };
    expect(await left()).toEqual({ row: 3, sheet: [{ ...theirs, openLeads: 3 }] });
    await asMigrator(async (m) => {
      await m`update opportunities set owner_id = null where id = ${leads[0] ?? ''}`;
      await m`update opportunities set state = 'won' where id = ${leads[1] ?? ''}`;
    });
    expect(await left()).toEqual({
      row: 2,
      sheet: [
        { ...theirs, openLeads: 1 },
        { userId: null, displayName: null, openLeads: 1 },
      ],
    });
  });

  it('keeps to the companies being viewed, and puts archived teams last', async () => {
    const here = await newTeam();
    const archived = await newTeam();
    const elsewhere = await newTeam(OTHER);
    await run(exec, archiveTeam, { teamId: archived.id });

    const { teams } = await screen();
    const ids = teams.map((t) => t.id);
    expect(ids).toContain(here.id);
    expect(ids).toContain(archived.id);
    expect(ids).not.toContain(elsewhere.id);
    const firstArchived = teams.findIndex((t) => t.archivedAt !== null);
    expect(teams.slice(firstArchived).every((t) => t.archivedAt !== null)).toBe(true);

    await expect(
      asPrincipal(viewing(E), (c) => listTeamPeople(c, { teamId: elsewhere.id })),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'team_gone' } });
    const options = await asPrincipal(viewing(E), (c) => listTeamOptions(c));
    expect(options.teams.map((t) => t.id)).not.toContain(elsewhere.id);
  });

  it('names who has no team and why it matters, and nobody whose role needs none', async () => {
    const team = await newTeam();
    const lead = await person('sales_team_lead');
    const caller = await person('tele_caller_cc');
    const accounts = await person('accounts');
    const shop = await person('store_manager');
    const placed = await person('tele_caller_cc', team.id);
    const suspended = await person('tele_caller_cc');
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${suspended.id}`);

    const { withoutTeam } = await screen();
    const gapOf = (id: string) => withoutTeam.find((p) => p.userId === id)?.gap;
    expect(gapOf(lead.id)).toBe('sees_own_work');
    expect(gapOf(caller.id)).toBe('no_target');
    // A shop need not be part of a sales team: its manager is listed last, and needs none.
    expect(gapOf(shop.id)).toBe('may_do_without');
    expect([accounts, placed, suspended].map((p) => gapOf(p.id))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // Those who see only their own work come first.
    const order = withoutTeam.map((p) => p.gap);
    expect(order.lastIndexOf('sees_own_work')).toBeLessThan(order.indexOf('no_target'));
    expect(order.lastIndexOf('no_target')).toBeLessThan(order.indexOf('may_do_without'));

    const { rolesNeedingTeam, rolesNeedingTarget } = await asPrincipal(viewing(E), (c) =>
      listTeamOptions(c),
    );
    expect(rolesNeedingTeam).toContain('sales_team_lead');
    expect(rolesNeedingTeam).not.toContain('tele_caller_cc');
    expect(rolesNeedingTeam).not.toContain('executive');
    expect(rolesNeedingTarget).toContain('tele_caller_cc');
    expect(rolesNeedingTarget).not.toContain('accounts');
    expect(rolesNeedingTarget).not.toContain('store_manager');
  });
});

describe('the open leads that go along', () => {
  it('counts a person’s open leads by company, and none for a person with none', async () => {
    const teamId = await createTestTeam(E);
    const caller = await createTestPrincipal('tele_caller_cc', [E], { teamId });
    for (let i = 0; i < 2; i += 1) {
      await run(caller, createLead, {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Lead ${testTag(4)}`, phone: testPhone() },
        account: { type: 'farm' },
        site: { type: 'borewell', village: `Village ${testTag(6)}`, pin: '303338' },
      });
    }
    const count = (principal: Principal, userId: string) =>
      asPrincipal(principal, (c) => countOpenLeads(c, { userId }));
    expect(await count(viewing(E, OTHER), caller.id)).toEqual([{ entityId: E, openLeads: 2 }]);
    expect(await count(viewing(OTHER), caller.id)).toEqual([]);
    expect(await count(viewing(E), exec.id)).toEqual([]);
  });
});

describe('the open leads, for an Executive whose role reads a team’s leads alone', () => {
  /** The same Executive once the role was edited: `crm.lead.read` at another scope, or gone. */
  const reading = (
    scope: 'own' | 'team' | 'entity' | undefined,
    entityIds: number[],
    teamId?: string,
  ): Principal => ({
    ...exec,
    entityIds,
    ...(teamId === undefined ? {} : { teamId }),
    permissions: exec.permissions.flatMap((g) => {
      if (g.key !== 'crm.lead.read') return [g];
      return scope === undefined ? [] : [{ ...g, scope }];
    }),
  });

  it('gives no number, in one company or several, and every number to who reads them all', async () => {
    const [here, elsewhere] = [await newTeam(), await newTeam()];
    const { id: callerId } = await person('tele_caller_cc', elsewhere.id);
    const caller = principalFor('tele_caller_cc', [E], { id: callerId, teamId: elsewhere.id });
    for (let i = 0; i < 2; i += 1) {
      await run(caller, createLead, {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Unseen ${testTag(4)}`, phone: testPhone() },
        account: { type: 'farm' },
      });
    }
    // Out of the team with the leads still on it.
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = null where user_id = ${callerId}`,
    );
    const counts = (principal: Principal) =>
      asPrincipal(principal, async (c) => ({
        row: (await teamsScreen(c)).teams.find((t) => t.id === elsewhere.id)?.leadsLeft,
        sheet: (await listTeamPeople(c, { teamId: elsewhere.id })).leadsLeft?.map(
          (x) => x.openLeads,
        ),
        person: await countOpenLeads(c, { userId: callerId }),
      }));
    const all = { row: 2, sheet: [2], person: [{ entityId: E, openLeads: 2 }] };
    const none = { row: null, sheet: undefined, person: null };
    for (const companies of [[E], [E, OTHER], [1, 2, 3, 4]]) {
      expect(await counts(viewing(...companies))).toEqual(all);
      expect(await counts(reading('entity', companies))).toEqual(all);
      expect(await counts(reading('team', companies, here.id))).toEqual(none);
      expect(await counts(reading('team', companies))).toEqual(none);
      expect(await counts(reading('own', companies))).toEqual(none);
      expect(await counts(reading(undefined, companies))).toEqual(none);
    }
    // The teams and their people are read as ever.
    const narrow = await screen(reading('team', [E], here.id));
    expect(narrow.teams).toHaveLength((await screen()).teams.length);
  });
});

describe('Team members for one person', () => {
  it('answers that person alone, and nobody of a company not being viewed', async () => {
    const someone = await person('accounts');
    const page = (principal: Principal) =>
      asPrincipal(principal, (c) => listUsers(c, { limit: 1, userId: someone.id }));
    expect((await page(viewing(E))).items.map((u) => u.id)).toEqual([someone.id]);
    expect((await page(viewing(OTHER))).items).toEqual([]);
  });
});
