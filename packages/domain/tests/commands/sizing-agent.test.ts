import {
  AGENT_MATRIX,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRunDto,
  type Principal,
  type QuoteDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  withoutIds,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal } from '../../src/ai/runtime';
import {
  runSizing,
  SIZING_ACTION_TYPE,
  SIZING_PURPOSE,
  type SizingEvent,
} from '../../src/ai/sizing/run-sizing';
import { fakeModelTransport, fakeReply, type ModelTransport } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { approveInboxItem, editInboxItem, rejectInboxItem } from '../../src/commands/agents/inbox';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { createLead } from '../../src/commands/crm/create-lead';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { attachQuotePdf } from '../../src/commands/sales/attach-quote-pdf';
import { createQuote } from '../../src/commands/sales/create-quote';
import { sendQuote } from '../../src/commands/sales/send-quote';
import { withdrawQuote } from '../../src/commands/sales/withdraw-quote';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadQuoteSuggestion } from '../../src/queries/agents/quote-suggestion';
import { previewQuote } from '../../src/queries/sales/quote-builder';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import { asJustRead } from '../as-just-read';
import { asShown } from '../sales-shown';

// The Sizing & Quote agent end to end on Postgres (AG1, docs/03-roadmap-appendix/phase6.md §5,
// docs/runs/phase6/ag1-sizing-agent.md): a person sizes a lead, the agent reads it as itself, asks
// the fake transport, and files a draft quote's suggestion; nothing runs for a sizing it may not
// quote from; its grants; a quote from a sizing no longer the newest is refused; Automatic makes a
// draft as the agent and a person's withdraw demotes it. Quotes are made in company 3 from this
// file's own tier and list. Every price and rate here is a synthetic test value made for this file,
// never a client figure; the shared tax rows are removed afterwards with the quotes that name them.

const E = 3;
const OTHER = 2;
const P = '01990000-0000-7000-8000-000000a9';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const ids = {
  tier: fixed(0x0001),
  list: fixed(0x0002),
  pump: fixed(0x0003),
  module: fixed(0x0004),
  cable: fixed(0x0005),
  pipe: fixed(0x0006),
  priced: [fixed(0x0010), fixed(0x0011), fixed(0x0012), fixed(0x0013)],
  rates: [fixed(0x0020), fixed(0x0021), fixed(0x0022), fixed(0x0023)],
  curve: [fixed(0x0030), fixed(0x0031)],
  /** One row of each cost and rate table in the company, which the agent must never read. */
  cost: {
    item: fixed(0x0040),
    vendor: fixed(0x0041),
    vendorQuote: fixed(0x0042),
    account: fixed(0x0043),
    order: fixed(0x0044),
    job: fixed(0x0045),
  },
};
/** The list's prices, as the list holds them: none of them may reach a run, trace or audit row. */
const PRICES = ['48000.00', '11500.00', '92.50', '135.00'];
const PRICE_FIGURES = ['48000', '11500', '92.5', '135.00'];

let lc: Principal;
let otherLc: Principal;
let exec: Principal;
const agent = () => agentPrincipal('agent:sizing', E);
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

async function removeQuoteRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table quote_lines disable trigger quote_lines_append_only`;
      await tx`alter table quote_versions disable trigger quote_versions_append_only`;
      const quotes = tx`select id from quotes where price_list_id = ${ids.list}`;
      await tx`delete from quote_versions where quote_id in (${quotes})`;
      await tx`delete from quote_lines where quote_id in (${quotes})`;
      await tx`update quotes set supersedes_id = null where price_list_id = ${ids.list}`;
      await tx`delete from quotes where price_list_id = ${ids.list}`;
      await tx`alter table quote_lines enable trigger quote_lines_append_only`;
      await tx`alter table quote_versions enable trigger quote_versions_append_only`;
      await tx`delete from tax_rates where id = any(${ids.rates})`;
    }),
  );
}

/** The cost and rate rows of `ids.cost`, written and removed as the migrator. */
async function removeCostRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table job_cost_entries disable trigger job_cost_entries_append_only`;
      await tx`delete from job_cost_entries where id = ${ids.cost.job}`;
      await tx`alter table job_cost_entries enable trigger job_cost_entries_append_only`;
      await tx`delete from sales_orders where id = ${ids.cost.order}`;
      await tx`delete from accounts where id = ${ids.cost.account}`;
      await tx`delete from vendor_quotes where id = ${ids.cost.vendorQuote}`;
      await tx`delete from vendors where id = ${ids.cost.vendor}`;
      await tx`delete from item_costs where id = ${ids.cost.item}`;
    }),
  );
}

