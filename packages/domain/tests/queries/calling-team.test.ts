import { newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listCallQueue } from '../../src/queries/calls/call-queue';
import { loadCallingTeamAcross, countUnownedLeads } from '../../src/queries/calls/calling-team';

// Calling as a team lead opens it (docs/runs/phase7/vs-leads.md, read R3): the leads nobody has
// and each caller's queue, for a lead of one company and of two. The teams are this run's own;
// what a whole company holds is counted against the table itself, since other suites write there.
// Their names come first in the alphabet: a view names 200 people at most, by name, and the suites
// before this one leave more callers than that in the four companies together.

const NOW = new Date();
const HOUR = 3_600_000;

let team1: string;
let team2: string;
let busy: Principal;
let quiet: Principal;
let abroad: Principal;
let leadOfTwo: Principal;
const unowned: Record<'team1' | 'team2' | 'none1', string> = {} as never;

const load = (who: Principal, input: object = {}) =>
  loadCallingTeamAcross(who, (scope, fn) => withRequestContext(who, scope, fn), input, NOW);

async function person(entityId: number, teamId: string, name: string): Promise<Principal> {
  const user = await createTestUser([{ entityId, roleKey: 'tele_caller_cc', teamId }], { name });
  return createTestPrincipal('tele_caller_cc', [entityId], { id: user.id, teamId });
}

async function leadOf(owner: Principal, entityId: number): Promise<string> {
  const { id } = await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'residential_rooftop',
        contact: { name: 'Calling team customer', phone: testPhone() },
        account: { type: 'household' as const },
      },
    ),
  );
  return id;
}

const callDue = (lead: string, dueAt: Date) =>
  asMigrator(
    (m) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                kind, due_at, created_by)
             select ${newId()}, o.entity_id, o.id, o.account_id, o.owner_id, o.team_id,
                    'callback', ${dueAt}, o.owner_id
               from opportunities o where o.id = ${lead}`,
  );

/** Takes the lead from its person; it stays with `teamId`, or with no team. */
const leaveUnowned = async (lead: string, teamId: string | null) => {
  await asMigrator(
    (m) => m`update opportunities set owner_id = null, team_id = ${teamId} where id = ${lead}`,
  );
  return lead;
};

const heldByNobody = async (entityId: number): Promise<number> => {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from opportunities
                               where entity_id = ${entityId} and owner_id is null
                                 and state = 'open' and archived_at is null`,
  );
  return row?.n ?? 0;
};

beforeAll(async () => {
  team1 = await createTestTeam(1, 'calling team 1');
  team2 = await createTestTeam(2, 'calling team 2');
  quiet = await person(1, team1, 'Aabha Quiet');
  busy = await person(1, team1, 'Aabid Busy');
  abroad = await person(2, team2, 'Aadya Abroad');
  leadOfTwo = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: team1 },
      { entityId: 2, teamId: team2 },
    ],
  });
  await leadOf(quiet, 1);
  await callDue(await leadOf(busy, 1), new Date(NOW.getTime() - 2 * HOUR));
  await callDue(await leadOf(busy, 1), new Date(NOW.getTime() - HOUR));
  await callDue(await leadOf(abroad, 2), new Date(NOW.getTime() - 30 * HOUR));
  unowned.team1 = await leaveUnowned(await leadOf(quiet, 1), team1);
  unowned.team2 = await leaveUnowned(await leadOf(abroad, 2), team2);
  unowned.none1 = await leaveUnowned(await leadOf(quiet, 1), null);
});

afterAll(async () => {
  // Leads that nobody has would stand on other suites' screens of the company.
  await asMigrator(
    (m) => m`update opportunities set owner_id = ${quiet.id}
              where id = any(${Object.values(unowned)}::uuid[])`,
  );
  await closeDb();
});

