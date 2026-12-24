import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  stageId,
  testPhone,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadConvertingBoard } from '../../src/queries/crm/converting-board';
import { loadConvertingTeamAcross } from '../../src/queries/crm/converting-team';

// Converting as a team lead opens it (docs/runs/phase7/vs-leads.md, read R4): each converter with
// the counts of their own board, for a lead of one company and of two. Every person and team is
// this run's own, so a team's view holds only what is made here.

const NOW = new Date();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** An archived list the quotes and orders name, so it prices nothing anywhere. */
const LISTS: Record<number, string> = { 2: newId(), 3: newId() };

let team2: string;
let team3: string;
let busy: Principal;
let calm: Principal;
let abroad: Principal;
let plain: Principal;
let leadOfTwo: Principal;

const load = (who: Principal, input: object = {}) =>
  loadConvertingTeamAcross(who, (scope, fn) => withRequestContext(who, scope, fn), input, NOW);

async function person(
  entityId: number,
  teamId: string,
  name: string,
  profile?: { presence: 'present' | 'away'; maxOpen: number | null },
): Promise<Principal> {
  const roleKey = 'tele_caller_lc';
  const user = await createTestUser([{ entityId, roleKey, teamId }], { name });
  if (profile !== undefined) {
    await asMigrator(
      (
        m,
      ) => m`insert into caller_profiles (id, user_id, entity_id, is_converter, presence, max_open)
               values (${newId()}, ${user.id}, ${entityId}, true, ${profile.presence}, ${profile.maxOpen})`,
    );
  }
  return createTestPrincipal(roleKey, [entityId], { id: user.id, teamId });
}

const PIPELINES = {
  farmer_pumps: 1,
  residential_rooftop: 2,
  commercial_epc: 3,
  dealer_wholesale: 4,
} as const;

interface LeadOptions {
  pipeline?: keyof typeof PIPELINES;
  stage?: number;
  /** Hours from now of a callback of the owner. */
  callback?: number;
  size?: 'today' | 'old';
  /** The state of a quote, and the days it still holds, oldest first. */
  quotes?: [state: string, days: number][];
  held?: boolean;
  state?: 'nurture';
}