async function writeCostRows(): Promise<void> {
  const c = ids.cost;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into item_costs (id, item_id, entity_id, moving_avg_cost, last_purchase_rate, as_of)
        values (${c.item}, ${ids.module}, ${E}, 9100.0000, 9050.0000, now())`;
      await tx`insert into vendors (id, name, gstin, state_code, pan, created_by)
        values (${c.vendor}, 'sizing agent test supplier', '08ABCDE1234F1Z5', '08', 'ABCDE1234F', ${exec.id})`;
      await tx`insert into vendor_quotes (id, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
        values (${c.vendorQuote}, ${c.vendor}, ${ids.module}, ${E}, 8900.0000, '2026-01-01', '2099-12-31', ${exec.id})`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${c.account}, 'household', 'sizing agent test cost customer', ${exec.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, created_by, updated_by)
        values (${c.order}, ${E}, 'SA-TEST/SO/2098-99/0001', '2098-99', ${c.account}, 'household',
                ${ids.tier}, '08', 'intra', 'draft', 0, 0, 0, 0, 0, 0, 0, ${exec.id}, ${exec.id})`;
      await tx`insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on,
                 ref_type, ref_id, created_by)
        values (${c.job}, ${E}, ${c.order}, 'other', 1250.00, '2026-04-01', 'sizing_agent_test',
                ${c.job}, ${exec.id})`;
    }),
  );
}

async function clearSettings(): Promise<void> {
  await asMigrator(
    (m) => m`delete from agent_configs where agent = 'agent:sizing' and entity_id = ${E}`,
  );
}

/** One setting of the agent in the company: its cap (every action type) or the quote's autonomy. */
async function setting(row: { cap?: number; autonomy?: string; enabled?: boolean }) {
  const actionType = row.autonomy === undefined ? null : SIZING_ACTION_TYPE;
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = 'agent:sizing' and entity_id = ${E}
              and action_type is not distinct from ${actionType}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy,
                                       daily_spend_cap_paise, enabled, created_by)
            values (${newId()}, 'agent:sizing', ${actionType}, ${E}, ${row.autonomy ?? null},
                    ${row.cap ?? null}, ${row.enabled ?? true}, ${exec.id})`;
  });
}

beforeAll(async () => {
  await removeQuoteRows();
  await clearSettings();
  const teamId = await createTestTeam(E, 'sizing agent team');
  const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc', teamId }]);
  lc = await createTestPrincipal('tele_caller_lc', [E], { id: user.id, teamId });
  const other = await createTestUser([{ entityId: OTHER, roleKey: 'tele_caller_lc' }]);
  otherLc = await createTestPrincipal('tele_caller_lc', [OTHER], { id: other.id });
  exec = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values (${ids.tier}, 't_sizing_agent', 'Sizing agent test tier')
        on conflict (id) do update set is_active = true, archived_at = null`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json) values
        (${ids.pump}, 'SA-PUMP', 'sizing agent test pump', 'pump', '8413', 'nos', false,
         ${tx.json({ hp: 7.5, kw: 5.5, phase: 'three', pumpType: 'submersible', outletMm: 50, maxHeadM: 50 })}),
        (${ids.module}, 'SA-MODULE', 'sizing agent test module', 'solar_module', '8541', 'nos', false,
         ${tx.json({ wp: 540 })}),
        (${ids.cable}, 'SA-CABLE', 'sizing agent test cable', 'cable', '8544', 'metre', false, '{}'::jsonb),
        (${ids.pipe}, 'SA-PIPE', 'sizing agent test pipe', 'pipe', '3917', 'metre', false,
         ${tx.json({ nominalSizeMm: 50, material: 'HDPE' })})
        on conflict (id) do nothing`;
      await tx`insert into pump_curves (id, item_id, head_m, flow_lph) values
        (${ids.curve[0] ?? ''}, ${ids.pump}, 30.00, 20000.00), (${ids.curve[1] ?? ''}, ${ids.pump}, 50.00, 16000.00)
        on conflict (id) do nothing`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${ids.list}, ${ids.tier}, ${E}, 1, '2026-04-01', ${exec.id}, now())
        on conflict (id) do update set archived_at = null, approved_by = ${exec.id}, approved_at = now()`;
      await tx`alter table price_list_items disable trigger price_list_items_log_change`;
      await tx`delete from price_list_items where price_list_id = ${ids.list}`;
      const items = [ids.pump, ids.module, ids.cable, ids.pipe];
      for (const [i, itemId] of items.entries()) {
        await tx`insert into price_list_items (id, price_list_id, item_id, kit_id, price)
          values (${ids.priced[i] ?? ''}, ${ids.list}, ${itemId}, null, ${PRICES[i] ?? ''})`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${ids.rates[i] ?? ''}, ${itemId}, 12.00, '2026-04-01', 'sizing agent test')`;
      }
      await tx`alter table price_list_items enable trigger price_list_items_log_change`;
    }),
  );
  await removeCostRows();
  await writeCostRows();
});

afterAll(async () => {
  await removeQuoteRows();
  await removeCostRows();
  await clearSettings();
  await asMigrator(async (m) => {
    await m`update price_lists set archived_at = now() where id = ${ids.list}`;
    await m`update price_tiers set is_active = false, archived_at = now() where id = ${ids.tier}`;
  });
  await closeDb();
});

async function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  const read = await asJustRead(command.name, input);
  const pressed = await asShown(principal, {}, command, read);
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, pressed),
  ) as Promise<T>;
}

async function failure(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason };
}

/** A lead of the company, owned by the LC, its customer on this file's tier. */
async function newLead(
  pipelineKey: 'farmer_pumps' | 'residential_rooftop',
  owner: Principal = lc,
  entityId = E,
): Promise<{ id: string; accountId: string }> {
  const lead = await run<{ id: string; account: { id: string } }>(owner, createLead, {
    entityId,
    pipelineKey,
    contact: { name: 'Sizing agent test customer', phone: testPhone() },
    account: { type: 'household' },
    site: {
      type: pipelineKey === 'farmer_pumps' ? 'borewell' : 'rooftop',
      village: 'Sizing agent test village',
    },
  });
  if (entityId === E) {
    await run(exec, setAccountTier, { entityId: E, accountId: lead.account.id, tierId: ids.tier });
  }
  return { id: lead.id, accountId: lead.account.id };
}

/** A grid pump sizing with the catalogue pump: in bounds unless the water is far too deep. */
async function sizePump(opportunityId: string, deep = false): Promise<string> {
  const sizing = await run<{ id: string }>(lc, recordSizing, {
    entityId: E,
    opportunityId,
    sizing: {
      kind: 'pump',
      itemId: ids.pump,
      inputs: {
        pumpType: 'submersible',
        drive: 'grid',
        pipeMaterial: 'hdpe',
        staticLevelM: deep ? 200 : 30,
        drawdownM: 5,
        deliveryHeightM: 2,
        pipeLengthM: 50,
        pipeInnerDiameterMm: 50,
        flowLph: 18_000,
      },
    },
  });
  return sizing.id;
}

async function sizeRooftop(opportunityId: string): Promise<string> {
  const sizing = await run<{ id: string }>(lc, recordSizing, {
    entityId: E,
    opportunityId,
    sizing: {
      kind: 'rooftop',
      inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
    },
  });
  return sizing.id;
}

/** The modules a rooftop sizing worked out. */
async function modulesOf(sizingId: string): Promise<number> {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select (result_json -> 'rooftop' ->> 'moduleCount')::int as n from sizings where id = ${sizingId}`,
  );
  return row?.n ?? 0;
}