describe('loadCallingTeamAcross', () => {
  it('shows a lead of two companies both teams, the person most behind first', async () => {
    const team = await load(leadOfTwo);
    expect(team.asOf).toBe(NOW.toISOString());
    expect(
      team.people.map((p) => [p.callerName, p.entityId, p.waiting, p.due, p.behindSince]),
    ).toEqual([
      ['Aabid Busy', 1, 2, 2, new Date(NOW.getTime() - 2 * HOUR).toISOString()],
      ['Aadya Abroad', 2, 1, 1, new Date(NOW.getTime() - 30 * HOUR).toISOString()],
      ['Aabha Quiet', 1, 1, 0, null],
    ]);
    expect(team.unowned.map(({ entityId, leads }) => ({ entityId, leads }))).toEqual([
      { entityId: 1, leads: 1 },
      { entityId: 2, leads: 1 },
    ]);
    // A person's row says what the queue it opens holds.
    for (const row of team.people) {
      const queue = await withRequestContext(leadOfTwo, { entityIds: [row.entityId] }, (ctx) =>
        listCallQueue(ctx, { callerId: row.callerId, entityId: row.entityId }, NOW),
      );
      expect(queue.counts.now, row.callerName).toBe(row.waiting);
    }
  });

  it('puts whoever is at work before those away, where nobody is behind', async () => {
    const team = await createTestTeam(1, 'calling team at work');
    const lead = await createTestPrincipal('sales_team_lead', [1], { teamId: team });
    const [away, atWork, called] = await Promise.all(
      ['Aaa Away', 'Aab At Work', 'Aac Called'].map((name) => person(1, team, name)),
    );
    await asMigrator(
      (m) => m`insert into caller_profiles (id, user_id, entity_id, presence)
               values (${newId()}, ${away?.id ?? ''}, 1, 'away'),
                      (${newId()}, ${atWork?.id ?? ''}, 1, 'present')`,
    );
    // Nobody recorded a presence for the third, who made a call today.
    const theirs = await leadOf(called ?? quiet, 1);
    await asMigrator(
      (
        m,
      ) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                  disposition_id, attempt_no, started_at)
               select ${newId()}, 1, ${theirs}, ${called?.id ?? ''}, 'outbound', 'manual', d.id, 1, ${NOW}
                 from call_dispositions d where d.next_action = 'retry' and d.archived_at is null limit 1`,
    );
    const { people } = await load(lead);
    expect(people.map((p) => [p.callerName, p.presence, p.due + p.late])).toEqual([
      ['Aab At Work', 'present', 0],
      ['Aac Called', 'present', 0],
      ['Aaa Away', 'away', 0],
    ]);
  });

  it('narrows to one company, and shows another team’s lead nothing of this one', async () => {
    const one = await load(leadOfTwo, { entityId: 2 });
    expect(one.people.map((p) => p.callerName)).toEqual(['Aadya Abroad']);
    expect(one.unowned.map((u) => u.entityId)).toEqual([2]);
    const stranger = await createTestPrincipal('sales_team_lead', [1], {
      teamId: await createTestTeam(1, 'calling other team'),
    });
    expect(await load(stranger)).toMatchObject({ people: [], unowned: [] });
  });

  it('shows a General Manager the whole company, the leads of no team among them', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const team = await load(gm);
    expect(team.people.map((p) => p.callerId)).toEqual(expect.arrayContaining([busy.id, quiet.id]));
    expect(team.people.map((p) => p.callerId)).not.toContain(abroad.id);
    expect(team.unowned.map((u) => [u.entityId, u.leads])).toEqual([[1, await heldByNobody(1)]]);
    const [oldest] = await asMigrator(
      (m) => m<{ at: Date }[]>`select min(created_at) as at from opportunities
                                where entity_id = 1 and owner_id is null and state = 'open'
                                  and archived_at is null`,
    );
    expect(team.unowned[0]?.oldestAt).toBe(oldest?.at.toISOString());
    const exec = await createTestPrincipal('executive');
    const all = await load(exec);
    expect(all.people.map((p) => p.callerId)).toEqual(
      expect.arrayContaining([busy.id, quiet.id, abroad.id]),
    );
    for (const row of all.unowned) expect(row.leads).toBe(await heldByNobody(row.entityId));
  });

  it.each(['tele_caller_cc', 'tele_caller_lc', 'store_manager', 'accounts', 'hr_admin'] as const)(
    'is refused to %s, who leads no callers',
    async (role) => {
      const who = await createTestPrincipal(role, [1], { teamId: team1 });
      await expect(load(who)).rejects.toMatchObject({ code: 'forbidden' });
    },
  );

  it('is refused for a company outside the request', async () => {
    const lead = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
    await expect(
      asPrincipal(lead, (ctx) => countUnownedLeads(ctx, { entityId: 2 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(load(lead, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
  });
});