async function leadOf(owner: Principal, options: LeadOptions = {}): Promise<string> {
  const entityId = owner.entityIds[0] ?? 0;
  const pipeline = options.pipeline ?? 'residential_rooftop';
  const { id } = await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: pipeline,
        contact: { name: 'Converting team customer', phone: testPhone() },
        account: { type: 'household' as const },
      },
    ),
  );
  if (options.size !== undefined) {
    await asPrincipal(owner, (context) =>
      runCommand(
        recordSizing,
        { context, audit, outbox },
        {
          entityId,
          opportunityId: id,
          sizing: {
            kind: 'rooftop',
            inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
          },
        },
      ),
    );
  }
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`update opportunities set stage_id = ${stageId(PIPELINES[pipeline], options.stage ?? 3)},
                                        state = ${options.state ?? 'open'} where id = ${id}`;
      if (options.size === 'old') {
        await tx`alter table sizings disable trigger sizings_append_only`;
        await tx`update sizings set engine_version = '1' where opportunity_id = ${id}`;
        await tx`alter table sizings enable trigger sizings_append_only`;
      }
      if (options.callback !== undefined) {
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                    kind, due_at, created_by)
                 select ${newId()}, o.entity_id, o.id, o.account_id, o.owner_id, o.team_id, 'callback',
                        ${new Date(NOW.getTime() + options.callback * HOUR)}, o.owner_id
                   from opportunities o where o.id = ${id}`;
      }
      let age = options.quotes?.length ?? 0;
      let quoteId = '';
      for (const [state, days] of options.quotes ?? []) {
        quoteId = newId();
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                     price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                     state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                     created_by, created_at)
                 select ${quoteId}, o.entity_id, ${`CTM/${quoteId}`}, '2098-99', o.id, o.account_id,
                        ${tierId('retail')}, ${LISTS[entityId] ?? ''}, 'none', '08', 'intra',
                        ${new Date(NOW.getTime() + days * DAY)}, ${state}, 0, 0, 0, 0, 0, 0, 0,
                        ${owner.id}, ${new Date(NOW.getTime() - age * HOUR)}
                   from opportunities o where o.id = ${id}`;
        age -= 1;
      }
      if (options.held === true) {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                                           tier_id, price_list_id, place_of_supply_state, supply_kind, state,
                                           credit_held_at, credit_hold_reason, credit_hold_json, subtotal,
                                           cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
                 select ${newId()}, o.entity_id, ${`CTM/SO/${quoteId}`}, '2098-99', ${quoteId}, o.id,
                        o.account_id, ${tierId('retail')}, ${LISTS[entityId] ?? ''}, '08', 'intra', 'draft',
                        now(), 'credit_limit_missing', '{}'::jsonb, 0, 0, 0, 0, 0, 0, 0, ${owner.id}
                   from opportunities o where o.id = ${id}`;
      }
    }),
  );
  return id;
}

beforeAll(async () => {
  team2 = await createTestTeam(2, 'converting team view 2');
  team3 = await createTestTeam(3, 'converting team view 3');
  await asMigrator(async (m) => {
    for (const [entityId, id] of Object.entries(LISTS)) {
      await m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
              values (${id}, ${tierId('retail')}, ${Number(entityId)},
                      ${9_400_000 + Math.floor(Math.random() * 500_000)}, '2090-01-01', now())`;
    }
  });
  calm = await person(2, team2, 'Anil Calm', { presence: 'present', maxOpen: 40 });
  busy = await person(2, team2, 'Zoya Busy', { presence: 'away', maxOpen: null });
  plain = await person(2, team2, 'Not A Converter');
  abroad = await person(3, team3, 'Meera Abroad', { presence: 'present', maxOpen: 25 });
  leadOfTwo = await createTestPrincipal('sales_team_lead', [2, 3], {
    entityTeams: [
      { entityId: 2, teamId: team2 },
      { entityId: 3, teamId: team3 },
    ],
  });

  // Late: two calls that are due; one tomorrow, and one of a lead put aside, are not.
  await leadOf(busy, { stage: 1, callback: -30 });
  await leadOf(busy, { stage: 1, callback: -1 });
  await leadOf(busy, { stage: 1, callback: 20 });
  await leadOf(busy, { stage: 1, callback: -40, state: 'nurture' });
  // Unsized: none, an old engine's, and a roof's size on a pump. Not a lead before Qualified, nor
  // work that is quoted without a size, nor one that is sized.
  await leadOf(busy);
  await leadOf(busy, { size: 'old' });
  await leadOf(busy, { pipeline: 'farmer_pumps', size: 'today' });
  await leadOf(busy, { stage: 2 });
  await leadOf(busy, { pipeline: 'commercial_epc' });
  await leadOf(busy, { pipeline: 'dealer_wholesale' });
  await leadOf(busy, { size: 'today' });
  // Quotes that run out this week: one of two days, and one whose newest quote does. Not one whose
  // newest holds longer, nor a lapsed, a settled or a later one.
  const quoted = { size: 'today' } as const;
  await leadOf(busy, { ...quoted, quotes: [['sent', 2]] });
  await leadOf(busy, {
    ...quoted,
    quotes: [
      ['sent', 30],
      ['draft', 6.9],
    ],
  });
  await leadOf(busy, {
    ...quoted,
    quotes: [
      ['draft', 3],
      ['sent', 20],
    ],
  });
  await leadOf(busy, { ...quoted, quotes: [['sent', -1]] });
  await leadOf(busy, { ...quoted, quotes: [['expired', 3]] });
  await leadOf(busy, { ...quoted, quotes: [['sent', 7.1]] });
  await leadOf(busy, { ...quoted, quotes: [['sent', 40]], held: true });

  await leadOf(calm, { size: 'today' });
  await leadOf(plain, { callback: -5 });
  await leadOf(abroad, { stage: 1, callback: -50 });
  await leadOf(abroad);
});

afterAll(async () => {
  await asMigrator(async (m) => {
    const lists = Object.values(LISTS);
    await m`delete from sales_orders where price_list_id = any(${lists}::uuid[])`;
    await m`delete from quotes where price_list_id = any(${lists}::uuid[])`;
  });
  await closeDb();
});