/**
 * The fake model with these answers; `meanwhile`, when given, runs while the model is asked, before
 * it answers (what a person does during the call).
 */
function provider(
  answers: readonly string[],
  meanwhile?: () => Promise<unknown>,
): {
  transport: ReturnType<typeof fakeModelTransport>;
  deps: Parameters<typeof runSizing>[1];
} {
  const transport = fakeModelTransport(answers.map((a) => fakeReply(a, { inputTokens: 1_200 })));
  const claude: ModelTransport =
    meanwhile === undefined
      ? transport
      : {
          async complete(request, signal) {
            await meanwhile();
            return transport.complete(request, signal);
          },
        };
  return {
    transport,
    deps: {
      provider: createAiProvider({
        claude,
        voyage: undefined,
        keyValue: memoryKeyValue(),
        logger: memoryLogger(),
        sleep: () => Promise.resolve(),
        timeoutMs: 20,
      }),
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    },
  };
}

const event = (opportunityId: string, sizingId: string, eventId = newId()): SizingEvent => ({
  eventId,
  entityId: E,
  opportunityId,
  sizingId,
});

/** The pump's lines by label: the pump (C1), cable (C2) and pipe (C3), as the candidates list them. */
const PUMP_ANSWER = JSON.stringify({
  lines: [
    { choice: 'C1', qty: '1' },
    { choice: 'C2', qty: '30' },
    { choice: 'C3', qty: '40' },
  ],
});
const PUMP_LINES = [
  { itemId: ids.pump, qty: '1', worksContract: false },
  { itemId: ids.cable, qty: '30', worksContract: false },
  { itemId: ids.pipe, qty: '40', worksContract: false },
];

async function actionOf(actionId: string | null) {
  const [row] = await asMigrator(
    (m) => m<
      {
        state: string;
        autonomy: string;
        input: Record<string, unknown>;
        result_id: string | null;
        refusal_reason: string | null;
        reversed: boolean;
      }[]
    >`select state, autonomy, input_json as input, result_id, refusal_reason,
             reversed_at is not null as reversed
        from agent_actions where id = ${actionId}`,
  );
  return row;
}

async function inboxItem(itemId: string | null) {
  const [row] = await asMigrator(
    (m) => m<{ assignee_id: string | null; state: string; subject_id: string }[]>`
      select assignee_id, state, subject_id from inbox_items where id = ${itemId}`,
  );
  return row;
}

/**
 * Everything the run wrote that is not the quote: the run, its action, every audit row of its
 * request, and its trace's prompts and answers (the fixed instructions, which name the words a
 * price would use to forbid them, left out).
 */
