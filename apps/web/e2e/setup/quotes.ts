// The quote journeys' fixtures (`e2e/quotes.spec.ts`), written by the seed on the host: a price
// tier, two items with their own GST rates and a price list of that tier in the journeys' company
// and the snapshot company, made once. Every price and rate here is a test value for the journeys
// alone, never a client figure (PRICE-2, PRICE-4); the tier says so in its name. Then, in the
// snapshot company, one sized lead with one quote made by the seed's Executive, for the screenshots
// of the list, the quote and the builder, and the quotation printed from that real quote; and, in
// the journeys' company, one sized lead per project with no tier yet, which the journey prices.
import { SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  createQuote,
  createLead,
  executeCommand,
  executeQuery,
  expireQuotes,
  loadCompanyForPrint,
  loadQuoteForPrint,
  recordSizing,
  setAccountTier,
} from '@shakti/domain';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileStore } from '../../src/files/store';
import { companyPrintOf, quotePrintOf } from '../../src/print/documents';
import { renderQuote } from '../../src/print/quote-template';
import { systemWorkersPrincipal } from '../../src/workers/events/system-principal';
import { PRINT_PAGES_DIR } from './print-pages';
import {
  PROJECTS,
  QUOTE_JOURNEY_COMPANY,
  QUOTE_JOURNEY_LEADS,
  QUOTE_START_LEADS,
  QUOTE_TIER,
  SNAPSHOT_COMPANY,
  SNAPSHOT_QUOTE_LEAD,
  type QuoteJourneySeed,
} from '../support/users';
import { shownQuote } from './shown-total';

const id = (n: number) => `0199e2e0-0000-7000-8000-00000000f${n.toString(16).padStart(3, '0')}`;
/** The journeys' tier, its items and its price lists, which the order fixtures price from too. */
export const QUOTE_JOURNEY_IDS = {
  tier: id(0x001),
  module: id(0x002),
  cable: id(0x003),
  moduleRate: id(0x004),
  cableRate: id(0x005),
  journeyList: id(0x006),
  snapshotList: id(0x007),
  journeyPrices: [id(0x008), id(0x009)],
  snapshotPrices: [id(0x00a), id(0x00b)],
};

/** The lists' first day (IST), the time the catalogue rows and prices are stamped with. */
const SEEDED_AT = '2026-04-01T00:00:00+05:30';

