import type { LeadSort, Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { listBoardLeads } from '../../src/queries/crm/list-board-leads';
import { countLeads, listLeads, listLeadsAcross } from '../../src/queries/crm/list-leads';

afterAll(closeDb);

const phone = () => testPhone();
const lead = (entityId: number) => ({
  entityId,
  pipelineKey: 'farmer_pumps',
  contact: { name: 'Scope list customer', phone: phone() },
  account: { type: 'farm' as const },
});

let ids: { mine: string; teammate: string; otherTeam: string };
let people: Record<
  'caller' | 'teammate' | 'lead' | 'outsider' | 'gm',
  Awaited<ReturnType<typeof createTestPrincipal>>
>;

beforeAll(async () => {
  const team = await createTestTeam(4, 'scope list team');
  const otherTeam = await createTestTeam(4, 'scope list other team');
  people = {
    caller: await createTestPrincipal('tele_caller_cc', [4], { teamId: team }),
    teammate: await createTestPrincipal('tele_caller_cc', [4], { teamId: team }),
    lead: await createTestPrincipal('sales_team_lead', [4], { teamId: team }),
    outsider: await createTestPrincipal('tele_caller_cc', [4], { teamId: otherTeam }),
    gm: await createTestPrincipal('general_manager', [4]),
  };
  const create = async (who: keyof typeof people) =>
    (
      await asPrincipal(people[who], (context) =>
        runCommand(createLead, { context, audit, outbox }, lead(4)),
      )
    ).id;
  ids = {
    mine: await create('caller'),
    teammate: await create('teammate'),
    otherTeam: await create('outsider'),
  };
});

const listed = async (who: keyof typeof people) => {
  const { page, count } = await asPrincipal(people[who], async (ctx) => ({
    page: (await listLeads(ctx, { limit: 200 })).items.map((l) => l.id),
    count: await countLeads(ctx),
  }));
  return { page, count };
};

describe('the lead list pages by the caller scope (AUDIT M31, M33)', () => {
  it('a caller with own scope lists their own leads only', async () => {
    const { page } = await listed('caller');
    expect(page).toContain(ids.mine);
    expect(page).not.toContain(ids.teammate);
    expect(page).not.toContain(ids.otherTeam);
  });

  it('a team lead lists the team, not the other team', async () => {
    const { page } = await listed('lead');
    expect(page).toEqual(expect.arrayContaining([ids.mine, ids.teammate]));
    expect(page).not.toContain(ids.otherTeam);
  });

  it('a General Manager lists the whole company, and the count agrees with the list', async () => {
    const { page, count } = await listed('gm');
    expect(page).toEqual(expect.arrayContaining([ids.mine, ids.teammate, ids.otherTeam]));
    expect(count).toBeGreaterThanOrEqual(3);
    for (const who of ['caller', 'lead'] as const) {
      const own = await listed(who);
      expect(own.count).toBe(own.page.length);
    }
  });

  it('every listed lead comes with its customer and owner contact', async () => {
    const items = await asPrincipal(people.lead, async (ctx) => (await listLeads(ctx)).items);
    for (const item of items) {
      expect(item.account.name).not.toBe('');
      expect(item.contact?.phone).toMatch(/^\+91/);
    }
  });
});

describe('the lead list of several companies (All companies)', () => {
  // The leads list and the board read the same teams: a Sales Team Lead of companies 1 and 2, with
  // their teams and another team in each.
  let lead: Principal;
  let made: Record<'mine1' | 'team1' | 'team2' | 'other1' | 'other2' | 'untold2', string>;
  let team1: string;
  let team2: string;

  const caller = (entityId: number, teamId?: string) =>
    createTestPrincipal('tele_caller_cc', [entityId], teamId === undefined ? {} : { teamId });

  async function leadOf(who: Principal, entityId: number): Promise<string> {
    const { id } = await withRequestContext(who, { entityIds: [entityId] }, (context) =>
      runCommand(
        createLead,
        { context, audit, outbox },
        {
          entityId,
          pipelineKey: 'farmer_pumps',
          contact: { name: 'All companies customer', phone: phone() },
          account: { type: 'farm' as const },
        },
      ),
    );
    return id;
  }

  /** The list as `/leads` reads it, page by page, for a person acting for all their companies. */
  async function across(who: Principal, options: { limit?: number; sort?: LeadSort } = {}) {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listLeadsAcross(who, (scope, fn) => withRequestContext(who, scope, fn), {
        limit: 200,
        ...options,
        ...(cursor === undefined ? {} : { cursor }),
      });
      ids.push(...page.items.map((l) => l.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined && ids.length < 1_000);
    return ids;
  }

  /** The board of one company as the screen asks for it: the request narrowed to it. */
  const board = async (who: Principal, entityId: number) =>
    (
      await withRequestContext(who, { entityIds: [entityId] }, (ctx) =>
        listBoardLeads(ctx, { entityId, pipelineKey: 'farmer_pumps', states: ['open'] }),
      )
    ).items.map((l) => l.id);

  beforeAll(async () => {
    team1 = await createTestTeam(1, 'all companies team 1');
    team2 = await createTestTeam(2, 'all companies team 2');
    const otherTeam1 = await createTestTeam(1, 'all companies other team 1');
    const otherTeam2 = await createTestTeam(2, 'all companies other team 2');
    lead = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [
        { entityId: 1, teamId: team1 },
        { entityId: 2, teamId: team2 },
      ],
    });
    made = {
      team1: await leadOf(await caller(1, team1), 1),
      other2: await leadOf(await caller(2, otherTeam2), 2),
      team2: await leadOf(await caller(2, team2), 2),
      mine1: await leadOf(lead, 1),
      other1: await leadOf(await caller(1, otherTeam1), 1),
      untold2: await leadOf(await caller(2), 2),
    };
  });

  it('shows a team lead their teams’ leads of every company, as the boards show them', async () => {
    const ids = await across(lead);
    // Newest first over both companies, and no lead of another team or of none.
    expect(ids).toEqual([made.mine1, made.team2, made.team1]);
    expect([...ids].sort()).toEqual([...(await board(lead, 1)), ...(await board(lead, 2))].sort());
  });

  it('pages over the companies in either order with no lead missed or repeated', async () => {
    for (const limit of [1, 2]) {
      expect(await across(lead, { limit })).toEqual([made.mine1, made.team2, made.team1]);
      expect(await across(lead, { limit, sort: { column: 'updated', direction: 'asc' } })).toEqual([
        made.team1,
        made.team2,
        made.mine1,
      ]);
    }
    const byScore = (direction: 'asc' | 'desc') =>
      across(lead, { limit: 1, sort: { column: 'score', direction } });
    const down = await byScore('desc');
    expect([...down].sort()).toEqual([made.mine1, made.team1, made.team2].sort());
    expect(await byScore('asc')).toEqual([...down].reverse());
  });

  it('counts a team only in the company it belongs to', async () => {
    // A lead of company 1's team who has no team in company 2 sees only their own leads there.
    const oneTeam = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: team1 }],
    });
    const own2 = await leadOf(oneTeam, 2);
    expect(await across(oneTeam)).toEqual([own2, made.mine1, made.team1]);
    // Another team lead of the same two companies sees neither.
    const stranger = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [
        { entityId: 1, teamId: await createTestTeam(1, 'all companies stranger 1') },
        { entityId: 2, teamId: await createTestTeam(2, 'all companies stranger 2') },
      ],
    });
    expect(await across(stranger)).toEqual([]);
  });

  it('widens nothing for the other roles', async () => {
    const teams = {
      entityTeams: [
        { entityId: 1, teamId: team1 },
        { entityId: 2, teamId: team2 },
      ],
    };
    // Own scope stays their own leads, whatever teams they are in.
    for (const role of ['tele_caller_cc', 'tele_caller_lc', 'store_manager'] as const) {
      const person = await createTestPrincipal(role, [1, 2], teams);
      const own = await leadOf(person, 2);
      expect(await across(person), role).toEqual([own]);
    }
    // A role with no leads sees none, and a team lead of one company sees nothing of the other.
    for (const role of ['inventory_manager', 'field_engineer', 'hr_admin'] as const) {
      expect(await across(await createTestPrincipal(role, [1, 2], teams)), role).toEqual([]);
    }
    const oneCompany = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
    expect(await across(oneCompany)).toEqual([made.mine1, made.team1]);
    // A General Manager's list is the companies' whole lists, still one read under row security.
    const gm = await createTestPrincipal('general_manager', [1, 2], teams);
    let reads = 0;
    const page = await listLeadsAcross(
      gm,
      (scope, fn) => {
        reads += 1;
        expect(scope.entityIds).toBeUndefined();
        return withRequestContext(gm, scope, fn);
      },
      { limit: 200 },
    );
    expect(reads).toBe(1);
    expect(page.items.map((l) => l.id)).toEqual(expect.arrayContaining(Object.values(made)));
  });

  it('leaves the policy as it was: one read for several companies carries no team', async () => {
    const page = await asPrincipal(lead, (ctx) => listLeads(ctx, { limit: 200 }));
    expect(page.items.map((l) => l.id)).toEqual([made.mine1]);
  });
});
