import { CONVERTING_BOARD_LIMIT, newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  stageId,
  testPhone,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { loseOpportunity } from '../../src/commands/crm/lose-opportunity';
import { moveOpportunityStage } from '../../src/commands/crm/move-opportunity-stage';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadConvertingBoard } from '../../src/queries/crm/converting-board';
import { loadLeadPage } from '../../src/queries/crm/lead-page';

// The Lead Converter's board and its next-best-action list (docs/03-roadmap-appendix/phase1.md §9, PRD
// TEL-03): the converter's own open leads with the facts the rules read, under the same policies
// as every other read. The suite works in company 4 with people of its own.

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from sales_orders where price_list_id = ${LIST}`;
      await tx`alter table quote_lines disable trigger quote_lines_append_only`;
      await tx`alter table quote_versions disable trigger quote_versions_append_only`;
      const quotes = tx`select id from quotes where price_list_id = ${LIST}`;
      await tx`delete from quote_versions where quote_id in (${quotes})`;
      await tx`delete from quote_lines where quote_id in (${quotes})`;
      await tx`delete from quotes where price_list_id = ${LIST}`;
      await tx`alter table quote_lines enable trigger quote_lines_append_only`;
      await tx`alter table quote_versions enable trigger quote_versions_append_only`;
      await tx`update price_lists set archived_at = coalesce(archived_at, now()) where tier_id = ${TIER}`;
      await tx`update price_tiers set is_active = false, archived_at = now()
                where id in ${tx([TIER, SOLD.tier])}`;
      await tx`update price_lists set archived_at = now() where id = ${SOLD.list}`;
      await tx`delete from tax_rates where item_id = ${SOLD.pump}`;
      await tx`update items set is_active = false where id = ${SOLD.pump}`;
    }),
  );
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const crowd = tx`select id from accounts where name like ${`CNV crowd ${tag} %`}`;
      await tx`delete from opportunities where account_id in (${crowd})`;
      await tx`delete from account_entities where account_id in (${crowd})`;
      await tx`delete from accounts where name like ${`CNV crowd ${tag} %`}`;
    }),
  );
  await closeDb();
});

const ENTITY = 4;
const tag = testTag(8);
/** An archived list the fixture quotes and orders name, so it prices nothing anywhere. */
const LIST = '01990000-0000-7000-8000-000000a70001';
/** A price tier of this run's own, with no price list until a test gives it one. */
const TIER = newId();
/** A pump of this run's own with a tax rate and a price on its own tier's list. */
const SOLD = { tier: newId(), list: newId(), pump: newId() };
const NOW = new Date();
const HOUR = 3_600_000;
const phone = () => testPhone();

let team: string;
let otherTeam: string;
let converter: Principal;
let colleague: Principal;
let teamLead: Principal;
let otherTeamLead: Principal;
let gm: Principal;
let outsider: Principal;
const lead: Record<
  'call' | 'quote' | 'held' | 'early' | 'lost' | 'sized' | 'stale' | 'theirs',
  string
> = {} as never;

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}

async function newLead(owner: Principal, name: string, pipelineKey = 'farmer_pumps') {
  const made = (await run(owner, createLead, {
    entityId: ENTITY,
    pipelineKey,
    contact: { name: `${name} ${tag}`, phone: phone() },
    account: { type: 'farm' },
    site: { type: 'borewell', village: `Converting village ${tag}`, pin: '422001' },
  })) as { id: string };
  return made.id;
}

const PIPELINE = {
  farmer_pumps: 1,
  residential_rooftop: 2,
  commercial_epc: 3,
  dealer_wholesale: 4,
} as const;

const qualify = (
  owner: Principal,
  id: string,
  pipelineKey: keyof typeof PIPELINE = 'farmer_pumps',
) =>
  run(owner, moveOpportunityStage, {
    entityId: ENTITY,
    opportunityId: id,
    stageId: stageId(PIPELINE[pipelineKey], 3),
  });

const sizeRoof = (owner: Principal, id: string) =>
  run(owner, recordSizing, {
    entityId: ENTITY,
    opportunityId: id,
    sizing: { kind: 'rooftop', inputs: rooftop },
  });

const onTier = (id: string) =>
  asMigrator(
    (m) => m`update accounts set tier_id = ${TIER}
              where id = (select account_id from opportunities where id = ${id})`,
  );

const rooftop = { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 };

async function accountOf(id: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ account_id: string }[]>`select account_id from opportunities where id = ${id}`,
  );
  if (row === undefined) throw new Error('lead missing');
  return row.account_id;
}

async function quoteFor(id: string, state: string, validUntil: Date): Promise<string> {
  const quoteId = newId();
  const accountId = await accountOf(id);
  await asMigrator(
    (m) => m`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                created_by)
             values (${quoteId}, ${ENTITY}, ${`CNV/${newId()}`}, '2098-99', ${id}, ${accountId},
                     ${tierId('retail')}, ${LIST}, 'none', '08', 'intra', ${validUntil.toISOString()},
                     ${state}, 1180.00, 0, 0, 0, 0, 0, 1180.00, ${converter.id})`,
  );
  return quoteId;
}

const board = (who: Principal, input: object = {}, now = NOW) =>
  asPrincipal(who, (ctx) => loadConvertingBoard(ctx, input, now));

beforeAll(async () => {
  team = await createTestTeam(ENTITY, 'converting team');
  otherTeam = await createTestTeam(ENTITY, 'converting other team');
  converter = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
  colleague = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
  teamLead = await createTestPrincipal('sales_team_lead', [ENTITY], { teamId: team });
  otherTeamLead = await createTestPrincipal('sales_team_lead', [ENTITY], { teamId: otherTeam });
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  outsider = await createTestPrincipal('general_manager', [3]);
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
             values (${LIST}, ${tierId('retail')}, ${ENTITY}, 9300, '2090-01-01', now())
             on conflict (id) do nothing`,
  );
  await asMigrator(
    (m) => m`insert into price_tiers (id, code, name)
             values (${TIER}, ${`t_converting_${tag}`}, 'Converting test tier')`,
  );

  lead.call = await newLead(converter, 'Callback');
  lead.quote = await newLead(converter, 'Quoted', 'residential_rooftop');
  lead.held = await newLead(converter, 'Held', 'residential_rooftop');
  lead.early = await newLead(converter, 'Early');
  lead.lost = await newLead(converter, 'Lost');
  lead.sized = await newLead(converter, 'Sized', 'residential_rooftop');
  lead.stale = await newLead(converter, 'Stale', 'residential_rooftop');
  lead.theirs = await newLead(colleague, 'Colleague');
  await qualify(converter, lead.call);
  for (const id of [lead.quote, lead.held, lead.sized, lead.stale]) {
    await qualify(converter, id, 'residential_rooftop');
    // No price list is on their tier, so none of them is ready for a quote.
    await onTier(id);
  }
  await qualify(colleague, lead.theirs);
  await run(converter, loseOpportunity, {
    entityId: ENTITY,
    opportunityId: lead.lost,
    reasonCode: 'not_interested',
  });
  for (const id of [lead.quote, lead.held, lead.sized, lead.stale]) {
    await sizeRoof(converter, id);
  }
  // The stale lead's sizing is from an older engine and must be done again.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table sizings disable trigger sizings_append_only`;
      await tx`update sizings set engine_version = '1' where opportunity_id = ${lead.stale}`;
      await tx`alter table sizings enable trigger sizings_append_only`;
    }),
  );

  // A callback due an hour ago, and one for tomorrow on the sized lead.
  for (const [id, dueAt] of [
    [lead.call, new Date(NOW.getTime() - HOUR)],
    [lead.sized, new Date(NOW.getTime() + 24 * HOUR)],
  ] as const) {
    await asMigrator(
      (
        m,
      ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at, created_by)
               select ${newId()}, ${ENTITY}, o.id, o.account_id, ${converter.id}, 'callback', ${dueAt.toISOString()}, ${converter.id}
                 from opportunities o where o.id = ${id}`,
    );
  }
  // A sent quote that lapses in 12 hours; and a held order of the held lead's quote, which has days left.
  await quoteFor(lead.quote, 'sent', new Date(NOW.getTime() + 12 * HOUR));
  const heldQuote = await quoteFor(lead.held, 'sent', new Date(NOW.getTime() + 10 * 24 * HOUR));
  await asMigrator(
    (
      m,
    ) => m`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                                      tier_id, price_list_id, place_of_supply_state, supply_kind, state,
                                      credit_held_at, credit_hold_reason, credit_hold_json, subtotal, cgst, sgst, igst,
                                      tax_total, round_off, grand_total, created_by)
             select ${newId()}, ${ENTITY}, ${`CNV/SO/${tag}`}, '2098-99', ${heldQuote}, o.id, o.account_id,
                    ${tierId('retail')}, ${LIST}, '08', 'intra', 'draft', ${new Date(NOW.getTime() - HOUR).toISOString()},
                    'credit_limit_missing', '{}'::jsonb, 5000.00, 0, 0, 0, 0, 0, 5000.00, ${converter.id}
               from opportunities o where o.id = ${lead.held}`,
  );
});

describe('loadConvertingBoard (PRD TEL-03)', () => {
  it('is refused without calls.log, outside the request, and for another person without team scope', async () => {
    const hr = await createTestPrincipal('hr_admin', [ENTITY]);
    await expect(board(hr)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(board(converter, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(board(converter, { ownerId: colleague.id })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(board(converter, { surprise: true })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('shows the converter only their own open leads, with the facts the rules read', async () => {
    const shown = await board(converter);
    const ids = shown.leads.map((l) => l.opportunityId);
    expect(new Set(ids)).toEqual(
      new Set([lead.call, lead.quote, lead.held, lead.early, lead.sized, lead.stale]),
    );
    expect(ids).not.toContain(lead.lost);
    expect(ids).not.toContain(lead.theirs);
    expect(shown.truncated).toBe(false);
    const by = (id: string) => shown.leads.find((l) => l.opportunityId === id);

    expect(by(lead.call)).toMatchObject({
      stageName: 'Qualified',
      stageKey: 'qualified',
      needsQuote: true,
      sizing: 'none',
      size: null,
      sizeGap: 'size_missing',
      quoteReady: false,
      quote: null,
      heldOrder: null,
      nextCall: { kind: 'callback' },
      village: `Converting village ${tag}`,
    });
    expect(by(lead.early)).toMatchObject({ stageKey: 'new', needsQuote: false, sizing: 'none' });
    expect(by(lead.quote)).toMatchObject({
      sizing: 'current',
      size: { kind: 'rooftop' },
      sizeGap: null,
      quote: { state: 'sent', grandTotal: '1180.00' },
    });
    expect(by(lead.held)).toMatchObject({
      heldOrder: { grandTotal: '5000.00' },
      // Its quote is sent with days left, so the quote rule is not met.
      quote: { state: 'sent' },
    });
    expect(by(lead.stale)).toMatchObject({
      sizing: 'stale',
      size: null,
      sizeGap: 'size_old',
    });
    expect(by(lead.sized)?.nextCall?.dueAt).toBe(new Date(NOW.getTime() + 24 * HOUR).toISOString());
  });

  it('makes the list by the rules, most urgent first, each row naming the lead and its panel', async () => {
    const { actions } = await board(converter);
    expect(actions.slice(0, 3).map((a) => [a.opportunityId, a.rule, a.panel])).toEqual([
      [lead.call, 'callback_due', 'calls'],
      [lead.quote, 'quote_expiring', 'quote'],
      [lead.held, 'order_held', 'order'],
    ]);
    // Missing sizings come last.
    expect(actions.slice(3).every((a) => a.rule === 'sizing_missing')).toBe(true);
    const sizing = actions.filter((a) => a.rule === 'sizing_missing').map((a) => a.opportunityId);
    expect(new Set(sizing)).toEqual(new Set([lead.call, lead.stale]));
    // The early lead needs no quote yet, and the sized lead's callback is not due.
    expect(actions.some((a) => a.opportunityId === lead.early)).toBe(false);
    expect(actions.some((a) => a.opportunityId === lead.sized)).toBe(false);
  });

  it('lapses a quote from the list when the moment passes, and shows it expired', async () => {
    const later = new Date(NOW.getTime() + 13 * HOUR);
    const shown = await board(converter, {}, later);
    const quoted = shown.leads.find((l) => l.opportunityId === lead.quote);
    expect(quoted?.quote?.state).toBe('expired');
    expect(shown.actions.some((a) => a.rule === 'quote_expiring')).toBe(false);
  });

  it('shows a team lead the leads of a person of their team, and no one else’s', async () => {
    const theirs = await board(teamLead, { ownerId: converter.id });
    expect(theirs.leads).toHaveLength(6);
    const elsewhere = await board(otherTeamLead, { ownerId: converter.id });
    expect(elsewhere.leads).toEqual([]);
    expect(elsewhere.actions).toEqual([]);
    // A team lead's own board holds only leads they own.
    expect((await board(teamLead)).leads).toEqual([]);
    expect((await board(gm, { ownerId: converter.id })).leads).toHaveLength(6);
  });

  it('shows nothing of another company’s leads', async () => {
    const shown = await board(outsider, { ownerId: converter.id });
    expect(shown.leads).toEqual([]);
  });

  it('narrows to one company when asked, for a person who works in two', async () => {
    const both = await createTestPrincipal('tele_caller_lc', [ENTITY, 3]);
    const here = await newLead(both, 'Two companies here');
    const there = (await run(both, createLead, {
      entityId: 3,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Two companies there ${tag}`, phone: phone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `Converting village ${tag}`, pin: '422001' },
    })) as { id: string };
    const ids = (shown: { leads: { opportunityId: string }[] }) =>
      shown.leads.map((l) => l.opportunityId).sort();
    expect(ids(await board(both))).toEqual([here, there.id].sort());
    expect(ids(await board(both, { entityId: ENTITY }))).toEqual([here]);
    expect(ids(await board(both, { entityId: 3 }))).toEqual([there.id]);
  });

  it('says when there are more leads than the board reads, and shows the newest', async () => {
    const crowd = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
    const over = CONVERTING_BOARD_LIMIT + 1;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const [pipeline] = await tx<{ id: string; stage: string }[]>`
          select p.id, (select s.id from pipeline_stages s where s.pipeline_id = p.id
                         order by s.position limit 1) as stage
            from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
        if (pipeline === undefined) throw new Error('no farmer_pumps pipeline');
        await tx`insert into accounts (id, type, name, created_by)
                 select app.uuid_v7(), 'farm', ${`CNV crowd ${tag} `} || g, ${crowd.id}
                   from generate_series(1, ${over}::int) g`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
                 select app.uuid_v7(), a.id, ${ENTITY}, ${crowd.id}, ${team}, ${crowd.id}
                   from accounts a where a.name like ${`CNV crowd ${tag} %`}`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
                 select app.uuid_v7(), ${ENTITY}, ae.account_id, ${pipeline.id}, ${pipeline.stage},
                        ${crowd.id}, ${team}, ${crowd.id}
                   from account_entities ae join accounts a on a.id = ae.account_id
                  where a.name like ${`CNV crowd ${tag} %`}`;
      }),
    );
    const shown = await board(crowd);
    expect(shown.leads).toHaveLength(CONVERTING_BOARD_LIMIT);
    expect(shown.truncated).toBe(true);
    // One lead fewer is a full board and no more.
    await asMigrator(
      (m) => m`update opportunities set archived_at = now() where id = (
                 select o.id from opportunities o join accounts a on a.id = o.account_id
                  where a.name like ${`CNV crowd ${tag} %`} and o.owner_id = ${crowd.id} limit 1)`,
    );
    const exact = await board(crowd);
    expect(exact.leads).toHaveLength(CONVERTING_BOARD_LIMIT);
    expect(exact.truncated).toBe(false);
  });
});

describe('who the board says is ready for a quote', () => {
  it('names a lead once nothing is missing, to people who may quote, until a quote stands', async () => {
    const owner = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
    const rules = async (who: Principal, id: string) => {
      const { actions } = await board(who, { ownerId: owner.id });
      return actions.filter((a) => a.opportunityId === id).map((a) => [a.rule, a.panel, a.at]);
    };
    const roof = await newLead(owner, 'Ready roof', 'residential_rooftop');
    const office = await newLead(owner, 'Ready office', 'commercial_epc');
    const pump = await newLead(owner, 'Pump sized as a roof');
    for (const id of [roof, office, pump]) await onTier(id);
    await sizeRoof(owner, roof);
    await sizeRoof(owner, pump);

    // Sized, and not at Qualified yet.
    expect(await rules(owner, roof)).toEqual([]);
    await qualify(owner, roof, 'residential_rooftop');
    await qualify(owner, office, 'commercial_epc');
    await qualify(owner, pump);
    // The customers' tier has no price list, which no size answers.
    expect(await rules(owner, roof)).toEqual([]);
    expect(await rules(owner, office)).toEqual([]);

    await asMigrator(
      (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from,
                                        approved_by, approved_at)
               values (${newId()}, ${TIER}, ${ENTITY}, 1, '2026-04-01', ${gm.id}, now())`,
    );
    const ready = [['quote_ready', 'quote', null]];
    expect(await rules(owner, roof)).toEqual(ready);
    // An office's work is quoted without a size, so it is ready and nobody is asked to size it.
    expect(await rules(owner, office)).toEqual(ready);
    // A roof's size says nothing of a pump.
    expect(await rules(owner, pump)).toEqual([['sizing_missing', 'sizing', null]]);

    expect(await rules(teamLead, roof)).toEqual(ready);
    expect(await rules(gm, roof)).toEqual(ready);
    // The same board without the right to make a quote: the lead is there, and not as ready.
    const caller = {
      ...teamLead,
      permissions: teamLead.permissions.filter((grant) => grant.key !== 'sales.quote.create'),
    };
    const seen = await board(caller, { ownerId: owner.id });
    expect(seen.leads.find((l) => l.opportunityId === roof)).toMatchObject({ quoteReady: false });
    expect(seen.actions.some((a) => a.rule === 'quote_ready')).toBe(false);

    await quoteFor(roof, 'draft', new Date(NOW.getTime() + 10 * 24 * HOUR));
    expect(await rules(owner, roof)).toEqual([]);
    expect((await board(owner)).leads.find((l) => l.opportunityId === roof)?.quoteReady).toBe(
      false,
    );
  });

  it('names a pump lead while its pump can be sold, and asks for no size when it cannot', async () => {
    const owner = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
    const id = await newLead(owner, 'Sized pump');
    await qualify(owner, id);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into price_tiers (id, code, name)
                 values (${SOLD.tier}, ${`t_conv_pump_${tag}`}, 'Converting pump test tier')`;
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
                 values (${SOLD.list}, ${SOLD.tier}, ${ENTITY}, 1, '2026-04-01', ${gm.id}, now())`;
        await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json)
                 values (${SOLD.pump}, ${`CNV-${SOLD.pump}`}, 'Converting test pump', 'pump',
                         ${`9${testPhone().slice(-7)}`}, 'nos', false, '{}'::jsonb)`;
        await tx`alter table price_list_items disable trigger price_list_items_log_change`;
        await tx`insert into price_list_items (id, price_list_id, item_id, price)
                 values (${newId()}, ${SOLD.list}, ${SOLD.pump}, 50000.00)`;
        await tx`alter table price_list_items enable trigger price_list_items_log_change`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
                 values (${newId()}, ${SOLD.pump}, 12.00, '2026-04-01', 'converting test')`;
        await tx`update accounts set tier_id = ${SOLD.tier}
                  where id = (select account_id from opportunities where id = ${id})`;
        await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                      in_bounds, reasons_json, engine_version, item_id, created_by)
                 values (${newId()}, ${ENTITY}, ${id}, 'pump', '{}'::jsonb, '{}'::jsonb, true,
                         '[]'::jsonb, '2', ${SOLD.pump}, ${owner.id})`;
      }),
    );
    const { leads, actions } = await board(owner);
    expect(leads).toMatchObject([{ opportunityId: id, sizeGap: null, quoteReady: true }]);
    expect(actions.map((a) => a.rule)).toEqual(['quote_ready']);

    // Off sale: the size still holds, so the list neither calls the lead ready nor asks to size it.
    await asMigrator((m) => m`update items set is_active = false where id = ${SOLD.pump}`);
    const off = await board(owner);
    expect(off.leads).toMatchObject([{ sizeGap: null, quoteReady: false }]);
    expect(off.actions).toEqual([]);
    // The lead's own page says what stands in the way.
    const page = await asPrincipal(owner, (ctx) =>
      loadLeadPage(ctx, { entityId: ENTITY, opportunityId: id }, NOW),
    );
    expect(page.readiness).toEqual({ state: 'missing', gaps: ['pump_unavailable'] });
    expect(page.sizeGap).toBeNull();
  });
});