/** The tier, items, rates and lists, made once and kept as they are. */
async function ensureCatalogue(executiveId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values (${QUOTE_JOURNEY_IDS.tier}, 'journeys', ${QUOTE_TIER})
               on conflict (id) do nothing`;
      // Dated on the lists' first day, so the catalogue and the price lists show the same
      // "Last changed" in their screenshots whatever day the journeys run.
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json, created_at, updated_at) values
               (${QUOTE_JOURNEY_IDS.module}, 'JRN-MOD-540', 'Solar module 540 Wp', 'solar_module', '8541', 'nos',
                true, ${tx.json({ wp: 540 })}, ${SEEDED_AT}, ${SEEDED_AT}),
               (${QUOTE_JOURNEY_IDS.cable}, 'JRN-CBL-4', 'Solar cable 4 sq mm', 'cable', '8544', 'metre', false,
                '{}'::jsonb, ${SEEDED_AT}, ${SEEDED_AT})
               on conflict (id) do nothing`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
               (${QUOTE_JOURNEY_IDS.moduleRate}, ${QUOTE_JOURNEY_IDS.module}, 12.00, '2026-04-01', 'journeys'),
               (${QUOTE_JOURNEY_IDS.cableRate}, ${QUOTE_JOURNEY_IDS.cable}, 18.00, '2026-04-01', 'journeys')
               on conflict (id) do nothing`;
      for (const [list, entityId, [modulePrice = '', cablePrice = '']] of [
        [
          QUOTE_JOURNEY_IDS.journeyList,
          QUOTE_JOURNEY_COMPANY.entityId,
          QUOTE_JOURNEY_IDS.journeyPrices,
        ],
        [
          QUOTE_JOURNEY_IDS.snapshotList,
          SNAPSHOT_COMPANY.entityId,
          QUOTE_JOURNEY_IDS.snapshotPrices,
        ],
      ] as const) {
        const [found] = await tx<
          { n: number }[]
        >`select count(*)::int as n from price_lists where id = ${list}`;
        if ((found?.n ?? 0) > 0) continue;
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
                 values (${list}, ${QUOTE_JOURNEY_IDS.tier}, ${entityId}, 1, '2026-04-01', ${executiveId}, now())`;
        await tx`alter table price_list_items disable trigger price_list_items_log_change`;
        await tx`insert into price_list_items (id, price_list_id, item_id, price, created_at, updated_at) values
                 (${modulePrice}, ${list}, ${QUOTE_JOURNEY_IDS.module}, 12000.00, ${SEEDED_AT}, ${SEEDED_AT}),
                 (${cablePrice}, ${list}, ${QUOTE_JOURNEY_IDS.cable}, 85.50, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`alter table price_list_items enable trigger price_list_items_log_change`;
      }
    }),
  );
}

/** Puts a customer on a price tier, or on none, from their page as it stands. */
export async function giveTier(
  owner: Principal,
  entityId: number,
  accountId: string,
  tierId: string | null,
): Promise<void> {
  const [now] = await asMigrator(
    (m) => m<{ tier: string | null }[]>`
      select tier_id::text as tier from accounts where id = ${accountId}`,
  );
  const seen = { tierId: now?.tier ?? null };
  await executeCommand(owner, {}, setAccountTier, { entityId, accountId, tierId, seen });
}

const ROOFTOP = { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 } as const;

/**
 * A lead of the rooftop line in one company owned by `owner`, found again by its owner, company
 * and contact name, and sized once; the customer is given the journeys' tier when `tier` is set.
 */
export async function ensureSizedLead(
  owner: Principal,
  entityId: number,
  lead: { name: string; phone: string },
  tier: boolean,
): Promise<{ leadId: string; accountId: string }> {
  const [found] = await asMigrator(
    (m) => m<{ id: string; account_id: string }[]>`
      select o.id, o.account_id
        from opportunities o
        join account_contacts ac on ac.account_id = o.account_id
        join contacts c on c.id = ac.contact_id
       where o.owner_id = ${owner.id} and o.entity_id = ${entityId} and c.name = ${lead.name}
       limit 1`,
  );
  const scope = { entityIds: [entityId] };
  let leadId = found?.id;
  let accountId = found?.account_id;
  if (leadId === undefined || accountId === undefined) {
    const made = await executeCommand(owner, scope, createLead, {
      entityId,
      pipelineKey: 'residential_rooftop',
      contact: { name: lead.name, phone: lead.phone },
      account: { type: 'household' },
      site: { type: 'rooftop', village: 'Sanganer', pin: '302029' },
      sourceCode: 'walk_in',
    });
    leadId = made.id;
    accountId = made.account.id;
    await sizeRooftop(owner, entityId, leadId);
  }
  // The journeys set the tier themselves on Account 360, so it is cleared for every run.
  await giveTier(owner, entityId, accountId, tier ? QUOTE_JOURNEY_IDS.tier : null);
  return { leadId, accountId };
}

/** The size every rooftop lead of these journeys is given. */
export async function sizeRooftop(
  owner: Principal,
  entityId: number,
  leadId: string,
): Promise<void> {
  await executeCommand(owner, { entityIds: [entityId] }, recordSizing, {
    entityId,
    opportunityId: leadId,
    sizing: { kind: 'rooftop', inputs: { ...ROOFTOP } },
  });
}

/** A qualified lead of the journeys' company on the journeys' tier, made afresh each run. */
export async function freshLead(
  owner: Principal,
  { name, village, pipelineKey }: { name: string; village: string; pipelineKey: string },
): Promise<{ leadId: string; accountId: string }> {
  const entityId = QUOTE_JOURNEY_COMPANY.entityId;
  // A number of its own each run, so the enquiry never joins an earlier run's lead.
  const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const lead = await executeCommand(owner, { entityIds: [entityId] }, createLead, {
    entityId,
    pipelineKey,
    contact: { name, phone },
    account: { type: 'household' },
    site: { type: pipelineKey === 'farmer_pumps' ? 'borewell' : 'rooftop', village, pin: '302029' },
    sourceCode: 'walk_in',
  });
  await giveTier(owner, entityId, lead.account.id, QUOTE_JOURNEY_IDS.tier);
  return { leadId: lead.id, accountId: lead.account.id };
}

/** A quote is due from the Qualified stage on, so who a new quote is for shows these leads. */
async function qualify(leadIds: readonly string[]): Promise<void> {
  await asMigrator(
    (m) => m`update opportunities o set stage_id = q.id
               from pipeline_stages q
              where q.pipeline_id = o.pipeline_id and q.key = 'qualified' and q.archived_at is null
                and o.id = any(${[...leadIds]}::uuid[])`,
  );
}

/** Per project: the leads a new quote starts from, and one whose quote has run out. */
async function ensureStartLeads(owner: Principal): Promise<QuoteJourneySeed['start']> {
  const entityId = QUOTE_JOURNEY_COMPANY.entityId;
  const start = {} as QuoteJourneySeed['start'];
  const lapsed: string[] = [];
  for (const project of PROJECTS) {
    const { village, ...names } = QUOTE_START_LEADS[project];
    const rooftop = { village, pipelineKey: 'residential_rooftop' };
    const unsized = await freshLead(owner, {
      name: names.unsized,
      village,
      pipelineKey: 'farmer_pumps',
    });
    const ready = await freshLead(owner, { name: names.ready, ...rooftop });
    // Not at Qualified, so it is not among those a new quote may be for.
    const ranOut = await freshLead(owner, { name: names.ranOut, ...rooftop });
    const answerLost = await freshLead(owner, {
      name: names.answerLost,
      ...rooftop,
      village: 'Behror',
    });
    for (const { leadId } of [ready, ranOut, answerLost]) {
      await sizeRooftop(owner, entityId, leadId);
    }
    await qualify([ready.leadId, unsized.leadId]);
    const quote = await executeCommand(
      owner,
      { entityIds: [entityId] },
      createQuote,
      await shownQuote(owner, {
        entityId,
        opportunityId: ranOut.leadId,
        lines: [
          { itemId: QUOTE_JOURNEY_IDS.module, qty: '4' },
          { itemId: QUOTE_JOURNEY_IDS.cable, qty: '30' },
        ],
      }),
    );
    lapsed.push(quote.id);
    start[project] = {
      unsizedLeadId: unsized.leadId,
      ranOutQuoteId: quote.id,
      answerLostLeadId: answerLost.leadId,
    };
  }
  await asMigrator(
    (m) => m`update quotes set valid_until = now() - interval '1 day'
              where id = any(${lapsed}::uuid[])`,
  );
  // As the daily job marks them.
  await executeCommand(
    principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
    { entityIds: [entityId] },
    expireQuotes,
    { entityId },
  );
  return start;
}

/** The quotation page printed from the snapshot quote with the real loader, for `print.spec.ts`. */
async function writeRealQuotePage(quoteId: string): Promise<void> {
  const worker = systemWorkersPrincipal(SNAPSHOT_COMPANY.entityId);
  const scope = { entityIds: [SNAPSHOT_COMPANY.entityId] };
  const quote = await executeQuery(worker, scope, (q) => loadQuoteForPrint(q, quoteId), {
    name: 'e2eQuotePrint',
  });
  const company = await executeQuery(
    worker,
    scope,
    (q) => loadCompanyForPrint(q, SNAPSHOT_COMPANY.entityId),
    { name: 'e2eQuoteCompany' },
  );
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the printed quote');
  const printed = quotePrintOf(
    quote,
    await companyPrintOf(company, {
      store,
      cipher: undefined,
      entityId: SNAPSHOT_COMPANY.entityId,
    }),
  );
  mkdirSync(PRINT_PAGES_DIR, { recursive: true });
  writeFileSync(join(PRINT_PAGES_DIR, 'quote-real.html'), (await renderQuote(printed)).html);
}

/** Makes the quote fixtures once and answers what the journeys need of them. */
export async function ensureQuoteJourneys(executiveId: string): Promise<QuoteJourneySeed> {
  await ensureCatalogue(executiveId);
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });

  const snapshot = await ensureSizedLead(
    executive,
    SNAPSHOT_COMPANY.entityId,
    SNAPSHOT_QUOTE_LEAD,
    true,
  );
  const [quote] = await asMigrator(
    (m) => m<{ id: string; quote_no: string }[]>`
      select id, quote_no from quotes where opportunity_id = ${snapshot.leadId}
       order by created_at limit 1`,
  );
  let snapshotQuote: { id: string; quote_no: string } | undefined = quote;
  if (snapshotQuote === undefined) {
    const made = await executeCommand(
      executive,
      { entityIds: [SNAPSHOT_COMPANY.entityId] },
      createQuote,
      await shownQuote(executive, {
        entityId: SNAPSHOT_COMPANY.entityId,
        opportunityId: snapshot.leadId,
        lines: [
          { itemId: QUOTE_JOURNEY_IDS.module, qty: '5' },
          { itemId: QUOTE_JOURNEY_IDS.cable, qty: '20' },
        ],
      }),
    );
    snapshotQuote = { id: made.id, quote_no: made.quoteNo };
  }
  await writeRealQuotePage(snapshotQuote.id);

  const journeyLeads = {} as QuoteJourneySeed['journeyLeads'];
  for (const project of PROJECTS) {
    const lead = QUOTE_JOURNEY_LEADS[project];
    const made = await ensureSizedLead(executive, QUOTE_JOURNEY_COMPANY.entityId, lead, false);
    journeyLeads[project] = { accountId: made.accountId, name: lead.name };
  }
  return {
    snapshotLeadId: snapshot.leadId,
    snapshotQuoteId: snapshotQuote.id,
    snapshotQuoteNo: snapshotQuote.quote_no,
    journeyLeads,
    start: await ensureStartLeads(executive),
  };
}