async function writtenBy(answer: AgentRunDto): Promise<string> {
  const rows = await asMigrator(async (m) => {
    const [r] = await m<{ request_id: string }[]>`
      select request_id from agent_runs where id = ${answer.runId}`;
    const runs = await m`select * from agent_runs where id = ${answer.runId}`;
    const traces = await m<{ calls: { prompt: string; answer: string }[] }[]>`
      select calls_json as calls from agent_run_traces where run_id = ${answer.runId}`;
    const audits = await m`select input_json, before_json, after_json from audit_logs
                            where request_id = ${r?.request_id ?? ''}`;
    const actions = await m`select input_json from agent_actions where run_id = ${answer.runId}`;
    const calls = traces.flatMap((t) => t.calls.map((c) => [c.prompt, c.answer]));
    return { runs, calls, audits, actions };
  });
  expect(rows.runs).toHaveLength(1);
  expect(rows.calls).toHaveLength(1);
  expect(rows.audits.length).toBeGreaterThan(0);
  return JSON.stringify(rows);
}

async function liveQuotesOf(opportunityId: string) {
  return asMigrator(
    (m) => m<{ id: string; state: string; created_by: string; sizing_id: string | null }[]>`
      select id, state, created_by, sizing_id from quotes where opportunity_id = ${opportunityId}`,
  );
}

describe('the Sizing & Quote agent on a recorded sizing', () => {
  it('files one Suggest proposal in the lead owner’s inbox, with no price anywhere it writes', async () => {
    await setting({ cap: 100_000 });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const { transport, deps } = provider([PUMP_ANSWER]);
    const answer = await runSizing(event(lead.id, sizingId), deps);

    expect(answer).toMatchObject({ outcome: 'proposed' });
    expect(transport.requests).toHaveLength(1);
    const action = await actionOf(answer?.actionId ?? null);
    expect(action).toMatchObject({ state: 'proposed', autonomy: 'suggest' });
    expect(action?.input).toEqual({
      entityId: E,
      opportunityId: lead.id,
      scheme: 'none',
      sizingId,
      lines: PUMP_LINES,
    });
    expect(await inboxItem(answer?.inboxItemId ?? null)).toEqual({
      assignee_id: lc.id,
      state: 'open',
      subject_id: lead.id,
    });
    // Nothing is made: a person makes the quote from the suggestion.
    expect(await liveQuotesOf(lead.id)).toEqual([]);

    if (answer === undefined) throw new Error('the agent ran');
    const written = await writtenBy(answer);
    for (const figure of PRICE_FIGURES) expect(withoutIds(written)).not.toContain(figure);
    expect(written).not.toMatch(/price|amount|subtotal|grandTotal/i);
    // The prompt named the candidates by label, never by id, and with no price.
    const [request] = transport.requests;
    for (const id of [ids.pump, ids.cable, ids.pipe, lead.id, lc.id]) {
      expect(request?.user).not.toContain(id);
    }
    for (const figure of PRICE_FIGURES) expect(request?.user).not.toContain(figure);
  });

  it('records nothing twice for a redelivery, and asks the model once', async () => {
    await setting({ cap: 100_000 });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const { transport, deps } = provider([PUMP_ANSWER, PUMP_ANSWER]);
    const once = event(lead.id, sizingId);
    const first = await runSizing(once, deps);
    const again = await runSizing(once, deps);
    expect(again).toEqual(first);
    expect(transport.requests).toHaveLength(1);
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from inbox_items
                                 where subject_id = ${lead.id} and kind = 'agent_suggestion'`,
    );
    expect(count?.n).toBe(1);
  });

  it('proposes a rooftop’s sized modules, and records a filtered run for lines the sizing refuses', async () => {
    await setting({ cap: 100_000 });
    const lead = await newLead('residential_rooftop');
    const sizingId = await sizeRooftop(lead.id);
    const modules = await modulesOf(sizingId);
    expect(modules).toBeGreaterThan(0);
    // The module (C1), cable (C2) and pipe (C3): a rooftop carries no pipe.
    const withPipe = JSON.stringify({
      lines: [
        { choice: 'C1', qty: String(modules) },
        { choice: 'C3', qty: '5' },
      ],
    });
    const filtered = await runSizing(event(lead.id, sizingId), provider([withPipe]).deps);
    expect(filtered).toMatchObject({ outcome: 'filtered', actionId: null, inboxItemId: null });
    const [run] = await asMigrator(
      (m) => m<{ filter_reason: string }[]>`
        select filter_reason from agent_runs where id = ${filtered?.runId ?? ''}`,
    );
    expect(run?.filter_reason).toBe('quantity_out_of_bounds');

    const good = JSON.stringify({
      lines: [
        { choice: 'C1', qty: String(modules) },
        { choice: 'C2', qty: '12' },
      ],
    });
    const proposed = await runSizing(event(lead.id, sizingId), provider([good]).deps);
    expect(proposed?.outcome).toBe('proposed');
    expect((await actionOf(proposed?.actionId ?? null))?.input.lines).toEqual([
      { itemId: ids.module, qty: String(modules), worksContract: false },
      { itemId: ids.cable, qty: '12', worksContract: false },
    ]);
  });

  it('runs nothing and records nothing for a sizing it may not quote from', async () => {
    await setting({ cap: 100_000 });
    const { transport, deps } = provider([]);
    const nothing = async (opportunityId: string, sizingId: string) => {
      expect(await runSizing(event(opportunityId, sizingId), deps)).toBeUndefined();
    };
    const runsBefore = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from agent_runs
                                 where agent = 'agent:sizing' and entity_id = ${E}`,
    );

    // Out of bounds: the water too deep for the pump.
    const deep = await newLead('farmer_pumps');
    await nothing(deep.id, await sizePump(deep.id, true));
    // From an older engine: sized again by the next engine, it is answered as stale.
    const stale = await newLead('farmer_pumps');
    const staleSizing = await sizePump(stale.id);
    // An older engine's row, as a deploy of the next engine leaves it (the table is append-only).
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table sizings disable trigger sizings_append_only`;
        await tx`update sizings set engine_version = 'sizing-0' where id = ${staleSizing}`;
        await tx`alter table sizings enable trigger sizings_append_only`;
      }),
    );
    await nothing(stale.id, staleSizing);
    // The lead has a quote that still stands.
    const quoted = await newLead('farmer_pumps');
    const quotedSizing = await sizePump(quoted.id);
    await run(lc, createQuote, { entityId: E, opportunityId: quoted.id, lines: PUMP_LINES });
    await nothing(quoted.id, quotedSizing);
    // A sizing of the other kind: a rooftop sizing of a pump lead.
    const otherKind = await newLead('farmer_pumps');
    await nothing(otherKind.id, await sizeRooftop(otherKind.id));
    // No longer the newest: the lead was sized again.
    const resized = await newLead('farmer_pumps');
    const older = await sizePump(resized.id);
    await sizePump(resized.id);
    await nothing(resized.id, older);
    // A lead that is no longer open.
    const closed = await newLead('farmer_pumps');
    const closedSizing = await sizePump(closed.id);
    await asMigrator((m) => m`update opportunities set state = 'lost' where id = ${closed.id}`);
    await nothing(closed.id, closedSizing);

    expect(transport.requests).toHaveLength(0);
    const runsAfter = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from agent_runs
                                 where agent = 'agent:sizing' and entity_id = ${E}`,
    );
    expect(runsAfter[0]?.n).toBe(runsBefore[0]?.n);
  });

  it('is recorded as stopped, with no model call, until a daily spend cap is set or while switched off', async () => {
    await clearSettings();
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const { transport, deps } = provider([PUMP_ANSWER]);
    expect(await runSizing(event(lead.id, sizingId), deps)).toMatchObject({
      outcome: 'cap_reached',
      actionId: null,
    });
    await setting({ cap: 100_000, enabled: false });
    expect(await runSizing(event(lead.id, sizingId), deps)).toMatchObject({
      outcome: 'switched_off',
    });
    expect(transport.requests).toHaveLength(0);
  });
});

