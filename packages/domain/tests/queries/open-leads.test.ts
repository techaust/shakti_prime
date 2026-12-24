import type { OpportunityState, Principal, RoleKey } from '@shakti/contracts';
import { schema, withRequestContext, type RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  stageId,
  testPhone,
} from '@shakti/db/testing';
import { and, inArray, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readAcrossCompanies } from '../../src/queries/across-companies';
import { listBoardLeads } from '../../src/queries/crm/list-board-leads';
import {
  openLeadsByPerson,
  openLeadsByStage,
  type PersonLeads,
  type StageLeads,
} from '../../src/queries/crm/open-leads';

// The two counts of open leads, under the policies of each role, in companies 1 and 2 with teams
// and people of their own. A count is held against one made by hand from the rows the same person
// reads in the same request, so what earlier suites left in the database changes nothing.

afterAll(closeDb);

const PIPELINES = PIPELINE_SEED.map((p) => p.id);
const FARMER = PIPELINES[0] ?? '';
const NEW = stageId(1, 1);
const CONTACTED = stageId(1, 2);

let team1: string;
let team2: string;
/** Company 1's team: two callers, and a team lead who also leads a team in company 2. */
let caller: Principal;
let teammate: Principal;
let teamLead: Principal;
/** A person with leads in both companies. */
let both: Principal;
let outsider: Principal;

async function leadOf(
  owner: Principal,
  entityId: number,
  over: { stage?: string; state?: OpportunityState; archived?: boolean } = {},
): Promise<string> {
  const { id } = await withRequestContext(owner, { entityIds: [entityId] }, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Open leads customer', phone: testPhone() },
        account: { type: 'farm' as const },
      },
    ),
  );
  await asMigrator(
    (m) => m`update opportunities
                set stage_id = ${over.stage ?? NEW}, state = ${over.state ?? 'open'},
                    archived_at = ${over.archived === true ? new Date().toISOString() : null}
              where id = ${id}`,
  );
  return id;
}

/** The leads the caller reads in this request, for a count by hand. */
async function rowsRead(ctx: RequestContext, states: readonly OpportunityState[] = ['open']) {
  const o = schema.opportunities;
  return ctx.tx
    .select({
      entityId: o.entityId,
      pipelineId: o.pipelineId,
      stageId: o.stageId,
      ownerId: o.ownerId,
    })
    .from(o)
    .where(
      and(isNull(o.archivedAt), inArray(o.state, [...states]), inArray(o.pipelineId, PIPELINES)),
    );
}

function tally<K extends object>(rows: readonly K[]): (K & { leads: number })[] {
  const counts = new Map<string, K & { leads: number }>();
  for (const row of rows) {
    const key = JSON.stringify(row);
    const seen = counts.get(key);
    if (seen === undefined) counts.set(key, { ...row, leads: 1 });
    else seen.leads += 1;
  }
  return sorted([...counts.values()]);
}
const sorted = <T>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const byStage = (r: Awaited<ReturnType<typeof rowsRead>>[number]) => ({
  entityId: r.entityId,
  pipelineId: r.pipelineId,
  stageId: r.stageId,
});
const stageRows = (rows: readonly StageLeads[]) =>
  sorted(rows.map((r) => ({ ...byStage({ ...r, ownerId: null }), leads: r.leads })));
const personRows = (rows: readonly PersonLeads[]) =>
  sorted(rows.map((r) => ({ entityId: r.entityId, ownerId: r.ownerId, leads: r.leads })));
const total = (rows: readonly { leads: number }[]) => rows.reduce((n, r) => n + r.leads, 0);

beforeAll(async () => {
  team1 = await createTestTeam(1, 'open leads team 1');
  team2 = await createTestTeam(2, 'open leads team 2');
  const elsewhere = await createTestTeam(1, 'open leads other team');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId: team1 });
  teammate = await createTestPrincipal('tele_caller_lc', [1], { teamId: team1 });
  outsider = await createTestPrincipal('tele_caller_cc', [1], { teamId: elsewhere });
  const teams = {
    entityTeams: [
      { entityId: 1, teamId: team1 },
      { entityId: 2, teamId: team2 },
    ],
  };
  teamLead = await createTestPrincipal('sales_team_lead', [1, 2], teams);
  both = await createTestPrincipal('tele_caller_cc', [1, 2], teams);
  await leadOf(caller, 1);
  await leadOf(caller, 1);
  await leadOf(caller, 1, { stage: CONTACTED });
  await leadOf(caller, 1, { state: 'lost' });
  await leadOf(caller, 1, { state: 'won' });
  await leadOf(caller, 1, { state: 'nurture' });
  await leadOf(caller, 1, { archived: true });
  await leadOf(teammate, 1);
  await leadOf(outsider, 1);
  await leadOf(teamLead, 2);
  await leadOf(both, 1);
  await leadOf(both, 2);
  await leadOf(both, 2, { stage: CONTACTED });
});

