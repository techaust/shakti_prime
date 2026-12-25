// AG1's journeys (`e2e/sizing-agent.spec.ts`), written by the seed on the host. In company 1 the
// Lead Converter owns five sized rooftop leads per project, their customers on a tier of the seed's
// own (`SIZING_AGENT.tier`) whose list in company 1 prices the quote journeys' module and cable
// (test values for the journeys alone, never a client figure). For each lead the seed files the
// Sizing & Quote agent's suggested quote through the agent's real run (`runSizing()`: its gate,
// facts, filter and the preview as the agent), with the fake transport answering the lines, so no
// model is called: one under Suggest and four under Needs approval. Each run first withdraws the
// quotes a run made, takes the earlier suggestions away and, last, removes the agent's settings it
// set, so the agent stays as the rest of the journeys expect it.
import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  createAiProvider,
  createLead,
  executeCommand,
  fakeModelTransport,
  fakeReply,
  memoryKeyValue,
  memoryLogger,
  recordSizing,
  runSizing,
  setAccountTier,
} from '@shakti/domain';
import { PROJECTS, SIZING_AGENT } from '../support/users';
import { QUOTE_JOURNEY_IDS } from './quotes';

const E = SIZING_AGENT.company.entityId;
const id = (n: number) => `0199e2e0-0000-7000-8000-00000000a9${n.toString(16).padStart(2, '0')}`;
const IDS = {
  tier: id(0x01),
  list: id(0x02),
  prices: [id(0x03), id(0x04)],
  cap: id(0x05),
  autonomy: id(0x06),
};
const ROOFTOP = { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 } as const;
const SEEDED_AT = '2026-04-01T00:00:00+05:30';

/** The seed's tier and its list in company 1, made once. */
async function ensureList(executiveId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name)
               values (${IDS.tier}, 'sizing_journeys', ${SIZING_AGENT.tier})
               on conflict (id) do nothing`;
      const [found] = await tx<{ n: number }[]>`
        select count(*)::int as n from price_lists where id = ${IDS.list}`;
      if ((found?.n ?? 0) > 0) return;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
               values (${IDS.list}, ${IDS.tier}, ${E}, 1, '2026-04-01', ${executiveId}, now())`;
      await tx`alter table price_list_items disable trigger price_list_items_log_change`;
      await tx`insert into price_list_items (id, price_list_id, item_id, price, created_at, updated_at) values
               (${IDS.prices[0] ?? ''}, ${IDS.list}, ${QUOTE_JOURNEY_IDS.module}, 11800.00, ${SEEDED_AT}, ${SEEDED_AT}),
               (${IDS.prices[1] ?? ''}, ${IDS.list}, ${QUOTE_JOURNEY_IDS.cable}, 90.00, ${SEEDED_AT}, ${SEEDED_AT})`;
      await tx`alter table price_list_items enable trigger price_list_items_log_change`;
    }),
  );
}

/** The Lead Converter's sized rooftop lead of this name, made and sized once; its tier set again. */
async function ensureLead(
  converter: Principal,
  executive: Principal,
  lead: { name: string; phone: string },
): Promise<string> {
  const [found] = await asMigrator(
    (m) => m<{ id: string; account_id: string }[]>`
      select o.id, o.account_id
        from opportunities o
        join account_contacts ac on ac.account_id = o.account_id
        join contacts c on c.id = ac.contact_id
       where o.owner_id = ${converter.id} and o.entity_id = ${E} and c.name = ${lead.name}
       order by o.created_at
       limit 1`,
  );
  const scope = { entityIds: [E] };
  let leadId = found?.id;
  let accountId = found?.account_id;
  if (leadId === undefined || accountId === undefined) {
    const made = await executeCommand(converter, scope, createLead, {
      entityId: E,
      pipelineKey: 'residential_rooftop',
      contact: { name: lead.name, phone: lead.phone },
      account: { type: 'household' },
      site: { type: 'rooftop', village: 'Bassi', pin: '303301' },
      sourceCode: 'walk_in',
    });
    leadId = made.id;
    accountId = made.account.id;
    await executeCommand(converter, scope, recordSizing, {
      entityId: E,
      opportunityId: leadId,
      sizing: { kind: 'rooftop', inputs: { ...ROOFTOP } },
    });
  }
  await executeCommand(executive, scope, setAccountTier, {
    entityId: E,
    accountId,
    tierId: IDS.tier,
  });
  return leadId;
}