describe('what the agent may read and do', () => {
  it('holds the reads of its brief and no cost, rate, sensitive document or send', () => {
    expect([...AGENT_MATRIX['agent:sizing']].map((g) => `${g.key}:${g.scope}`).sort()).toEqual([
      'crm.account.read:entity',
      'crm.lead.read:entity',
      'inventory.stock.read:entity',
      'pricing.read:entity',
      'sales.quote.create:entity',
    ]);
  });

  it('reads its company’s lead and customer, and nothing of another company', async () => {
    const own = await newLead('farmer_pumps');
    const theirs = await newLead('farmer_pumps', otherLc, OTHER);
    const reads = (principal: Principal, lead: { id: string; accountId: string }) =>
      asPrincipal(principal, async ({ tx }) => {
        const leads = (await tx.execute(
          sql`select id from opportunities where id = ${lead.id}`,
        )) as unknown as unknown[];
        const customers = (await tx.execute(
          sql`select id from accounts where id = ${lead.accountId}`,
        )) as unknown as unknown[];
        return [leads.length, customers.length];
      });
    expect(await reads(agent(), own)).toEqual([1, 1]);
    expect(await reads(agent(), theirs)).toEqual([0, 0]);
    expect(await reads(agentPrincipal('agent:sizing', OTHER), own)).toEqual([0, 0]);
  });

  it('reads no cost or supplier rate of its company, which is there to read', async () => {
    const tables = [
      ['item_costs', ids.cost.item],
      ['job_cost_entries', ids.cost.job],
      ['vendor_quotes', ids.cost.vendorQuote],
    ] as const;
    // The rows are there: the migrator, which RLS does not hold, sees each of them.
    const written = await asMigrator(async (m) => {
      const out: number[] = [];
      for (const [table, id] of tables) {
        const rows = await m<{ n: number }[]>`
          select count(*)::int as n from ${m(table)} where id = ${id} and entity_id = ${E}`;
        out.push(rows[0]?.n ?? -1);
      }
      return out;
    });
    expect(written).toEqual([1, 1, 1]);
    // The agent, acting in the same company, reads none of them, nor any other row.
    const counts = await asPrincipal(agent(), async ({ tx }) => {
      const out: number[] = [];
      for (const [table] of tables) {
        const rows = (await tx.execute(
          sql`select count(*)::int as n from ${sql.identifier(table)}`,
        )) as unknown as { n: number }[];
        out.push(rows[0]?.n ?? -1);
      }
      return out;
    });
    expect(counts).toEqual([0, 0, 0]);
  });

  it('cannot send a quote or record a sizing', async () => {
    const lead = await newLead('farmer_pumps');
    await sizePump(lead.id);
    const quote = await run<QuoteDto>(lc, createQuote, {
      entityId: E,
      opportunityId: lead.id,
      lines: PUMP_LINES,
    });
    expect(await failure(agent(), sendQuote, { entityId: E, quoteId: quote.id })).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(agent(), recordSizing, {
        entityId: E,
        opportunityId: lead.id,
        sizing: {
          kind: 'rooftop',
          inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
        },
      }),
    ).toMatchObject({ code: 'forbidden' });
  });
});