describe('who may count open leads', () => {
  it('nobody without crm.lead.read', async () => {
    for (const role of ['inventory_manager', 'field_engineer', 'hr_admin'] as const) {
      const person = await createTestPrincipal(role, [1]);
      await expect(
        asPrincipal(person, (ctx) => openLeadsByStage(ctx, { pipelineIds: PIPELINES })),
        role,
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        asPrincipal(person, (ctx) => openLeadsByPerson(ctx, { ownerIds: [caller.id] })),
        role,
      ).rejects.toMatchObject({ code: 'forbidden' });
      // Refused before the input is looked at, also when it asks for nothing.
      await expect(
        asPrincipal(person, (ctx) => openLeadsByStage(ctx, { pipelineIds: [] })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('nobody in a company outside the request', async () => {
    const gm = await createTestPrincipal('general_manager', [2]);
    for (const entityIds of [[1], [2, 1]]) {
      await expect(
        asPrincipal(gm, (ctx) => openLeadsByStage(ctx, { pipelineIds: PIPELINES, entityIds })),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        asPrincipal(gm, (ctx) => openLeadsByPerson(ctx, { ownerIds: [caller.id], entityIds })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Unasked, the other company's person simply has no row.
    expect(
      await asPrincipal(gm, (ctx) => openLeadsByPerson(ctx, { ownerIds: [caller.id] })),
    ).toEqual([]);
  });
});

describe('openLeadsByStage', () => {
  it('counts a caller’s own open leads, stage by stage, and no closed or archived one', async () => {
    const rows = await asPrincipal(caller, (ctx) =>
      openLeadsByStage(ctx, { pipelineIds: PIPELINES }),
    );
    expect(stageRows(rows)).toEqual(
      sorted([
        { entityId: 1, pipelineId: FARMER, stageId: NEW, leads: 2 },
        { entityId: 1, pipelineId: FARMER, stageId: CONTACTED, leads: 1 },
      ]),
    );
  });

  it('counts other statuses only when they are named', async () => {
    const counted = async (states: readonly OpportunityState[]) =>
      total(
        await asPrincipal(caller, (ctx) =>
          openLeadsByStage(ctx, { pipelineIds: PIPELINES, states }),
        ),
      );
    // Settings asks this where a stage can go only once no lead is set to follow up later.
    expect(await counted(['open', 'nurture'])).toBe(4);
    expect(await counted(['won', 'lost'])).toBe(2);
    expect(await counted([])).toBe(0);
  });

  it('counts only the pipelines named', async () => {
    const counted = async (pipelineIds: readonly string[]) =>
      total(await asPrincipal(caller, (ctx) => openLeadsByStage(ctx, { pipelineIds })));
    expect(await counted(PIPELINES.slice(1))).toBe(0);
    expect(await counted([])).toBe(0);
    expect(await counted([FARMER])).toBe(3);
  });

  const roles: readonly [RoleKey, readonly number[]][] = [
    ['executive', [1, 2, 3, 4]],
    ['general_manager', [1, 2]],
    ['general_manager', [1]],
    ['project_manager', [1]],
    ['accounts', [2]],
  ];
  for (const [role, entityIds] of roles) {
    it(`equals a count by hand for ${role} in ${entityIds.join(', ')}`, async () => {
      const person = await createTestPrincipal(role, entityIds);
      const { counted, byHand } = await asPrincipal(person, async (ctx) => ({
        counted: await openLeadsByStage(ctx, { pipelineIds: PIPELINES }),
        byHand: tally((await rowsRead(ctx)).map(byStage)),
      }));
      expect(byHand.length).toBeGreaterThan(0);
      expect(stageRows(counted)).toEqual(byHand);
    });
  }

  it('equals a count by hand for a team lead, a converter and a caller', async () => {
    for (const person of [caller, teammate, both]) {
      const { counted, byHand } = await asPrincipal(person, async (ctx) => ({
        counted: await openLeadsByStage(ctx, { pipelineIds: PIPELINES }),
        byHand: tally((await rowsRead(ctx)).map(byStage)),
      }));
      expect(byHand.length).toBeGreaterThan(0);
      expect(stageRows(counted)).toEqual(byHand);
    }
    const lead1 = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
    const rows = await asPrincipal(lead1, (ctx) =>
      openLeadsByStage(ctx, { pipelineIds: PIPELINES }),
    );
    // The team's: three of the caller's, the teammate's one and the one of the person in both.
    expect(total(rows)).toBe(5);
  });

  it('is the count the board shows, for one company and for all', async () => {
    const gm = await createTestPrincipal('general_manager', [1, 2]);
    for (const [person, entityId] of [
      [gm, undefined],
      [gm, 1],
      [caller, undefined],
      [both, 2],
    ] as const) {
      const { board, rows } = await asPrincipal(person, async (ctx) => ({
        board: await listBoardLeads(ctx, {
          pipelineKey: 'farmer_pumps',
          states: ['open', 'nurture'],
          ...(entityId === undefined ? {} : { entityId }),
        }),
        rows: (await rowsRead(ctx, ['open', 'nurture'])).filter(
          (r) => r.pipelineId === FARMER && (entityId === undefined || r.entityId === entityId),
        ),
      }));
      expect(rows.length).toBeGreaterThan(0);
      expect(sorted(board.counts.map((c) => ({ stageId: c.stageId, leads: c.count })))).toEqual(
        tally(rows.map((r) => ({ stageId: r.stageId }))),
      );
    }
  });
});

describe('openLeadsByPerson', () => {
  it('counts each person’s open leads, and gives a person with none no row', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const nobody = await createTestPrincipal('tele_caller_cc', [1], { teamId: team1 });
    const rows = await asPrincipal(gm, (ctx) =>
      openLeadsByPerson(ctx, { ownerIds: [caller.id, teammate.id, outsider.id, nobody.id] }),
    );
    expect(personRows(rows)).toEqual(
      sorted([
        { entityId: 1, ownerId: caller.id, leads: 3 },
        { entityId: 1, ownerId: teammate.id, leads: 1 },
        { entityId: 1, ownerId: outsider.id, leads: 1 },
      ]),
    );
    expect(await asPrincipal(gm, (ctx) => openLeadsByPerson(ctx, { ownerIds: [] }))).toEqual([]);
  });

  it('counts a person in the companies of the request alone, a row for each', async () => {
    const counted = async (entityIds: readonly number[], named?: readonly number[]) =>
      personRows(
        await asPrincipal(await createTestPrincipal('executive', entityIds), (ctx) =>
          openLeadsByPerson(ctx, {
            ownerIds: [both.id],
            ...(named === undefined ? {} : { entityIds: named }),
          }),
        ),
      );
    const first = { entityId: 1, ownerId: both.id, leads: 1 };
    const second = { entityId: 2, ownerId: both.id, leads: 2 };
    expect(await counted([1])).toEqual([first]);
    expect(await counted([1, 2])).toEqual(sorted([first, second]));
    expect(await counted([1, 2], [2])).toEqual([second]);
    expect(await counted([1, 2], [])).toEqual([]);
  });

  it('shows a caller their own count alone, and a team lead the team’s', async () => {
    const ownerIds = [caller.id, teammate.id, outsider.id];
    expect(
      personRows(await asPrincipal(caller, (ctx) => openLeadsByPerson(ctx, { ownerIds }))),
    ).toEqual([{ entityId: 1, ownerId: caller.id, leads: 3 }]);
    const lead1 = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
    expect(
      personRows(await asPrincipal(lead1, (ctx) => openLeadsByPerson(ctx, { ownerIds }))),
    ).toEqual(
      sorted([
        { entityId: 1, ownerId: caller.id, leads: 3 },
        { entityId: 1, ownerId: teammate.id, leads: 1 },
      ]),
    );
  });
});

describe('a team lead of two companies with All companies chosen', () => {
  const across = <T>(fn: (ctx: Parameters<typeof openLeadsByStage>[0]) => Promise<T[]>) =>
    readAcrossCompanies(
      teamLead,
      ['crm.lead.read'],
      undefined,
      (scope, read) => withRequestContext(teamLead, scope, read),
      fn,
    ).then((parts) => parts.flat());
  const inCompany = <T>(
    entityId: number,
    fn: (ctx: Parameters<typeof openLeadsByStage>[0]) => Promise<T>,
  ) => withRequestContext(teamLead, { entityIds: [entityId] }, fn);

  it('is counted company by company, and the rows are both companies’ together', async () => {
    const stages = (ctx: Parameters<typeof openLeadsByStage>[0]) =>
      openLeadsByStage(ctx, { pipelineIds: PIPELINES });
    const people = (ctx: Parameters<typeof openLeadsByStage>[0]) =>
      openLeadsByPerson(ctx, { ownerIds: [caller.id, teammate.id, both.id, teamLead.id] });
    const allStages = await across(stages);
    expect(stageRows(allStages)).toEqual(
      stageRows([...(await inCompany(1, stages)), ...(await inCompany(2, stages))]),
    );
    // Company 1's five, and in company 2 their own and the two of the person in both.
    expect(total(allStages)).toBe(8);
    expect(personRows(await across(people))).toEqual(
      sorted([
        { entityId: 1, ownerId: caller.id, leads: 3 },
        { entityId: 1, ownerId: teammate.id, leads: 1 },
        { entityId: 1, ownerId: both.id, leads: 1 },
        { entityId: 2, ownerId: both.id, leads: 2 },
        { entityId: 2, ownerId: teamLead.id, leads: 1 },
      ]),
    );
  });

  it('would be counted their own leads alone in one read of the whole request', async () => {
    const rows = await asPrincipal(teamLead, (ctx) =>
      openLeadsByStage(ctx, { pipelineIds: PIPELINES }),
    );
    expect(rows).toEqual([{ entityId: 2, pipelineId: FARMER, stageId: NEW, leads: 1 }]);
  });
});
