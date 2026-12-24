import {
  AGENT_PRINCIPAL_IDS,
  newId,
  type LeadPageDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  stageId,
  testPhone,
  testTag,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { logCall } from '../../src/commands/calls/log-call';
import { createLead } from '../../src/commands/crm/create-lead';
import { loseOpportunity } from '../../src/commands/crm/lose-opportunity';
import { moveOpportunityStage } from '../../src/commands/crm/move-opportunity-stage';
import { nurtureOpportunity } from '../../src/commands/crm/nurture-opportunity';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { customerScope } from '../../src/queries/across-companies';
import { loadLeadPage } from '../../src/queries/crm/lead-page';

// A lead's own page (docs/runs/phase7/vs-leads.md, read R1): who may open it and what each may do
// there, by role and company, and what it says of the lead. The leads are company 3's, in its
// rooftop pipeline, with people, a price tier and a price list of this run's own.

const E = 3;
const PIPELINE = 'residential_rooftop';
const stage = (n: number) => stageId(2, n);
const HOUR = 3_600_000;
const NOW = new Date();
const ist = (local: string): Date => new Date(`${local}+05:30`);
const TIER = newId();
const LIST = newId();
const tag = testTag(8);

let team: string;
let owner: Principal;
let gm: Principal;

function run<T>(who: Principal, command: AnyCommand, input: unknown, now = NOW): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox, now }, input),
  ) as Promise<T>;
}

interface Ref {
  entityId: number;
  opportunityId: string;
}

async function newLead(who: Principal = owner, name = 'Lead page customer'): Promise<Ref> {
  const { id } = await run<{ id: string }>(who, createLead, {
    entityId: E,
    pipelineKey: PIPELINE,
    contact: { name, phone: testPhone(), preferredLanguage: 'en' },
    account: { type: 'household' },
    sourceCode: 'walk_in',
    site: { type: 'rooftop', village: `Page village ${tag}`, pin: '303604' },
  });
  await asMigrator(
    (m) => m`update accounts set tier_id = ${TIER}
              where id = (select account_id from opportunities where id = ${id})`,
  );
  return { entityId: E, opportunityId: id };
}

const move = (lead: Ref, n: number) =>
  run(owner, moveOpportunityStage, { ...lead, stageId: stage(n) });

const sizeRoof = (lead: Ref) =>
  run(owner, recordSizing, {
    ...lead,
    sizing: {
      kind: 'rooftop',
      inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
    },
  });

async function quoteFor(lead: Ref, state: string, validUntil: Date, ago = 0): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                 state, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                 created_by, created_at, withdrawn_reason)
             select ${id}, ${E}, ${`LPG/${id}`}, '2098-99', o.id, o.account_id, ${TIER}, ${LIST}, 'none',
                    '08', 'intra', ${validUntil}, ${state}, 1000, 0, 0, 0, 0, 0, 1000, ${owner.id},
                    ${new Date(NOW.getTime() - ago)}, ${state === 'withdrawn' ? 'Made for the wrong roof' : null}
               from opportunities o where o.id = ${lead.opportunityId}`,
  );
  return id;
}

async function holdOrder(lead: Ref, quoteId: string): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                                       tier_id, price_list_id, place_of_supply_state, supply_kind, state,
                                       credit_held_at, credit_hold_reason, credit_hold_json, subtotal, cgst,
                                       sgst, igst, tax_total, round_off, grand_total, created_by)
             select ${newId()}, ${E}, ${`LPG/SO/${quoteId}`}, '2098-99', ${quoteId}, o.id, o.account_id,
                    ${TIER}, ${LIST}, '08', 'intra', 'draft', now(), 'credit_limit_missing', '{}'::jsonb,
                    5000, 0, 0, 0, 0, 0, 5000, ${owner.id}
               from opportunities o where o.id = ${lead.opportunityId}`,
  );
}

