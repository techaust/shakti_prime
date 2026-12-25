// HR3's journeys (`e2e/incentives.spec.ts`), written by the seed on the host. Company 1 has one
// incentive rule for the Lead Converter's role on orders, released on payment, in force from June
// 2025, and the journeys' Lead Converter a monthly target from then on. Per project, a closed month
// of 2025 (June, July or August) with two of her orders: the first waits for its payment; the
// second is paid in full by a Tally receipt that Accounts link through TC3's own command, and its
// part is released on the `finance.order.paid` that link emits. Each run removes the month's close
// and ledger rows and the receipt's link, and closes the month again. Every figure, number and
// rate is a test value for the journeys alone, never a client figure: the engine ships with no rule.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, asOutboxPublisher, principalFor } from '@shakti/db/testing';
import {
  closeIncentiveMonth,
  executeCommand,
  linkVoucher,
  releaseOrderIncentives,
} from '@shakti/domain';
import { PROJECTS, type IncentiveJourneySeed, type ProjectName } from '../support/users';
import { ensureDealer } from './finance';
import { QUOTE_JOURNEY_IDS } from './quotes';

const COMPANY = 1;
const RULE_ID = '01990000-0000-7000-8000-00000000e301';
const TALLY_COMPANY = 'Shakti Supreme incentive journeys';
const CONNECTOR_ID = '01990000-0000-7000-8000-00000000e302';

/** Per project its month, its two orders (9131 to 9136) and the receipt of the second. */
const MONTHS: Record<
  ProjectName,
  { month: string; dealer: string; waiting: string; paid: string; voucher: string }
> = {
  'desktop-light': {
    month: '2025-06',
    dealer: 'Ladnun Solar Point',
    waiting: 'SS/SO/2026-27/9131',
    paid: 'SS/SO/2026-27/9132',
    voucher: 'RCT/9131',
  },
  'desktop-dark': {
    month: '2025-07',
    dealer: 'Sujangarh Pump Centre',
    waiting: 'SS/SO/2026-27/9133',
    paid: 'SS/SO/2026-27/9134',
    voucher: 'RCT/9133',
  },
  phone: {
    month: '2025-08',
    dealer: 'Ratangarh Solar Mart',
    waiting: 'SS/SO/2026-27/9135',
    paid: 'SS/SO/2026-27/9136',
    voucher: 'RCT/9135',
  },
};

const workers = () => ({
  ...principalFor('system:workers', [COMPANY]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** The rule, its slab, the connector and the converter's monthly target, made once. */
async function ensureRule(executiveId: string, converterId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [rule] = await tx<
        { id: string }[]
      >`select id from incentive_rules where id = ${RULE_ID}`;
      if (rule === undefined) {
        await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                   release_on, published_by)
          select ${RULE_ID}, ${COMPANY}, 'tele_caller_lc', 'orders', coalesce(max(version), 0) + 1,
                 '2025-06-01', 'flat', 'order_paid', ${executiveId}
            from incentive_rules where entity_id = ${COMPANY} and role_key = 'tele_caller_lc'
             and metric = 'orders'`;
        await tx`insert into incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
          values (${newId()}, ${COMPANY}, ${RULE_ID}, 0, 500.00)`;
        // Set as June 2025 began in India: the close reads a target as it stood at the month's end.
        await tx`insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on,
                   value, set_by, set_at)
          select ${newId()}, ${COMPANY}, 'caller', ${converterId},
                 coalesce(r.team_id, (select t.id from teams t where t.entity_id = ${COMPANY}
                                       order by t.id limit 1)),
                 'orders', 'month', '2025-06-01', 2, ${executiveId}, '2025-06-01T00:00:00+05:30'
            from user_entity_roles r where r.user_id = ${converterId} and r.entity_id = ${COMPANY}`;
      }
      await tx`insert into principals (id, kind, display_name)
               values (${CONNECTOR_ID}, 'system', 'Journeys incentive connector')
               on conflict (id) do nothing`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
               values (${CONNECTOR_ID}, 'Journeys incentive connector', ${tx.json({ v: 1 })}, 'jr03',
                       ${executiveId})
               on conflict (id) do nothing`;
    }),
  );
}

/**
 * An order of ₹10,000 of the dealer confirmed by the converter on the month's 10th, with an advance
 * of ₹6,000 and a balance of ₹4,000, made once; its payments put back as planned each run.
 */
