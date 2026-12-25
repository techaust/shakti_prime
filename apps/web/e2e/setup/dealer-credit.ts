// The dealers of `e2e/dealer-credit.spec.ts`'s pictures, written by the seed on the host once per
// database (`e2e/dealer-credit-fixtures.ts`): the customers and the held order as the table owner,
// their limit and dues through the commands, as Accounts enters them.
import { newId } from '@shakti/contracts';
import { asMigrator, principalFor, tierId } from '@shakti/db/testing';
import { executeCommand, recordDealerOutstanding, setDealerTerms } from '@shakti/domain';
import { DEALER_CREDIT_JOURNEY as j } from '../dealer-credit-fixtures';

export async function ensureDealerCreditJourneys(executiveId: string): Promise<void> {
  const { entityId } = j.company;
  const executive = principalFor('executive', [entityId], { id: executiveId });
  const [made] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from accounts where id = ${j.held.accountId}`,
  );
  if (made !== undefined) return;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const { accountId, name } of [j.held, j.noLimit]) {
        await tx`insert into accounts (id, type, name, tier_id, created_by)
          values (${accountId}, 'dealer', ${name}, ${tierId('dealer')}, ${executive.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${accountId}, ${entityId}, ${executive.id}, ${executive.id})`;
      }
      const { id, soNo, total, heldAt } = j.held.order;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, credit_held_at, credit_hold_reason,
                 credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                 created_by)
        values (${id}, ${entityId}, ${soNo}, '2098-99', ${j.held.accountId}, 'dealer',
                ${tierId('dealer')}, '08', 'intra', 'draft', ${heldAt}, 'credit_limit_exceeded',
                '{}'::jsonb, ${total}, 0, 0, 0, 0, 0, ${total}, ${executive.id})`;
    }),
  );
  const scope = { entityIds: [entityId] };
  const { accountId, creditLimit, creditDays } = j.held;
  await executeCommand(executive, scope, setDealerTerms, {
    entityId,
    accountId,
    creditLimit,
    creditDays,
    seen: { creditLimit: null, creditDays: null },
  });
  for (const dealer of [j.held, j.noLimit]) {
    await executeCommand(executive, scope, recordDealerOutstanding, {
      entityId,
      accountId: dealer.accountId,
      outstanding: dealer.outstanding,
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: j.asOf,
    });
  }
}
