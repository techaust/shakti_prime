import {
  AGENT_PRINCIPAL_IDS,
  DOCUMENT_REQUIREMENT_KEYS,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  type AgentProposalFiguresDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  whatsappCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAgentWeeks } from '../../src/queries/agents/record-weeks';
import {
  loadOrchestratorSample,
  loadOrchestratorShadowReport,
  loadSizingSample,
  loadSizingShadowReport,
} from '../../src/queries/agents/shadow-pack';
import { freePeriod } from '../fixtures/free-period';

// G6 (docs/runs/phase6/g6-phase6-exit.md point 11): the Sizing & Quote agent's and the Project
// Orchestrator's shadow figures and review samples on Postgres, as G2's shadow-pack suite seeds
// its rows: straight into one period of the past that holds no agent run yet (30 days between 2011
// and 2017), in company 4, with company 1's rows of the same period beside them that must never be
// counted. Each proposal is recorded in Shadow; what people did is written beside it as
// a person's own quote, visit or request for papers. Every name and number here is made up.

const E = 4;
const OTHER = 1;
const QUOTE = 'sales.quote.create';
const { visit: VISIT, documents: DOCUMENTS, sla: SLA } = ORCHESTRATOR_ACTION_TYPES;
const SIZING = 'agent:sizing' as const;
const ORCHESTRATOR = 'agent:orchestrator' as const;

/** 30 days in India in which neither company has an agent run (`shadow-pack.test.ts`'s years). */
let FROM: string;
let TO: string;
let T0: number;
/** A time `minutes` into the period. */
const at = (minutes: number): string => new Date(T0 + minutes * 60_000).toISOString();
const DAY_MIN = 24 * 60;

let executive: Principal;
let gm: Principal;
let caller: Principal;
let person: Principal;
let engineer: Principal;
const items = { pump: newId(), cable: newId() };
const ITEM_NAMES = { pump: 'G6 shadow test pump', cable: 'G6 shadow test cable' };

/** A lead of the company with a customer of its own, made straight in the database. */
async function lead(entityId = E, state = 'open'): Promise<string> {
  const c = await whatsappCustomer(entityId);
  if (state !== 'open') {
    await asMigrator(
      (m) => m`update opportunities set state = ${state} where id = ${c.opportunityId}`,
    );
  }
  return c.opportunityId;
}

/** One proposal of the agent recorded in Shadow at `minutes` into the period. */
async function shadowed(
  agent: typeof SIZING | typeof ORCHESTRATOR,
  actionType: string,
  minutes: number,
  input: Record<string, unknown>,
  entityId = E,
): Promise<string> {
  const runId = newId();
  const id = newId();
  await asMigrator(async (m) => {
    await m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type,
                                    cost_paise, outcome, request_id, created_at)
             values (${runId}, ${entityId}, ${agent}, ${AGENT_PRINCIPAL_IDS[agent]}, 'g6_shadow_test',
                     ${actionType}, 3, 'shadowed', ${newId()}, ${at(minutes)})`;
    await m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json,
                                       autonomy, state, created_at, created_by)
             values (${id}, ${entityId}, ${runId}, ${agent}, ${actionType}, ${m.json(input)},
                     'shadow', 'shadowed', ${at(minutes)}, ${AGENT_PRINCIPAL_IDS[agent]})`;
  });
  return id;
}

/** A person's own draft quote on the lead at `minutes`, with these lines (as stored). */
async function personQuote(
  opportunityId: string,
  minutes: number,
  lines: { itemId: string; name: string; qty: string }[],
): Promise<void> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [o] = await tx<{ account_id: string }[]>`
        select account_id from opportunities where id = ${opportunityId}`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                   price_list_id, scheme, place_of_supply_state, supply_kind,
                                   valid_until, state, subtotal, cgst, sgst, igst, tax_total,
                                   round_off, grand_total, created_at, created_by, updated_by)
        values (${id}, ${E}, ${`G6S/${id.slice(-12)}`}, '2015-16', ${opportunityId},
                ${o?.account_id ?? ''}, ${newId()}, ${newId()}, 'none', '08', 'intra',
                ${at(minutes)}::timestamptz + interval '15 days', 'draft', 0, 0, 0, 0, 0, 0, 0,
                ${at(minutes)}, ${person.id}, ${person.id})`;
      for (const [i, line] of lines.entries()) {
        await tx`insert into quote_lines (id, entity_id, quote_id, position, item_id, sku, description,
                                          unit, qty, unit_price, taxable_value, cgst, sgst, igst,
                                          line_total, tax_rate_id, tax_rate_pct)
          values (${newId()}, ${E}, ${id}, ${i + 1}, ${line.itemId}, ${`G6S-${String(i)}`},
                  ${line.name}, 'nos', ${line.qty}, 0, 0, 0, 0, 0, 0, ${newId()}, 12)`;
      }
    }),
  );
}

interface Project {
  projectId: string;
  surveyId: string;
  accountId: string;
}

/** A project of the company with a customer of its own and its survey step. */
async function project(): Promise<Project> {
  const c = await whatsappCustomer(E);
  const projectId = newId();
  const surveyId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, owner_id, created_at, state_changed_at, created_by)
        values (${projectId}, ${E}, ${`G6S/PRJ/${projectId.slice(-8)}`}, '2015-16', ${newId()},
                ${c.accountId}, 'farmer_pumps', 'none', 'standard', 'active', ${person.id},
                ${at(0)}, ${at(0)}, ${person.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${surveyId}, ${E}, ${projectId}, 1, 'survey')`;
    }),
  );
  return { projectId, surveyId, accountId: c.accountId };
}