async function chat(lead: Ref, lastInboundAt: Date): Promise<void> {
  const { channelId } = await whatsappChannel(E);
  await asMigrator(
    (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                           opportunity_id, last_inbound_at, created_by)
             select ${newId()}, ${E}, ${channelId}, ${`91${testPhone()}`}, o.account_id, o.id,
                    ${lastInboundAt}, ${owner.id}
               from opportunities o where o.id = ${lead.opportunityId}`,
  );
}

const load = (who: Principal, lead: Ref, now = NOW): Promise<LeadPageDto> =>
  asPrincipal(who, (ctx) => loadLeadPage(ctx, lead, now));
const allowed = (page: LeadPageDto): string =>
  Object.entries(page.can)
    .flatMap(([key, may]) => (may ? [key] : []))
    .join(' ');
const missing = (who: Principal, lead: Ref) =>
  expect(load(who, lead)).rejects.toMatchObject({
    code: 'not_found',
    details: { reason: 'lead_missing' },
  });

beforeAll(async () => {
  team = await createTestTeam(E, 'lead page team');
  owner = await createTestPrincipal('tele_caller_lc', [E], { teamId: team });
  gm = await createTestPrincipal('general_manager', [E]);
  await asMigrator(async (m) => {
    await m`insert into price_tiers (id, code, name)
            values (${TIER}, ${`t_lead_page_${tag}`}, 'Lead page test tier')`;
    await m`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
            values (${LIST}, ${TIER}, ${E}, 1, '2026-04-01', ${gm.id}, now())`;
  });
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from sales_orders where price_list_id = ${LIST}`;
      await tx`delete from quotes where price_list_id = ${LIST}`;
      await tx`update price_lists set archived_at = now() where id = ${LIST}`;
      await tx`update price_tiers set is_active = false, archived_at = now() where id = ${TIER}`;
    }),
  );
  await closeDb();
});