/** One of the agent's settings in company 1, at a fixed id. */
async function setting(
  settingId: string,
  actionType: string | null,
  row: { cap?: number; autonomy?: string },
  executiveId: string,
): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = 'agent:sizing' and entity_id = ${E}
              and action_type is not distinct from ${actionType}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy,
                                       daily_spend_cap_paise, enabled, created_by)
            values (${settingId}, 'agent:sizing', ${actionType}, ${E}, ${row.autonomy ?? null},
                    ${row.cap ?? null}, true, ${executiveId})`;
  });
}

/** The agent's suggested quote for one sized lead, filed through its own run. */
async function fileSuggestion(opportunityId: string): Promise<void> {
  const [sizing] = await asMigrator(
    (m) => m<{ id: string; modules: number }[]>`
      select id, (result_json -> 'rooftop' ->> 'moduleCount')::int as modules from sizings
       where opportunity_id = ${opportunityId} and entity_id = ${E} and kind = 'rooftop'
       order by created_at desc, id desc limit 1`,
  );
  if (sizing === undefined) throw new Error(`the lead ${opportunityId} has no sizing`);
  // The candidates are the module (C1, the sized part) and the cable (C2).
  const answer = JSON.stringify({
    lines: [
      { choice: 'C1', qty: String(sizing.modules) },
      { choice: 'C2', qty: '20' },
    ],
  });
  const logger = memoryLogger();
  const run = await runSizing(
    { eventId: newId(), entityId: E, opportunityId, sizingId: sizing.id },
    {
      provider: createAiProvider({
        claude: fakeModelTransport([fakeReply(answer)]),
        voyage: undefined,
        keyValue: memoryKeyValue(),
        logger,
      }),
      logger,
    },
  );
  if (run?.outcome !== 'proposed') {
    throw new Error(
      `the sizing agent's run ended ${run?.outcome ?? 'before it ran'}, not proposed`,
    );
  }
}

/** Files the agent's suggestions of every project afresh. */
export async function ensureSizingAgentJourneys(
  executiveId: string,
  converterId: string,
): Promise<void> {
  await ensureList(executiveId);
  const converter = principalFor('tele_caller_lc', [E], { id: converterId });
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  const leads: { kind: 'suggest' | 'approve' | 'change' | 'reject' | 'lost'; id: string }[] = [];
  for (const project of PROJECTS) {
    for (const kind of ['suggest', 'approve', 'change', 'reject', 'lost'] as const) {
      leads.push({
        kind,
        id: await ensureLead(converter, executive, SIZING_AGENT.leads[project][kind]),
      });
    }
  }
  const ids = leads.map((l) => l.id);
  // An earlier run's quotes stop standing and its suggestions go, so each lead is quoted afresh.
  await asMigrator(async (m) => {
    await m`update quotes set state = 'withdrawn', withdrawn_reason = 'Journey run reset',
                              state_changed_at = now()
             where opportunity_id = any(${ids}) and state in ('draft', 'sent', 'accepted')`;
    await m`delete from inbox_items
             where state = 'open' and created_by = ${AGENT_PRINCIPAL_IDS['agent:sizing']}
               and subject_id = any(${ids})`;
  });
  await setting(IDS.cap, null, { cap: 100_000 }, executiveId);
  try {
    for (const autonomy of ['suggest', 'needs_approval'] as const) {
      await setting(IDS.autonomy, 'sales.quote.create', { autonomy }, executiveId);
      for (const lead of leads) {
        if ((lead.kind === 'suggest') === (autonomy === 'suggest')) await fileSuggestion(lead.id);
      }
    }
  } finally {
    await asMigrator((m) => m`delete from agent_configs where id in (${IDS.cap}, ${IDS.autonomy})`);
  }
}