async function ensureOrder(
  converterId: string,
  accountId: string,
  soNo: string,
  month: string,
): Promise<string> {
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from sales_orders
                                where entity_id = ${COMPANY} and so_no = ${soNo}`,
  );
  const id = found?.id ?? newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      if (found === undefined) {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${id}, ${COMPANY}, ${soNo}, '2025-26', ${accountId}, 'dealer', ${QUOTE_JOURNEY_IDS.tier},
                  '08', 'intra', 'confirmed', 10000, 0, 0, 0, 0, 0, 10000, ${`${month}-10T06:00:00Z`},
                  ${converterId}, ${converterId})`;
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   due_rule, due_days, state, due_on, created_by) values
          (${newId()}, ${COMPANY}, ${id}, 1, 'advance', 'Advance', 6000, 'on_confirmation', null, 'due',
           ${`${month}-10`}, ${converterId}),
          (${newId()}, ${COMPANY}, ${id}, 2, 'balance', 'Balance', 4000, 'before_dispatch', null,
           'pending', null, ${converterId})`;
      }
      await tx`delete from payments where sales_order_id = ${id}`;
      await tx`delete from reconciliation_links where sales_order_id = ${id}`;
      await tx`update payment_milestones
                  set paid_amount = 0, state = case when due_on is null then 'pending' else 'due' end
                where sales_order_id = ${id}`;
      await tx`update sales_orders set state = 'confirmed' where id = ${id}`;
    }),
  );
  return id;
}

/** The receipt paying the order in full, waiting unlinked in the review queue. */
async function waitingReceipt(
  project: ProjectName,
  voucherNo: string,
): Promise<{ id: string; version: number }> {
  const guid = `5d2c9e10-3a4b-4c5d-8e6f-7a8b9c0d1e2f-${String(PROJECTS.indexOf(project) + 1)}`;
  return asMigrator(async (m) => {
    const [row] = await m<{ id: string; version: number }[]>`
      insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
               voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
               state_changed_at, received_at, updated_at)
      values (${newId()}, ${COMPANY}, ${TALLY_COMPANY}, ${CONNECTOR_ID}, ${guid},
              ${PROJECTS.indexOf(project) + 1}, 'receipt', 'Receipt', ${voucherNo}, '2025-09-01', 10000,
              false, false, '{}'::jsonb, 'unlinked', now(), now(), now())
      on conflict (guid) do update
         set state = 'unlinked', state_changed_at = now(), updated_at = now(), deleted_at = null
      returning id, alter_id::int as version`;
    if (row === undefined) throw new Error('the journeys receipt was not written');
    return row;
  });
}

/** Makes the incentive journeys' months and answers what the journeys need of them. */
export async function ensureIncentiveJourneys(
  executiveId: string,
  converterId: string,
  accountsId: string,
): Promise<IncentiveJourneySeed> {
  await ensureRule(executiveId, converterId);
  const months = {} as IncentiveJourneySeed['months'];
  for (const project of PROJECTS) {
    const seed = MONTHS[project];
    const accountId = await ensureDealer(executiveId, converterId, seed.dealer);
    await ensureOrder(converterId, accountId, seed.waiting, seed.month);
    const paidOrder = await ensureOrder(converterId, accountId, seed.paid, seed.month);
    // The month's close and ledger again from the start.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from incentive_accruals a
                  where a.entity_id = ${COMPANY}
                    and (a.month = ${`${seed.month}-01`}
                         or exists (select 1 from incentive_accruals x
                                     where x.id = a.accrual_id and x.month = ${`${seed.month}-01`}))`;
        await tx`delete from incentive_closes
                  where entity_id = ${COMPANY} and month = ${`${seed.month}-01`}`;
      }),
    );
    await executeCommand(workers(), { entityIds: [COMPANY] }, closeIncentiveMonth, {
      entityId: COMPANY,
      month: seed.month,
    });
    // Accounts link the receipt that pays the second order in full; its part is released on the
    // order's payment.
    const receipt = await waitingReceipt(project, seed.voucher);
    await executeCommand(
      principalFor('accounts', [COMPANY], { id: accountsId }),
      { entityIds: [COMPANY] },
      linkVoucher,
      {
        entityId: COMPANY,
        voucherId: receipt.id,
        refType: 'sales_order',
        refId: paidOrder,
        shown: { version: receipt.version, amount: '10000.00', owed: '10000.00' },
      },
    );
    const [paid] = await asOutboxPublisher(
      (p) => p<{ id: string }[]>`
        select id from outbox_events where aggregate_id = ${paidOrder} and type = 'finance.order.paid'
         order by sequence desc limit 1`,
    );
    if (paid === undefined) throw new Error('the journeys order was not paid in full');
    await executeCommand(workers(), { entityIds: [COMPANY] }, releaseOrderIncentives, {
      entityId: COMPANY,
      orderId: paidOrder,
      eventId: paid.id,
    });
    months[project] = { month: seed.month, waitingSoNo: seed.waiting, paidSoNo: seed.paid };
  }
  return { entityId: COMPANY, converterId, months };
}