/** A visit for the project's survey on day `day` of the period at `hour` in India. */
const visitInput = (p: Project, day: number, hour = 10) => ({
  entityId: E,
  projectId: p.projectId,
  milestoneId: p.surveyId,
  engineerId: engineer.id,
  startsAt: new Date(T0 + (day * 24 + hour) * 3_600_000).toISOString(),
  endsAt: new Date(T0 + (day * 24 + hour + 2) * 3_600_000).toISOString(),
});

/** A person's own visit for the step, made at `minutes`. */
async function personVisit(p: Project, minutes: number, day: number, hour: number): Promise<void> {
  const v = visitInput(p, day, hour);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                                           starts_at, ends_at, state, proposed_by, created_at, created_by)
        values (${newId()}, ${E}, ${p.projectId}, ${p.surveyId}, ${engineer.id}, ${v.startsAt},
                ${v.endsAt}, 'proposed', ${person.id}, ${at(minutes)}, ${person.id})`;
    }),
  );
}

let ids: Record<string, string>;

beforeAll(async () => {
  ({ from: FROM, to: TO } = await freePeriod({
    entityIds: [E, OTHER],
    days: 30,
    first: '2011-01-02',
    last: '2017-04-18',
  }));
  T0 = Date.parse(`${FROM}T00:00:00+05:30`);
  executive = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  caller = await createTestPrincipal('tele_caller_cc', [E]);
  const user = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
    name: 'G6 shadow test manager',
  });
  person = principalFor('project_manager', [E], { id: user.id });
  const eng = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
    name: 'G6 shadow test engineer',
  });
  engineer = principalFor('field_engineer', [E], { id: eng.id });
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit) values
      (${items.pump}, ${`G6S-P-${items.pump.slice(-8)}`}, ${ITEM_NAMES.pump}, 'pump', '8413', 'nos'),
      (${items.cable}, ${`G6S-C-${items.cable.slice(-8)}`}, ${ITEM_NAMES.cable}, 'cable', '8544', 'metre')`,
  );
  const lines = (cable: string) => [
    { itemId: items.pump, qty: '1', worksContract: false },
    { itemId: items.cable, qty: cable, worksContract: false },
  ];
  const quoteInput = (opportunityId: string, cable = '30') => ({
    entityId: E,
    opportunityId,
    scheme: 'none',
    lines: lines(cable),
  });
  const stored = (cable: string) => [
    { itemId: items.pump, name: ITEM_NAMES.pump, qty: '1.000' },
    { itemId: items.cable, name: ITEM_NAMES.cable, qty: cable },
  ];
  // The Sizing agent: the same lines, other lines, a lead lost without a quote, a quote too late.
  const [l1, l2, l3, l4] = [await lead(), await lead(), await lead(E, 'lost'), await lead()];
  const s1 = await shadowed(SIZING, QUOTE, 60, quoteInput(l1));
  await personQuote(l1, 120, stored('30.000'));
  const s2 = await shadowed(SIZING, QUOTE, 2 * DAY_MIN, quoteInput(l2));
  await personQuote(l2, 2 * DAY_MIN + 60, stored('35.000'));
  const s3 = await shadowed(SIZING, QUOTE, 4 * DAY_MIN, quoteInput(l3));
  const s4 = await shadowed(SIZING, QUOTE, 6 * DAY_MIN, quoteInput(l4));
  await personQuote(l4, 9 * DAY_MIN, stored('30.000'));
  // Company 1's proposal of the same period, never counted.
  await shadowed(SIZING, QUOTE, 60, quoteInput(await lead(OTHER)), OTHER);

  // The Orchestrator: a visit the same day with the same engineer, one at another time, a step
  // done without one, and one with nothing yet; papers asked for, and not; a late-step alert.
  const [p1, p2, p3, p4] = [await project(), await project(), await project(), await project()];
  const v1 = await shadowed(ORCHESTRATOR, VISIT, 60, visitInput(p1, 3));
  await personVisit(p1, 90, 3, 15);
  const v2 = await shadowed(ORCHESTRATOR, VISIT, 2 * DAY_MIN, visitInput(p2, 5));
  await personVisit(p2, 2 * DAY_MIN + 30, 6, 10);
  const v3 = await shadowed(ORCHESTRATOR, VISIT, 4 * DAY_MIN, visitInput(p3, 8));
  // The step done as a row alone, without the checks of the steps before it.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update project_milestones set state = 'done', done_at = ${at(5 * DAY_MIN)},
                 done_by = ${person.id} where id = ${p3.surveyId}`;
    }),
  );
  const v4 = await shadowed(ORCHESTRATOR, VISIT, 6 * DAY_MIN, visitInput(p4, 10));
  const d1 = await shadowed(ORCHESTRATOR, DOCUMENTS, 120, {
    entityId: E,
    projectId: p1.projectId,
    stepKey: 'survey',
  });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                              requirement_keys, requested_on, requested_at,
                                              requested_by)
        values (${newId()}, ${E}, ${p1.projectId}, ${p1.accountId}, 'survey',
                ${[DOCUMENT_REQUIREMENT_KEYS[0]]}, ${FROM}, ${at(240)}, ${person.id})`;
    }),
  );
  const d2 = await shadowed(ORCHESTRATOR, DOCUMENTS, 2 * DAY_MIN + 120, {
    entityId: E,
    projectId: p2.projectId,
    stepKey: 'survey',
  });
  const a1 = await shadowed(ORCHESTRATOR, SLA, 180, {
    entityId: E,
    projectId: p1.projectId,
    milestoneId: p1.surveyId,
  });
  // A step of the Executive's own, with the title they gave it, late too.
  const ownStepId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, title)
        values (${ownStepId}, ${E}, ${p4.projectId}, 2, 'survey_custom', 'Second site survey')`;
    }),
  );
  const a2 = await shadowed(ORCHESTRATOR, SLA, 7 * DAY_MIN, {
    entityId: E,
    projectId: p4.projectId,
    milestoneId: ownStepId,
  });
  ids = { s1, s2, s3, s4, v1, v2, v3, v4, d1, d2, a1, a2 };
});

afterAll(closeDb);

const ask = <T>(who: Principal, query: (ctx: never, input: unknown) => Promise<T>, entityId = E) =>
  asPrincipal(who, (context) => query(context as never, { entityId, from: FROM, to: TO }));

const figuresOf = (rows: readonly AgentProposalFiguresDto[], actionType: string) =>
  rows.find((r) => r.actionType === actionType);

describe('the Sizing & Quote agent’s shadow figures', () => {
  it('compares each draft quote with the quote a person made on the lead', async () => {
    const report = await ask(executive, loadSizingShadowReport);
    expect(report).toMatchObject({ entityId: E, from: FROM, to: TO, compared: true });
    expect(report.proposals.map((p) => p.actionType)).toEqual([QUOTE]);
    expect(figuresOf(report.proposals, QUOTE)).toMatchObject({
      proposals: 4,
      shadowed: 4,
      decided: 0,
      agreed: 1,
      edited: 1,
      disagreed: 1,
      open: 1,
    });
    // Its runs' spend over the four leads it worked on.
    expect(report.spend).toMatchObject({ runs: 4, leads: 4 });
  });

  it('shows each draft beside the person’s quote in the review sample, oldest first', async () => {
    const sample = await ask(executive, loadSizingSample);
    expect(sample.items.map((i) => i.actionId)).toEqual([ids.s1, ids.s2, ids.s3, ids.s4]);
    expect(sample.items[0]).toMatchObject({
      actionType: QUOTE,
      projectId: null,
      agreement: 'agree',
      draft: {
        kind: 'quote',
        lines: [
          { name: ITEM_NAMES.pump, qty: '1' },
          { name: ITEM_NAMES.cable, qty: '30' },
        ],
      },
      did: {
        kind: 'quote',
        lines: [
          { name: ITEM_NAMES.pump, qty: '1' },
          { name: ITEM_NAMES.cable, qty: '30' },
        ],
      },
    });
    expect(sample.items[1]).toMatchObject({ agreement: 'edited', did: { kind: 'quote' } });
    expect(sample.items[2]).toMatchObject({ agreement: 'disagree', did: null });
    expect(sample.items[3]).toMatchObject({ agreement: 'open', did: null });
  });
});

describe('the Project Orchestrator’s shadow figures', () => {
  it('compares visits and requests for papers with what people did, and leaves alerts open', async () => {
    const report = await ask(gm, loadOrchestratorShadowReport);
    expect(report).toMatchObject({ entityId: E, compared: true, spend: null });
    expect(report.proposals.map((p) => p.actionType)).toEqual([VISIT, DOCUMENTS, SLA]);
    expect(figuresOf(report.proposals, VISIT)).toMatchObject({
      proposals: 4,
      agreed: 1,
      edited: 1,
      disagreed: 1,
      open: 1,
    });
    expect(figuresOf(report.proposals, DOCUMENTS)).toMatchObject({
      proposals: 2,
      agreed: 1,
      open: 1,
    });
    expect(figuresOf(report.proposals, SLA)).toMatchObject({ proposals: 2, open: 2, agreed: 0 });
  });

  it('shows each suggestion beside what people did for the step', async () => {
    const sample = await ask(executive, loadOrchestratorSample);
    const item = (id: string | undefined) => sample.items.find((i) => i.actionId === id);
    expect(sample.items).toHaveLength(8);
    expect(item(ids.v1)).toMatchObject({
      projectId: expect.any(String) as string,
      opportunityId: null,
      customerName: expect.any(String) as string,
      agreement: 'agree',
      draft: { kind: 'visit', engineerName: 'G6 shadow test engineer', crewName: null },
      did: { kind: 'visit', engineerName: 'G6 shadow test engineer' },
    });
    expect(item(ids.v2)).toMatchObject({ agreement: 'edited' });
    expect(item(ids.v3)).toMatchObject({ agreement: 'disagree', did: null });
    expect(item(ids.d1)).toMatchObject({
      agreement: 'agree',
      draft: { kind: 'documents', stepKey: 'survey' },
      did: { kind: 'documents' },
    });
    expect(item(ids.a1)).toMatchObject({
      agreement: 'open',
      draft: { kind: 'alert', stepKey: 'survey', stepTitle: null },
      did: null,
    });
    // A step of the Executive's own is named by its title, never by its key.
    expect(item(ids.a2)).toMatchObject({
      agreement: 'open',
      draft: { kind: 'alert', stepKey: 'survey_custom', stepTitle: 'Second site survey' },
      did: null,
    });
  });
});

describe('the record week by week', () => {
  const weeks = (who: Principal, agent: string) =>
    ask(who, (ctx, input) => loadAgentWeeks(ctx, { ...(input as object), agent }));

  it.each([
    [SIZING, loadSizingShadowReport],
    [ORCHESTRATOR, loadOrchestratorShadowReport],
  ] as const)('adds up to the report’s own figures: %s', async (agent, report) => {
    const figures = (await ask(executive, report)).proposals;
    const sum = (of: (p: AgentProposalFiguresDto) => number) =>
      figures.reduce((total, p) => total + of(p), 0);
    const { weeks: rows, compared } = await weeks(executive, agent);
    expect(compared).toBe(true);
    expect(rows.reduce((n, w) => n + w.practice.compared, 0)).toBe(
      sum((p) => p.agreed + p.edited + p.disagreed),
    );
    expect(rows.reduce((n, w) => n + w.practice.same, 0)).toBe(sum((p) => p.agreed));
    // Every week of the period is there, and one with nothing to divide is a gap, never 0 %.
    expect(rows.length).toBeGreaterThanOrEqual(5);
    const last = rows.at(-1);
    expect(last?.practice).toEqual({ compared: 0, same: 0, share: null });
    expect(rows.every((w) => w.approvals.share === null)).toBe(true);
  });

  it('compares nothing for a viewer without the audit trail, and is open to a General Manager', async () => {
    const withoutAudit: Principal = {
      ...executive,
      permissions: executive.permissions.filter((g) => g.key !== 'audit.read'),
    };
    const plain = await weeks(withoutAudit, SIZING);
    expect(plain.compared).toBe(false);
    expect(plain.weeks.every((w) => w.practice.share === null)).toBe(true);
    expect((await weeks(gm, SIZING)).weeks).toEqual((await weeks(executive, SIZING)).weeks);
  });
});

describe('who reads them', () => {
  it('compares nothing for a viewer without the audit trail', async () => {
    const withoutAudit: Principal = {
      ...executive,
      permissions: executive.permissions.filter((g) => g.key !== 'audit.read'),
    };
    const report = await ask(withoutAudit, loadSizingShadowReport);
    expect(report.compared).toBe(false);
    expect(figuresOf(report.proposals, QUOTE)).toMatchObject({ open: 4, agreed: 0 });
  });

  it('is refused to a caller, an agent and for a company outside the request', async () => {
    const queries: ((ctx: never, input: unknown) => Promise<unknown>)[] = [
      loadSizingShadowReport,
      loadOrchestratorShadowReport,
      loadSizingSample,
      loadOrchestratorSample,
      (ctx, input) => loadAgentWeeks(ctx, { ...(input as object), agent: SIZING }),
    ];
    for (const query of queries) {
      await expect(ask(caller, query)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        ask(principalFor('agent:sizing', [E], { id: AGENT_PRINCIPAL_IDS[SIZING] }), query),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        ask(principalFor('executive', [OTHER], { id: executive.id }), query),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
