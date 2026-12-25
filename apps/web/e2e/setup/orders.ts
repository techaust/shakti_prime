// The order journeys' fixtures (`e2e/orders.spec.ts`), written by the seed on the host. Every
// price, credit limit and outstanding figure here is a test value for the journeys alone, never a
// client figure (SALE-4, SALE-6): the dealers are priced from the journeys' own tier (`QUOTE_TIER`).
// Per project, a fresh sized lead in the journeys' company whose quote the journey makes, accepts
// and confirms; a dealer there with a small limit, whose orders are always held; a dealer of company
// 1 for Accounts; and one of company 1 the Store Manager looks after, with one confirmed order. In
// the snapshot company, one dealer with terms, an outstanding entry and one draft order, made once,
// for the screenshots.
import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  createSalesOrder,
  executeCommand,
  recordDealerOutstanding,
  setDealerTerms,
} from '@shakti/domain';
import {
  CREDIT_DEALERS,
  HELD_DEALERS,
  ORDER_JOURNEY_LEADS,
  PROJECTS,
  QUOTE_JOURNEY_COMPANY,
  SNAPSHOT_COMPANY,
  SNAPSHOT_DEALER,
  STORE_DEALERS,
  type OrderJourneySeed,
} from '../support/users';
import { ensureConfirmedOrder, ensureDealer as ensureDealerOf } from './finance';
import { freshLead, QUOTE_JOURNEY_IDS, sizeRooftop } from './quotes';
import { shownOrder } from './shown-total';

/** A dealer of one company on the journeys' tier, made once and found again by its name. */
async function ensureDealer(
  executive: Principal,
  entityId: number,
  name: string,
): Promise<{ accountId: string; made: boolean }> {
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select a.id from accounts a
        join account_entities ae on ae.account_id = a.id and ae.entity_id = ${entityId}
       where a.type = 'dealer' and a.name = ${name} and a.archived_at is null
       limit 1`,
  );
  if (found) return { accountId: found.id, made: false };
  const accountId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, tier_id, created_by)
               values (${accountId}, 'dealer', ${name}, ${QUOTE_JOURNEY_IDS.tier}, ${executive.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${accountId}, ${entityId}, ${executive.id}, ${executive.id})`;
    }),
  );
  return { accountId, made: true };
}

/** A sized rooftop lead of the journeys' company on the journeys' tier, made afresh each run. */
async function freshSizedLead(
  executive: Principal,
  name: string,
): Promise<{ leadId: string; accountId: string }> {
  const lead = await freshLead(executive, {
    name,
    village: 'Sanganer',
    pipelineKey: 'residential_rooftop',
  });
  await sizeRooftop(executive, QUOTE_JOURNEY_COMPANY.entityId, lead.leadId);
  return lead;
}

/** Makes the order fixtures and answers what the journeys need of them. */
export async function ensureOrderJourneys(
  executiveId: string,
  storeManagerId: string,
): Promise<OrderJourneySeed> {
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });

  const acceptLeads = {} as OrderJourneySeed['acceptLeads'];
  const heldDealers = {} as OrderJourneySeed['heldDealers'];
  const creditDealers = {} as OrderJourneySeed['creditDealers'];
  const storeOrders = {} as OrderJourneySeed['storeOrders'];
  for (const project of PROJECTS) {
    const name = ORDER_JOURNEY_LEADS[project];
    acceptLeads[project] = { ...(await freshSizedLead(executive, name)), name };

    const held = await ensureDealer(
      executive,
      QUOTE_JOURNEY_COMPANY.entityId,
      HELD_DEALERS[project],
    );
    if (held.made) {
      // A limit below any order of the journeys' prices, so every run's order is held.
      await executeCommand(
        executive,
        { entityIds: [QUOTE_JOURNEY_COMPANY.entityId] },
        setDealerTerms,
        {
          entityId: QUOTE_JOURNEY_COMPANY.entityId,
          accountId: held.accountId,
          creditLimit: '1000.00',
          creditDays: 30,
          seen: { creditLimit: null, creditDays: null },
        },
      );
    }
    heldDealers[project] = { accountId: held.accountId, name: HELD_DEALERS[project] };

    const credit = await ensureDealer(executive, 1, CREDIT_DEALERS[project]);
    creditDealers[project] = { accountId: credit.accountId, name: CREDIT_DEALERS[project] };

    const store = STORE_DEALERS[project];
    const storeDealer = await ensureDealerOf(executiveId, storeManagerId, store.name);
    storeOrders[project] = await ensureConfirmedOrder(storeManagerId, storeDealer, store.orderNo);
  }

  const snapshotScope = { entityIds: [SNAPSHOT_COMPANY.entityId] };
  const snapshot = await ensureDealer(executive, SNAPSHOT_COMPANY.entityId, SNAPSHOT_DEALER);
  if (snapshot.made) {
    await executeCommand(executive, snapshotScope, setDealerTerms, {
      entityId: SNAPSHOT_COMPANY.entityId,
      accountId: snapshot.accountId,
      creditLimit: '200000.00',
      creditDays: 30,
      seen: { creditLimit: null, creditDays: null },
    });
    await executeCommand(executive, snapshotScope, recordDealerOutstanding, {
      entityId: SNAPSHOT_COMPANY.entityId,
      accountId: snapshot.accountId,
      outstanding: '45000.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: '2026-09-30',
    });
  }
  const [order] = await asMigrator(
    (m) => m<{ id: string; so_no: string }[]>`
      select id, so_no from sales_orders where account_id = ${snapshot.accountId}
       order by created_at limit 1`,
  );
  let snapshotOrder: { id: string; so_no: string } | undefined = order;
  if (snapshotOrder === undefined) {
    const made = await executeCommand(
      executive,
      snapshotScope,
      createSalesOrder,
      await shownOrder(executive, {
        entityId: SNAPSHOT_COMPANY.entityId,
        accountId: snapshot.accountId,
        lines: [
          { itemId: QUOTE_JOURNEY_IDS.module, qty: '3' },
          { itemId: QUOTE_JOURNEY_IDS.cable, qty: '20' },
        ],
      }),
    );
    snapshotOrder = { id: made.id, so_no: made.soNo };
  }
  return {
    acceptLeads,
    heldDealers,
    creditDealers,
    storeOrders,
    snapshotDealerId: snapshot.accountId,
    snapshotOrderId: snapshotOrder.id,
    snapshotOrderNo: snapshotOrder.so_no,
  };
}