describe('loadConvertingTeamAcross', () => {
  it('counts what each converter’s own board shows, for a lead of two companies', async () => {
    const team = await load(leadOfTwo);
    expect(team.asOf).toBe(NOW.toISOString());
    expect(team.people).toEqual([
      {
        userId: busy.id,
        name: 'Zoya Busy',
        entityId: 2,
        presence: 'away',
        late: 2,
        lateSince: new Date(NOW.getTime() - 30 * HOUR).toISOString(),
        held: 1,
        unsized: 3,
        quotesEnding: 2,
        openLeads: 17,
        maxOpen: null,
      },
      {
        userId: abroad.id,
        name: 'Meera Abroad',
        entityId: 3,
        presence: 'present',
        late: 1,
        lateSince: new Date(NOW.getTime() - 50 * HOUR).toISOString(),
        held: 0,
        unsized: 1,
        quotesEnding: 0,
        openLeads: 2,
        maxOpen: 25,
      },
      {
        userId: calm.id,
        name: 'Anil Calm',
        entityId: 2,
        presence: 'present',
        late: 0,
        lateSince: null,
        held: 0,
        unsized: 0,
        quotesEnding: 0,
        openLeads: 1,
        maxOpen: 40,
      },
    ]);

    for (const row of team.people) {
      const board = await withRequestContext(leadOfTwo, { entityIds: [row.entityId] }, (ctx) =>
        loadConvertingBoard(ctx, { ownerId: row.userId, entityId: row.entityId }, NOW),
      );
      const listed = (rule: string) => board.actions.filter((a) => a.rule === rule).length;
      const ending = board.leads.filter(
        ({ quote }) =>
          quote !== null &&
          ['draft', 'sent'].includes(quote.state) &&
          Date.parse(quote.validUntil) <= NOW.getTime() + 7 * DAY,
      );
      expect(
        {
          late: listed('callback_due'),
          held: listed('order_held'),
          unsized: listed('sizing_missing'),
          quotesEnding: ending.length,
          openLeads: board.leads.length,
        },
        row.name,
      ).toEqual({
        late: row.late,
        held: row.held,
        unsized: row.unsized,
        quotesEnding: row.quotesEnding,
        openLeads: row.openLeads,
      });
    }
  });

  it('counts no size an assistant made, no draft order that nobody holds and no colleague’s call', async () => {
    const team = await createTestTeam(2, 'converting team, near misses');
    const converter = await person(2, team, 'Near Misses', { presence: 'present', maxOpen: null });
    const mate = await person(2, team, 'Near The Mate', { presence: 'present', maxOpen: null });
    const teamLead = await createTestPrincipal('sales_team_lead', [2], { teamId: team });
    const sized = await leadOf(converter, { size: 'today' });
    const ordered = await leadOf(converter, {
      size: 'today',
      quotes: [['sent', 40]],
      held: true,
    });
    const called = await leadOf(converter, { stage: 1 });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table sizings disable trigger sizings_append_only`;
        await tx`update sizings set created_by = ${AGENT_PRINCIPAL_IDS['agent:sizing']}
                  where opportunity_id = ${sized}`;
        await tx`alter table sizings enable trigger sizings_append_only`;
        await tx`update sales_orders set credit_held_at = null, credit_hold_reason = null,
                                         credit_hold_json = null where opportunity_id = ${ordered}`;
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                    kind, due_at, created_by)
                 select ${newId()}, o.entity_id, o.id, o.account_id, ${mate.id}, o.team_id, 'callback',
                        ${new Date(NOW.getTime() - HOUR)}, ${mate.id}
                   from opportunities o where o.id = ${called}`;
      }),
    );
    expect((await load(teamLead)).people).toMatchObject([
      { userId: converter.id, openLeads: 3, unsized: 1, held: 0, late: 0, lateSince: null },
      { userId: mate.id, openLeads: 0, unsized: 0, held: 0, late: 0, lateSince: null },
    ]);
  });

  it('narrows to one company, and a lead of another team sees nobody of this one', async () => {
    expect((await load(leadOfTwo, { entityId: 3 })).people.map((p) => p.name)).toEqual([
      'Meera Abroad',
    ]);
    const stranger = await createTestPrincipal('sales_team_lead', [2], {
      teamId: await createTestTeam(2, 'converting other team view'),
    });
    expect((await load(stranger)).people).toEqual([]);
  });

  it('shows a General Manager the converters of the company, whatever their team', async () => {
    const gm = await createTestPrincipal('general_manager', [2]);
    const { people } = await load(gm);
    const ids = people.map((p) => p.userId);
    expect(ids).toEqual(expect.arrayContaining([busy.id, calm.id]));
    expect(ids).not.toContain(plain.id);
    expect(ids).not.toContain(abroad.id);
    expect(people.find((p) => p.userId === busy.id)).toMatchObject({ late: 2, openLeads: 17 });
    const exec = await createTestPrincipal('executive');
    const all = (await load(exec)).people;
    expect(all.find((p) => p.userId === abroad.id)).toMatchObject({ entityId: 3, unsized: 1 });
  });

  it.each(['tele_caller_lc', 'store_manager', 'accounts', 'project_manager', 'hr_admin'] as const)(
    'is refused to %s, who leads no converters',
    async (role) => {
      const who = await createTestPrincipal(role, [2], { teamId: team2 });
      await expect(load(who)).rejects.toMatchObject({ code: 'forbidden' });
    },
  );

  it('is refused to a person who leads callers and gives no leads out, and outside the request', async () => {
    const lead = await createTestPrincipal('sales_team_lead', [2], { teamId: team2 });
    const givesNone = {
      ...lead,
      permissions: lead.permissions.filter((grant) => grant.key !== 'crm.lead.assign'),
    };
    await expect(load(givesNone)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(load(lead, { entityId: 3 })).rejects.toMatchObject({ code: 'forbidden' });
  });
});