describe('deciding a suggestion in the inbox', () => {
  /** A Needs approval suggestion for a fresh pump lead, with its sizing. */
  async function suggestion() {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'needs_approval' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    expect(answer).toMatchObject({ outcome: 'proposed' });
    const item = { entityId: E, itemId: answer?.inboxItemId ?? '' };
    return { lead, sizingId, item, actionId: answer?.actionId ?? null };
  }

  /** The total with GST the owner reads for these lines. */
  const totalOf = async (opportunityId: string, lines: unknown): Promise<string> => {
    const preview = await asPrincipal(lc, (ctx) =>
      previewQuote(ctx, { entityId: E, opportunityId, lines }),
    );
    return preview.totals.grandTotal;
  };

  it('approved, makes a draft quote at the tier’s prices as the person, never sent', async () => {
    const { lead, sizingId, item, actionId } = await suggestion();
    expect(await run(lc, approveInboxItem, item)).toMatchObject({
      state: 'approved',
      edited: false,
    });
    const [quote] = await liveQuotesOf(lead.id);
    expect(quote).toMatchObject({ state: 'draft', created_by: lc.id, sizing_id: sizingId });
    const lines = await asMigrator(
      (m) => m<{ item_id: string; unit_price: string }[]>`
        select item_id, unit_price::text from quote_lines where quote_id = ${quote?.id ?? ''}
         order by position`,
    );
    expect(lines).toEqual([
      { item_id: ids.pump, unit_price: PRICES[0] },
      { item_id: ids.cable, unit_price: PRICES[2] },
      { item_id: ids.pipe, unit_price: PRICES[3] },
    ]);
    expect((await actionOf(actionId))?.state).toBe('approved');
  });

  it('approved from a card that sends its total, is refused at another and made at the same', async () => {
    const { lead, item } = await suggestion();
    expect(await failure(lc, approveInboxItem, { ...item, seen: { grandTotal: '1.00' } })).toEqual({
      code: 'conflict',
      reason: 'changed_since_read',
    });
    expect(await liveQuotesOf(lead.id)).toEqual([]);
    const seen = { grandTotal: await totalOf(lead.id, PUMP_LINES) };
    expect(await run(lc, approveInboxItem, { ...item, seen })).toMatchObject({ state: 'approved' });
    expect(await liveQuotesOf(lead.id)).toHaveLength(1);
  });

  it('refuses an approval after the lead was sized again, and quotes nothing', async () => {
    const { lead, item } = await suggestion();
    await sizePump(lead.id);
    expect(await failure(lc, approveInboxItem, item)).toEqual({
      code: 'conflict',
      reason: 'quote_sizing_changed',
    });
    expect(await liveQuotesOf(lead.id)).toEqual([]);
  });

  it('counts a change of lines in the builder as edited', async () => {
    const { lead, item, actionId } = await suggestion();
    const lines = [PUMP_LINES[0], { ...PUMP_LINES[1], qty: '35' }];
    const changes = { lines: JSON.stringify(lines) };
    const total = await totalOf(lead.id, lines);
    // The builder shows a total, and an approval that sends none, or another, makes nothing.
    expect(await failure(lc, editInboxItem, { ...item, changes })).toEqual({
      code: 'conflict',
      reason: 'conflict',
    });
    expect(
      await failure(lc, editInboxItem, { ...item, changes, seen: { grandTotal: '1.00' } }),
    ).toEqual({ code: 'conflict', reason: 'changed_since_read' });
    expect(await liveQuotesOf(lead.id)).toEqual([]);
    expect(
      await run(lc, editInboxItem, { ...item, changes, seen: { grandTotal: total } }),
    ).toMatchObject({ state: 'approved', edited: true });
    expect(await liveQuotesOf(lead.id)).toHaveLength(1);
    const [decided] = await asMigrator(
      (m) => m<{ edited: boolean; lines: unknown }[]>`
        select edited, decided_input_json -> 'lines' as lines from agent_actions where id = ${actionId}`,
    );
    expect(decided).toEqual({ edited: true, lines });
  });

  it('rejected, makes nothing', async () => {
    const { lead, item } = await suggestion();
    expect(await run(lc, rejectInboxItem, item)).toMatchObject({ state: 'rejected' });
    expect(await liveQuotesOf(lead.id)).toEqual([]);
  });
});