describe('who opens a lead’s page', () => {
  let lead: Ref;
  beforeAll(async () => {
    lead = await newLead();
    await chat(lead, new Date(NOW.getTime() - HOUR));
  });

  const everything = 'log write assign quote message';
  it.each([
    ['executive', false, everything],
    ['general_manager', false, everything],
    ['sales_team_lead', true, everything],
    ['accounts', false, ''],
    ['project_manager', false, ''],
  ] as const)('%s reads it, and may: %#', async (role, inTeam, may) => {
    const who = await createTestPrincipal(role, [E], inTeam ? { teamId: team } : {});
    const page = await load(who, lead);
    expect(page.customerName).toBe('Lead page customer');
    expect(allowed(page)).toBe(may);
    // A reader who logs no calls is told no outcomes, and one who makes no quotes nothing of them.
    expect(page.dispositions.length > 0).toBe(may !== '');
    expect(page.readiness === null).toBe(may === '');
    expect(page.counts.chats).toBe(1);
  });

  it.each([
    ['tele_caller_cc', 'log write message'],
    ['tele_caller_lc', 'log write quote message'],
    ['store_manager', 'log write quote message'],
  ] as const)('%s opens a lead of their own, and may: %s', async (role, may) => {
    const who = await createTestPrincipal(role, [E], { teamId: team });
    const own = await newLead(who);
    await chat(own, NOW);
    expect(allowed(await load(who, own))).toBe(may);
    await missing(who, lead);
  });

  it('says the same of every lead a person may not see: there is none', async () => {
    const otherTeam = await createTestTeam(E, 'lead page other team');
    await missing(await createTestPrincipal('sales_team_lead', [E], { teamId: otherTeam }), lead);
    // Another company's people, whether they ask in their own company or in this one.
    const abroad = await createTestPrincipal('general_manager', [1]);
    await missing(abroad, lead);
    await missing(abroad, { ...lead, entityId: 1 });
    // A company the lead is not of, for a person who works in both.
    const both = await createTestPrincipal('general_manager', [1, E]);
    await missing(both, { ...lead, entityId: 1 });
    await missing(gm, { entityId: E, opportunityId: newId() });
    const archived = await newLead();
    await asMigrator(
      (m) => m`update opportunities set archived_at = now() where id = ${archived.opportunityId}`,
    );
    await missing(gm, archived);
  });

  it('opens for a lead of two companies with the team they lead in its company', async () => {
    const other = await createTestTeam(1, 'lead page abroad');
    const inThisTeam = (teamId: string) =>
      createTestPrincipal('sales_team_lead', [1, E], {
        entityTeams: [
          { entityId: 1, teamId: other },
          { entityId: E, teamId },
        ],
      });
    const read = (who: Principal, ref: Ref) =>
      withRequestContext(who, customerScope(who, ref.entityId), (ctx) => loadLeadPage(ctx, ref));
    const page = await read(await inThisTeam(team), lead);
    expect(allowed(page)).toBe('log write assign quote message');
    const stranger = await inThisTeam(await createTestTeam(E, 'lead page elsewhere'));
    // The last is a company the reader does not work in at all.
    for (const ref of [lead, { ...lead, entityId: 1 }, { ...lead, entityId: 2 }]) {
      await expect(read(stranger, ref)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'lead_missing' },
      });
    }
  });

  it.each(['hr_admin', 'field_engineer', 'inventory_manager'] as const)(
    'is refused to %s, who sees no leads',
    async (role: RoleKey) => {
      const who = await createTestPrincipal(role, [E]);
      await expect(load(who, lead)).rejects.toMatchObject({ code: 'forbidden' });
    },
  );

  it('is refused to an assistant, whatever it holds', async () => {
    const agent = principalFor('agent:copilot', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:copilot'],
      permissions: gm.permissions,
    });
    await expect(load(agent, lead)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('takes a lead by its company and id alone', async () => {
    await expect(
      asPrincipal(gm, (ctx) => loadLeadPage(ctx, { ...lead, tab: 'calls' })),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('what the page says of a lead', () => {
  it('a new lead: where it came from, its stages and its first call', async () => {
    const lead = await newLead(owner, `New ${tag}`);
    const page = await load(owner, lead);
    expect(page).toMatchObject({
      customerName: `New ${tag}`,
      contactName: `New ${tag}`,
      state: 'open',
      village: `Page village ${tag}`,
      language: 'en',
      source: 'Walk-in',
      segment: PIPELINE,
      consentWithdrawn: false,
      owner: { id: owner.id },
      sizing: 'none',
      size: null,
      sizeGap: 'size_missing',
      quotes: [],
      readiness: { state: 'too_early', gaps: [] },
      heldOrder: null,
      sold: false,
      nextCall: null,
      lastContact: null,
      counts: { sizes: 0, calls: 0, chats: 0 },
      attempts: 0,
      lostReason: null,
      nurtureReason: null,
      reopenUntil: null,
      waitsFor: { kind: 'first_call', at: page.createdAt },
    });
    expect(page.phoneLast4).toMatch(/^\d{4}$/);
    expect(JSON.stringify(page)).not.toMatch(/\+91\d/);
    expect(page.stages.filter((s) => s.reached)).toEqual([
      expect.objectContaining({ id: stage(1), current: true, reachedAt: page.createdAt }),
    ]);
    expect(page.stages.every((s) => s.kind === 'open')).toBe(true);
    expect(page.recentActivity.map((a) => a.type)).toContain('lead_created');
  });

  it('a lead at Qualified: its size, then its quote, then the order that is held', async () => {
    const lead = await newLead();
    await move(lead, 2);
    await move(lead, 3);
    const unsized = await load(owner, lead);
    expect(unsized.waitsFor).toEqual({ kind: 'sizing_missing', at: null, late: false });
    expect(unsized.readiness).toEqual({ state: 'missing', gaps: ['size_missing'] });
    const days = unsized.stages.map((s) => s.reachedAt !== null);
    expect(days.slice(0, 4)).toEqual([true, true, true, false]);

    await sizeRoof(lead);
    const sized = await load(owner, lead);
    expect(sized).toMatchObject({
      sizing: 'current',
      size: { kind: 'rooftop' },
      sizeGap: null,
      readiness: { state: 'ready', gaps: [] },
      waitsFor: { kind: 'quote_ready' },
      counts: { sizes: 1 },
    });
    // Accounts reads the same lead and is not told of a quote only others can make.
    const accounts = await createTestPrincipal('accounts', [E]);
    expect(await load(accounts, lead)).toMatchObject({ readiness: null, waitsFor: null });

    // The live quote stands before a newer one that was withdrawn.
    const sent = await quoteFor(lead, 'sent', new Date(NOW.getTime() + 90 * HOUR), HOUR);
    const old = await quoteFor(lead, 'sent', new Date(NOW.getTime() - HOUR), 2 * HOUR);
    const withdrawn = await quoteFor(lead, 'withdrawn', new Date(NOW.getTime() + 90 * HOUR));
    const quoted = await load(accounts, lead);
    expect(quoted.quotes.map((q) => [q.id, q.state])).toEqual([
      [sent, 'sent'],
      [old, 'expired'],
      [withdrawn, 'withdrawn'],
    ]);
    expect(quoted.waitsFor?.kind).toBe('quote_answer');
    expect((await load(owner, lead)).readiness).toEqual({ state: 'quoted', gaps: [] });

    await holdOrder(lead, sent);
    const held = await load(accounts, lead);
    expect(held.waitsFor?.kind).toBe('order_held');
    expect(held.heldOrder).toMatchObject({ grandTotal: '5000.00' });
    expect(held.sold).toBe(false);
    await asMigrator(
      (m) =>
        m`update quotes set state = 'accepted', accepted_via = 'whatsapp_reply' where id = ${sent}`,
    );
    expect((await load(accounts, lead)).sold).toBe(true);
  });

  it('the last contact: the newest of a logged call and the customer’s own message', async () => {
    const lead = await newLead();
    const at = ist('2030-03-05T10:00:00');
    const before = await load(owner, lead, at);
    const retry = before.dispositions.find((d) => d.nextAction === 'retry');
    if (retry === undefined) throw new Error('the company has no retry outcome');
    await run(owner, logCall, { ...lead, dispositionId: retry.id }, at);
    const called = await load(owner, lead, ist('2030-03-05T10:05:00'));
    expect(called).toMatchObject({
      attempts: 1,
      counts: { calls: 1 },
      lastContact: { kind: 'call', at: at.toISOString(), outcome: retry.label },
      nextCall: { kind: 'callback' },
      waitsFor: { kind: 'call_set', at: called.nextCall?.dueAt },
    });
    // The tasks and the stage the call wrote would push earlier calls out of the few rows.
    expect(called.recentActivity.map((a) => a.type)).toEqual(['call_logged', 'lead_created']);
    expect(retry.effect).toEqual({ kind: 'calls_again', at: called.nextCall?.dueAt });

    const wrote = ist('2030-03-05T12:00:00');
    await chat(lead, ist('2030-03-05T09:00:00'));
    expect((await load(owner, lead, wrote)).lastContact?.kind).toBe('call');
    await chat(lead, wrote);
    expect(await load(owner, lead, wrote)).toMatchObject({
      lastContact: { kind: 'message', at: wrote.toISOString() },
      counts: { chats: 2 },
    });
  });

  it('who looks after it, and whether that is the reader', async () => {
    const lead = await newLead();
    expect((await load(owner, lead)).owner).toMatchObject({ id: owner.id, isReader: true });
    expect((await load(gm, lead)).owner).toMatchObject({ id: owner.id, isReader: false });
  });

  it('the chats of its own company, and the sizes people made', async () => {
    const lead = await newLead();
    await chat(lead, new Date(NOW.getTime() - HOUR));
    await sizeRoof(lead);
    const { channelId } = await whatsappChannel(2);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // The same customer of another company of the reader's, where they wrote too.
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
                 select ${newId()}, o.account_id, 2, ${owner.id} from opportunities o where o.id = ${lead.opportunityId}`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, last_inbound_at, created_by)
                 select ${newId()}, 2, ${channelId}, ${`91${testPhone()}`}, o.account_id, ${NOW}, ${owner.id}
                   from opportunities o where o.id = ${lead.opportunityId}`;
        // An assistant's proposal beside the size a person recorded.
        await tx`insert into sizings
                 select (jsonb_populate_record(null::sizings, to_jsonb(s) || jsonb_build_object(
                          'id', ${newId()}::text,
                          'created_by', ${AGENT_PRINCIPAL_IDS['agent:sizing']}::text))).*
                   from sizings s where s.opportunity_id = ${lead.opportunityId}`;
      }),
    );
    const both = await createTestPrincipal('general_manager', [2, E]);
    const page = await load(both, lead);
    expect(page.counts).toEqual({ sizes: 1, calls: 0, chats: 1 });
    expect(page.lastContact?.at).not.toBe(NOW.toISOString());
  });

  it('a lead put aside, and one closed that can be opened again for a while', async () => {
    const lead = await newLead();
    await move(lead, 2);
    await run(owner, nurtureOpportunity, { ...lead, reasonCode: 'waiting_for_funds' });
    const aside = await load(owner, lead);
    expect(aside).toMatchObject({
      state: 'nurture',
      nurtureReason: 'waiting_for_funds',
      readiness: { state: 'later', gaps: [] },
      nextCall: { kind: 'nurture' },
      waitsFor: { kind: 'follow_up', at: aside.nextCall?.dueAt },
      can: { log: true, quote: false },
    });

    await run(owner, loseOpportunity, { ...lead, reasonCode: 'price_too_high' });
    const lost = await load(owner, lead);
    expect(lost).toMatchObject({
      state: 'lost',
      lostReason: 'price_too_high',
      nurtureReason: null,
      readiness: { state: 'closed', gaps: [] },
      waitsFor: null,
      dispositions: [],
      can: { log: false, write: true, assign: false, quote: false },
    });
    expect(lost.stages.at(-1)).toMatchObject({ kind: 'lost', current: true });
    expect(
      lost.stages
        .filter((s) => s.reached)
        .map((s) => s.id)
        .slice(0, 2),
    ).toEqual([stage(1), stage(2)]);
    const until = new Date(lost.reopenUntil ?? 0);
    expect(until.getTime()).toBeGreaterThan(NOW.getTime());
    expect((await load(owner, lead, until)).reopenUntil).toBe(lost.reopenUntil);
    expect((await load(owner, lead, new Date(until.getTime() + 1))).reopenUntil).toBeNull();
    // Only a person who may open it again is told until when.
    const accounts = await createTestPrincipal('accounts', [E]);
    expect((await load(accounts, lead)).reopenUntil).toBeNull();
  });

  it('a lead nobody has waits for a person', async () => {
    const lead = await newLead();
    await asMigrator(
      (m) => m`update opportunities set owner_id = null where id = ${lead.opportunityId}`,
    );
    const page = await load(gm, lead);
    expect(page.owner).toBeNull();
    expect(page.waitsFor).toMatchObject({ kind: 'owner', at: page.createdAt });
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${owner.id} where id = ${lead.opportunityId}`,
    );
  });
});
