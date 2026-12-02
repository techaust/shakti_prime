// F4's journey fixtures (`e2e/expenses.spec.ts`), written by the seed on the host as the table
// owner: Accounts (the journeys' office person) on company 1's staff list, so she can claim her
// own expenses. Her name and joining day are test values for these journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

/** Puts the office person on company 1's staff list, once; a later seed leaves her row as it is. */
export async function ensureExpenseJourneys(ids: {
  executive: string;
  accounts: string;
}): Promise<void> {
  await asMigrator(async (m) => {
    const [found] = await m<{ id: string }[]>`
      select id from employees where entity_id = 1 and user_id = ${ids.accounts}`;
    if (found) {
      await m`update employees set active = true, left_on = null, updated_by = ${ids.executive}
               where id = ${found.id}`;
      return;
    }
    await m`insert into employees (id, entity_id, user_id, name, office, joined_on, created_by)
            values (${newId()}, 1, ${ids.accounts}, 'Pooja Agarwal', 'Head office', '2026-04-01',
                    ${ids.executive})`;
  });
}