describe('Automatic', () => {
  it('makes a draft as the agent, tells the lead’s owner, and a person’s withdraw demotes it', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'automatic' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    expect(answer).toMatchObject({ outcome: 'acted', inboxItemId: null });
    const [quote] = await liveQuotesOf(lead.id);
    expect(quote).toMatchObject({ state: 'draft', created_by: agent().id, sizing_id: sizingId });
    expect(await actionOf(answer?.actionId ?? null)).toMatchObject({
      state: 'executed',
      autonomy: 'automatic',
      result_id: quote?.id,
      reversed: false,
    });

    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload: Record<string, unknown> }[]>`
        select type, payload_json as payload from outbox_events
         where aggregate_id = ${answer?.actionId ?? ''}`,
    );
    expect(events).toEqual([
      {
        type: 'agents.action.executed',
        payload: {
          v: 1,
          agent: 'agent:sizing',
          actionType: SIZING_ACTION_TYPE,
          subjectType: 'opportunity',
          subjectId: lead.id,
          assigneeId: lc.id,
        },
      },
    ]);
    await run(workers(), notifyEvent, {
      event: 'agents.action.executed',
      entityId: E,
      eventId: newId(),
      actionId: answer?.actionId,
      subjectType: 'opportunity',
      subjectId: lead.id,
      assigneeId: lc.id,
    });
    const notices = await asMigrator(
      (m) => m<{ user_id: string; type: string }[]>`
        select user_id, type from notifications
         where dedupe_key = ${`agent_acted:${answer?.actionId ?? ''}`}`,
    );
    expect(notices).toEqual([{ user_id: lc.id, type: 'agent_acted' }]);

    await run(lc, withdrawQuote, { entityId: E, quoteId: quote?.id, reason: 'Not wanted yet' });
    expect((await actionOf(answer?.actionId ?? null))?.reversed).toBe(true);
    const [config] = await asMigrator(
      (m) => m<{ autonomy: string; demotion_cause: string | null }[]>`
        select autonomy, demotion_cause from agent_configs
         where agent = 'agent:sizing' and entity_id = ${E} and action_type = ${SIZING_ACTION_TYPE}`,
    );
    expect(config).toEqual({ autonomy: 'needs_approval', demotion_cause: 'reversed' });
  });

  it('a draft it made that a person sent, then withdrew, demotes nothing', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'automatic' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    expect(answer).toMatchObject({ outcome: 'acted' });
    const [quote] = await liveQuotesOf(lead.id);
    expect(quote).toMatchObject({ state: 'draft', created_by: agent().id });
    // The person stands by the agent's draft: its document is attached and they send it.
    const fileId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
               values (${fileId}, ${E}, 'quote_pdf', 'local', ${`${String(E)}/quote_pdf/${fileId}.pdf`},
                       'quote.pdf', 'application/pdf', 10, ${'b'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    await run(workers(), attachQuotePdf, { entityId: E, quoteId: quote?.id, fileId });
    expect(await run(lc, sendQuote, { entityId: E, quoteId: quote?.id })).toMatchObject({
      state: 'sent',
    });
    // The customer buys elsewhere: the sent quote is withdrawn, which undoes nothing the agent did.
    await run(lc, withdrawQuote, { entityId: E, quoteId: quote?.id, reason: 'Bought elsewhere' });
    expect((await actionOf(answer?.actionId ?? null))?.reversed).toBe(false);
    const [config] = await asMigrator(
      (m) => m<{ autonomy: string; demotion_cause: string | null }[]>`
        select autonomy, demotion_cause from agent_configs
         where agent = 'agent:sizing' and entity_id = ${E} and action_type = ${SIZING_ACTION_TYPE}`,
    );
    expect(config).toEqual({ autonomy: 'automatic', demotion_cause: null });
  });

  it('answered after a person quoted the lead, makes no second quote', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'automatic' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    // The person makes their quote while the model is asked: the check as the agent refuses it.
    let own: QuoteDto | undefined;
    const quoting = provider([PUMP_ANSWER], async () => {
      own = await run<QuoteDto>(lc, createQuote, {
        entityId: E,
        opportunityId: lead.id,
        lines: PUMP_LINES,
      });
    });
    expect(await runSizing(event(lead.id, sizingId), quoting.deps)).toMatchObject({
      outcome: 'filtered',
      actionId: null,
    });
    expect((await liveQuotesOf(lead.id)).map((q) => q.id)).toEqual([own?.id]);

    // Made in the moment after that check: the execution as the agent is refused, and the
    // proposal waits for a person with the reason, beside the person's quote and no other.
    const proposal = {
      input: { entityId: E, opportunityId: lead.id, scheme: 'none', sizingId, lines: PUMP_LINES },
      subjectType: 'opportunity' as const,
      subjectId: lead.id,
      assigneeId: lc.id,
    };
    const late = await run<AgentRunDto>(agent(), recordAgentRun, {
      entityId: E,
      agent: 'agent:sizing',
      purpose: SIZING_PURPOSE,
      actionType: SIZING_ACTION_TYPE,
      model: 'claude-sonnet-5-5',
      tokensIn: 1,
      tokensOut: 1,
      costPaise: 0,
      durationMs: 1,
      ended: 'completed',
      proposal,
    });
    expect(late).toMatchObject({ outcome: 'proposed' });
    expect(late.inboxItemId).not.toBeNull();
    expect(await actionOf(late.actionId)).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
      result_id: null,
      refusal_reason: 'quote_lead_quoted',
    });
    expect((await liveQuotesOf(lead.id)).map((q) => q.id)).toEqual([own?.id]);
    // A person's own quote, made from a suggested sizing, is not held to the agent's rule.
    expect(
      await run<QuoteDto>(lc, createQuote, { ...proposal.input, lines: PUMP_LINES }),
    ).toMatchObject({ state: 'draft' });
  });

  it('never sends what it made, and a person’s own quote withdrawn demotes nothing', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'automatic' });
    const lead = await newLead('farmer_pumps');
    await sizePump(lead.id);
    const quote = await run<QuoteDto>(lc, createQuote, {
      entityId: E,
      opportunityId: lead.id,
      lines: PUMP_LINES,
    });
    expect(quote.state).toBe('draft');
    await run(lc, withdrawQuote, { entityId: E, quoteId: quote.id, reason: 'Made by mistake' });
    const [config] = await asMigrator(
      (m) => m<{ autonomy: string }[]>`
        select autonomy from agent_configs
         where agent = 'agent:sizing' and entity_id = ${E} and action_type = ${SIZING_ACTION_TYPE}`,
    );
    expect(config?.autonomy).toBe('automatic');
  });
});

