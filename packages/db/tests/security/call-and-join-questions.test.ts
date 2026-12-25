import { newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testPhone,
  withoutContext,
} from '../../src/testing/index';

// The two questions the leads and customers screens ask before a press
// (docs/runs/phase7/vs-customers.md, the fix round): whether a number is on the do-not-disturb list
// by any record that holds it, and whether a pair of customers can only be joined with a company
// outside the request. Each answers one boolean, to whoever may ask it, about a customer of the
// request's companies, and refuses anyone else.

afterAll(closeDb);

let caller: Principal;
let colleague: Principal;
let abroad: Principal;

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  const refused: unknown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  if (!(refused instanceof Error)) throw new Error('expected the statement to fail');
  return refused.cause instanceof Error ? refused.cause.message : refused.message;
}

const ask = async (who: Principal, query: SQL): Promise<boolean | undefined> => {
  const [row] = (await asPrincipal(who, ({ tx }) => tx.execute(query))) as unknown as {
    answer: boolean;
  }[];
  return row?.answer;
};

/** A customer of `owner` in `entityIds`, whose owner contact holds the number. */
async function customer(
  owner: Principal,
  entityIds: readonly number[],
  e164: string,
): Promise<{ account: string; phone: string }> {
  const [account, contact, phone] = [newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
               values (${account}, 'farm', 'Question customer', ${owner.id})`;
      for (const entityId of entityIds) {
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
                 values (${newId()}, ${account}, ${entityId}, ${owner.id}, ${owner.id})`;
      }
      await tx`insert into contacts (id, name, created_by)
               values (${contact}, 'Question person', ${owner.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
               values (${account}, ${contact}, 'owner', ${owner.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
               values (${phone}, ${contact}, ${e164}, true, ${owner.id})`;
    }),
  );
  return { account, phone };
}

beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_cc', [1]);
  colleague = await createTestPrincipal('tele_caller_cc', [1]);
  abroad = await createTestPrincipal('tele_caller_cc', [2]);
});

describe('app.phone_on_dnd()', () => {
  const onDnd = (who: Principal, phone: string) =>
    ask(who, sql`select app.phone_on_dnd(${phone}::uuid) as answer`);
  const registered = (phone: string, listed: boolean, daysAgo: number | null) =>
    asMigrator(
      (m) => m`update contact_phones
                  set is_dnd = ${listed},
                      dnd_checked_at = now() - ${daysAgo}::int * interval '1 day'
                where id = ${phone}`,
    );

  it('answers for the number, whichever record of it the register’s answer stands on', async () => {
    const e164 = `+91${testPhone()}`;
    const mine = await customer(caller, [1], e164);
    const others = [await customer(colleague, [1], e164), await customer(abroad, [2], e164)];
    const another = await customer(caller, [1], `+91${testPhone()}`);
    expect(await onDnd(caller, mine.phone)).toBe(false);
    for (const { phone } of others) {
      await registered(phone, true, 3);
      expect(await onDnd(caller, mine.phone)).toBe(true);
      await registered(phone, false, null);
    }
    expect(await onDnd(caller, mine.phone)).toBe(false);
    // Another number of the same caller is not touched by it.
    await registered(others[0]?.phone ?? '', true, 3);
    expect(await onDnd(caller, another.phone)).toBe(false);
  });

  it('goes by the register’s latest answer for the number', async () => {
    const e164 = `+91${testPhone()}`;
    const mine = await customer(caller, [1], e164);
    const theirs = await customer(colleague, [1], e164);
    await registered(theirs.phone, true, 5);
    await registered(mine.phone, false, 2);
    expect(await onDnd(caller, mine.phone)).toBe(false);
    await registered(mine.phone, false, 9);
    expect(await onDnd(caller, mine.phone)).toBe(true);
    // One that is marked without a time stands until it is taken off itself.
    await registered(theirs.phone, true, null);
    await registered(mine.phone, false, 0);
    expect(await onDnd(caller, mine.phone)).toBe(true);
  });

  it('refuses, never answering "not on the list", whoever may not ask or a phone of no company of theirs', async () => {
    const mine = await customer(caller, [1], `+91${testPhone()}`);
    const hr = await createTestPrincipal('hr_admin', [1]);
    expect(await failure(onDnd(hr, mine.phone))).toMatch(
      /crm.lead.read, crm.account.read or calls.log is required/,
    );
    expect(await failure(onDnd(abroad, mine.phone))).toMatch(/of no customer of a company/);
    expect(await failure(onDnd(caller, newId()))).toMatch(/of no customer of a company/);
    expect(
      await failure(withoutContext(sql`select app.phone_on_dnd(${mine.phone}::uuid)`)),
    ).toMatch(/is required/);
  });
});

describe('app.pair_needs_other_company()', () => {
  const needs = (who: Principal, first: string, second: string) =>
    ask(who, sql`select app.pair_needs_other_company(${first}::uuid, ${second}::uuid) as answer`);

  it('says whether either of the two is with a company outside the request', async () => {
    const both = await customer(caller, [1, 2], `+91${testPhone()}`);
    const [one, two] = [
      await customer(caller, [1], `+91${testPhone()}`),
      await customer(caller, [1], `+91${testPhone()}`),
    ];
    const gm = await createTestPrincipal('general_manager', [1]);
    const wide = await createTestPrincipal('general_manager', [1, 2]);
    expect(await needs(gm, one.account, two.account)).toBe(false);
    expect(await needs(gm, one.account, both.account)).toBe(true);
    expect(await needs(gm, both.account, one.account)).toBe(true);
    expect(await needs(wide, both.account, one.account)).toBe(false);
  });

  it('is refused to whoever may not join customers, and for a pair of no company of theirs', async () => {
    const [one, two] = [
      await customer(caller, [1], `+91${testPhone()}`),
      await customer(caller, [1], `+91${testPhone()}`),
    ];
    const accounts = await createTestPrincipal('accounts', [1]);
    for (const who of [caller, accounts, principalFor('agent:triage', [1])]) {
      expect(await failure(needs(who, one.account, two.account))).toMatch(
        /a person holding crm.lead.merge is required/,
      );
    }
    const gm2 = await createTestPrincipal('general_manager', [2]);
    expect(await failure(needs(gm2, one.account, two.account))).toMatch(
      /the pair is of no company of the request/,
    );
  });
});
