// TC3's journeys (`e2e/reconciliation.spec.ts`), written by the seed on the host. Per project, a
// dealer of company 1 with its own GSTIN and one confirmed order (FN1's helpers), whose payments
// the platform planned on confirmation, and a Tally receipt of that dealer for the order's first payment
// that waits in the review queue, unlinked, beside a second one of a small part of it, which
// somebody else matches while the first one's question is open. Each run puts both back in the queue
// and the order's payments back as planned, so Accounts link it and unlink it afresh. Every figure,
// number and GSTIN is a test value for the journeys alone, never a client figure.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { PROJECTS, type ProjectName, type ReconciliationJourneySeed } from '../support/users';
import { ensureConfirmedOrder, ensureDealer } from './finance';

const COMPANY = 1;
/** The Tally company the journeys' receipts come from, as Tally names it. */
const TALLY_COMPANY = 'Shakti Supreme journeys';
/** The journeys' own connector, a principal of its own, which sends nothing. */
export const CONNECTOR_ID = '01990000-0000-7000-8000-00000000c301';

// Orders 9121 to 9123: FN3's collections journeys hold 9111 to 9113 in the same company
// (`e2e/setup/collections.ts`), and FN1's finance journeys 9101 to 9106.
const DEALERS: Record<ProjectName, { name: string; gstin: string; soNo: string; voucher: string }> =
  {
    'desktop-light': {
      name: 'Sambhar Solar Agency',
      gstin: '08TCRLA9111F1ZF',
      soNo: 'SS/SO/2026-27/9121',
      voucher: 'RCT/9111',
    },
    'desktop-dark': {
      name: 'Kuchaman Pump Traders',
      gstin: '08TCRLB9112F1ZD',
      soNo: 'SS/SO/2026-27/9122',
      voucher: 'RCT/9112',
    },
    phone: {
      name: 'Didwana Solar Store',
      gstin: '08TCRLC9113F1ZB',
      soNo: 'SS/SO/2026-27/9123',
      voucher: 'RCT/9113',
    },
  };

/** The second receipt of each dealer: its number, and a sum well under the order's. */
const PART = { voucher: (first: string) => `${first}/2`, amount: '545.00' };

/** A receipt's place among the journeys' own, fixed per project: the second ones come after. */
const placeOf = (project: ProjectName, part: boolean): number =>
  PROJECTS.indexOf(project) + 1 + (part ? PROJECTS.length : 0);

/** A receipt's GUID in Tally's shape. */
const guidOf = (place: number): string => `7c3e1d20-4b5a-4c6d-8e7f-9a0b1c2d3e4f-${String(place)}`;

/** The journeys' connector, made once. */
async function ensureConnector(executiveId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into principals (id, kind, display_name)
               values (${CONNECTOR_ID}, 'system', 'Journeys Tally connector')
               on conflict (id) do nothing`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
               values (${CONNECTOR_ID}, 'Journeys Tally connector', ${tx.json({ v: 1 })}, 'jr01',
                       ${executiveId})
               on conflict (id) do nothing`;
    }),
  );
}

/**
 * One of the project's receipts waiting unlinked for the order's first payment, or a part of it (`part`), its earlier links and payments
 * removed and the order's payments put back as planned (due once they fell due, else pending).
 */
async function resetReceipt(
  project: ProjectName,
  orderId: string,
  dealer: (typeof DEALERS)[ProjectName],
  part = false,
): Promise<string> {
  const place = placeOf(project, part);
  const guid = guidOf(place);
  return asMigrator((m) =>
    m.begin(async (tx) => {
      // Links and payments are append-only; the journeys' own rows are removed past the triggers.
      await tx`set local session_replication_role = replica`;
      const [first] = await tx<{ amount: string }[]>`
        select amount::numeric(14, 2)::text as amount from payment_milestones
         where sales_order_id = ${orderId} and seq = 1`;
      await tx`delete from payments where tally_voucher_id in
                 (select id from tally_vouchers where guid = ${guid})`;
      await tx`delete from reconciliation_links where tally_voucher_id in
                 (select id from tally_vouchers where guid = ${guid})`;
      await tx`update payment_milestones
                  set paid_amount = 0,
                      state = case when due_on is null then 'pending' else 'due' end
                where sales_order_id = ${orderId} and state in ('part_paid', 'paid')`;
      const [row] = await tx<{ id: string }[]>`
        insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                 type_name, voucher_no, voucher_date, party_name, party_gstin, buyer_order_no, amount,
                 is_cancelled, is_optional, payload_json, state, state_changed_at, received_at,
                 updated_at)
        values (${newId()}, ${COMPANY}, ${TALLY_COMPANY}, ${CONNECTOR_ID}, ${guid},
                ${place}, 'receipt', 'Receipt',
                ${part ? PART.voucher(dealer.voucher) : dealer.voucher},
                '2026-11-20', ${dealer.name}, ${dealer.gstin}, null,
                ${part ? PART.amount : (first?.amount ?? '27889.00')},
                false, false, '{}'::jsonb, 'unlinked', now(), now(), now())
        on conflict (guid) do update
           set state = 'unlinked', state_changed_at = now(), updated_at = now(),
               amount = excluded.amount, deleted_at = null
        returning id`;
      if (row === undefined) throw new Error('the journeys receipt was not written');
      return row.id;
    }),
  );
}

/** Makes the reconciliation journeys' orders and receipts and answers what they need. */
export async function ensureReconciliationJourneys(
  executiveId: string,
  converterId: string,
): Promise<ReconciliationJourneySeed> {
  await ensureConnector(executiveId);
  const receipts = {} as ReconciliationJourneySeed['receipts'];
  for (const project of PROJECTS) {
    const dealer = DEALERS[project];
    const accountId = await ensureDealer(executiveId, converterId, dealer.name);
    await asMigrator((m) => m`update accounts set gstin = ${dealer.gstin} where id = ${accountId}`);
    const orderId = await ensureConfirmedOrder(converterId, accountId, dealer.soNo);
    const voucherId = await resetReceipt(project, orderId, dealer);
    await resetReceipt(project, orderId, dealer, true);
    receipts[project] = {
      voucherId,
      voucherNo: dealer.voucher,
      partNo: PART.voucher(dealer.voucher),
      orderId,
      soNo: dealer.soNo,
      dealer: dealer.name,
    };
  }
  return { entityId: COMPANY, receipts };
}