describe('the quote panel of a suggestion', () => {
  const read = (principal: Principal, itemId: string) =>
    asPrincipal(principal, (context) => loadQuoteSuggestion(context, { entityId: E, itemId }));

  it('shows the owner the sizing, the tier prices, tax and total, read when it renders', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'needs_approval' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    const itemId = answer?.inboxItemId ?? '';
    const panel = await read(lc, itemId);
    expect(panel).toMatchObject({
      itemId,
      opportunityId: lead.id,
      autonomy: 'needs_approval',
      scheme: 'none',
      lines: PUMP_LINES,
      tierName: 'Sizing agent test tier',
      sizedAgain: false,
      liveQuote: false,
      problem: null,
      sizing: { kind: 'pump', inBounds: true, stale: false },
    });
    expect(panel.preview?.lines.map((l) => l.unitPrice)).toEqual([PRICES[0], PRICES[2], PRICES[3]]);
    expect(panel.preview?.totals.grandTotal).toMatch(/^\d+\.\d{2}$/);
    // A caller who reads no stock sees each line's status, never a count.
    expect(panel.availability?.withCounts).toBe(false);

    // Sized again, then quoted: the panel says both and still shows today's figures.
    await sizePump(lead.id);
    await run(lc, createQuote, { entityId: E, opportunityId: lead.id, lines: PUMP_LINES });
    expect(await read(lc, itemId)).toMatchObject({ sizedAgain: true, liveQuote: true });
  });

  it('says that it is decided once somebody approved it, and is not found for a stranger still', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'needs_approval' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    const itemId = answer?.inboxItemId ?? '';
    await run(lc, rejectInboxItem, { entityId: E, itemId });
    await expect(read(lc, itemId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'inbox_item_transition_not_allowed' },
    });
    const other = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }]);
    const stranger = await createTestPrincipal('tele_caller_lc', [E], { id: other.id });
    await expect(read(stranger, itemId)).rejects.toMatchObject({
      details: { reason: 'inbox_item_missing' },
    });
  });

  it('is not found for a person whose inbox the suggestion is not in, and refused to an agent', async () => {
    await setting({ cap: 100_000 });
    await setting({ autonomy: 'suggest' });
    const lead = await newLead('farmer_pumps');
    const sizingId = await sizePump(lead.id);
    const answer = await runSizing(event(lead.id, sizingId), provider([PUMP_ANSWER]).deps);
    const itemId = answer?.inboxItemId ?? '';
    const other = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }]);
    const colleague = await createTestPrincipal('tele_caller_lc', [E], { id: other.id });
    await expect(read(colleague, itemId)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'inbox_item_missing' },
    });
    await expect(read(agent(), itemId)).rejects.toMatchObject({ code: 'forbidden' });
    expect((await read(lc, itemId)).autonomy).toBe('suggest');
  });
});
