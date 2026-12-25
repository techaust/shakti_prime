import { newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { spendProblems } from '../src/components/expenses/claim-lines';
import { moneyFromTyped } from '../src/screens/typed-money';
import { readTypedPrice } from '../src/screens/typed-price';

// Money typed with a comma, from what stands in the box to the row: a price, a dealer's dues and an
// expense. The box's own reading and the screen's own action are used; only the request is a
// stand-in, as in list-actions.test.ts. Opening stock comes by a file (import-opening-stock.test.ts).
const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));

vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const { setPrice } = await import('../src/actions/pricing');
const { recordDealerOutstanding } = await import('../src/actions/orders');
const { createExpenseClaim } = await import('../src/actions/expenses');

const E = 1;
const tag = testTag(10);
const ids = { tier: newId(), list: newId(), item: newId(), dealer: newId() };

/** What no box may read as a number: 75, 12, 1234, 1250000 and 75 before the rule. */
const UNCLEAR = ['7,5', '1,2', '12,34', '1,250,000', '0,75'];
/** What was typed, and what is kept of it. */
const CLEAR = [
  ['1,200', '1200.00'],
  ['1,25,000', '125000.00'],
  ['₹ 1,00,000.50', '100000.50'],
] as const;

beforeAll(async () => {
  const owner = await createTestPrincipal('executive', [E]);
  const team = await createTestTeam(E, `commas ${tag}`);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values
        (${ids.tier}, ${`commas_${tag}`}, ${`Commas ${tag}`})`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from) values
        (${ids.list}, ${ids.tier}, ${E}, 1, '2026-04-01')`;
      await tx`insert into items (id, sku, name, category, hsn) values
        (${ids.item}, ${`CM-${tag}`}, ${`Commas ${tag}`}, 'pump', '8413')`;
      await tx`insert into accounts (id, type, name, tier_id, created_by) values
        (${ids.dealer}, 'dealer', ${`Commas ${tag}`}, ${ids.tier}, ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${ids.dealer}, ${E}, ${owner.id}, ${team}, ${owner.id})`;
    }),
  );
});

afterEach(() => {
  request.principal = undefined;
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`update price_lists set archived_at = now() where id = ${ids.list}`;
    await m`update price_tiers set is_active = false, archived_at = now() where id = ${ids.tier}`;
  });
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

describe('a price', () => {
  const priceKept = async () => {
    const rows = await asMigrator(
      (m) => m<{ price: string }[]>`
        select price::text as price from price_list_items
         where price_list_id = ${ids.list} and item_id = ${ids.item}`,
    );
    return rows.map((r) => r.price);
  };

  it('with an unclear comma is not sent, and the command would not take it either', async () => {
    request.principal = await createTestPrincipal('executive');
    for (const typed of UNCLEAR) {
      expect(readTypedPrice(typed, null), typed).toEqual({ do: 'wrong' });
      await expect(
        setPrice({
          priceListId: ids.list,
          itemId: ids.item,
          price: typed,
          seen: { state: 'draft', price: null },
        }),
        typed,
      ).resolves.toMatchObject({ ok: false, error: 'validation_failed' });
    }
    expect(await priceKept()).toEqual([]);
  });

  it.each(CLEAR)('typed as %s is kept as %s', async (typed, kept) => {
    request.principal = await createTestPrincipal('executive');
    const read = readTypedPrice(typed, null);
    if (read.do !== 'save') throw new Error(read.do);
    await expect(
      setPrice({
        priceListId: ids.list,
        itemId: ids.item,
        price: read.price,
        seen: { state: 'draft', price: (await priceKept())[0] ?? null },
      }),
    ).resolves.toMatchObject({ ok: true });
    expect(await priceKept()).toEqual([kept]);
  });
});

describe('what a dealer owes', () => {
  const dues = (outstanding: string | undefined, asOf = '2026-12-01') =>
    recordDealerOutstanding({
      entityId: E,
      accountId: ids.dealer,
      outstanding,
      asOf,
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
    });
  const duesKept = async () => {
    const rows = await asMigrator(
      (m) => m<{ owed: string }[]>`
        select outstanding::text as owed from dealer_outstanding
         where account_id = ${ids.dealer} order by created_at`,
    );
    return rows.map((r) => r.owed);
  };

  it('is kept as it was meant, and not at all with an unclear comma', async () => {
    request.principal = await createTestPrincipal('accounts', [E]);
    for (const typed of UNCLEAR) {
      expect(moneyFromTyped(typed), typed).toBeUndefined();
      await expect(dues(typed), typed).resolves.toMatchObject({ ok: false });
    }
    expect(await duesKept()).toEqual([]);
    for (const [index, [typed]] of CLEAR.entries()) {
      await expect(
        dues(moneyFromTyped(typed), `2026-12-0${String(index + 1)}`),
        typed,
      ).resolves.toMatchObject({ ok: true });
    }
    expect(await duesKept()).toEqual(CLEAR.map(([, kept]) => kept));
  });
});

describe('an expense', () => {
  const spend = (amount: string) => ({
    id: newId(),
    category: 'fuel' as const,
    spentOn: '2026-12-01',
    amount,
    description: 'Diesel for the site visit',
    receiptFileId: null,
    projectId: null,
  });

  it('is kept as it was meant, and asked for again with an unclear comma', async () => {
    const person = await createTestUser([{ entityId: E, roleKey: 'accounts' }]);
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
               values (${newId()}, ${E}, ${person.id}, ${`Commas ${tag}`}, '2026-01-01', ${person.id})`,
    );
    request.principal = await createTestPrincipal('accounts', [E], { id: person.id });
    for (const typed of UNCLEAR) {
      expect(spendProblems(spend(typed), false), typed).toEqual(['amount']);
      await expect(
        createExpenseClaim({ id: newId(), entityId: E, lines: [spend(typed)] }),
        typed,
      ).resolves.toMatchObject({ ok: false });
    }
    const id = newId();
    const lines = CLEAR.map(([typed]) => spend(typed));
    for (const line of lines) expect(spendProblems(line, false)).toEqual([]);
    await expect(
      createExpenseClaim({
        id,
        entityId: E,
        lines: lines.map((line) => ({ ...line, amount: moneyFromTyped(line.amount) ?? '' })),
      }),
    ).resolves.toMatchObject({ ok: true });
    const rows = await asMigrator(
      (m) => m<{ id: string; amount: string }[]>`
        select id, amount::text as amount from expense_lines where claim_id = ${id}`,
    );
    const amounts = new Map(rows.map((r) => [r.id, r.amount]));
    expect(lines.map((line) => amounts.get(line.id))).toEqual(CLEAR.map(([, kept]) => kept));
  });
});
