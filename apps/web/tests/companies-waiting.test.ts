import {
  newId,
  STAFF_ROLE_KEYS,
  type PermissionGrant,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, createTestPrincipal, principalFor, tierId } from '@shakti/db/testing';
import { principalForAll, type UserAccess } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { visibleNav } from '../src/screens/menu-access';

// What the money pages say waits in the person's other companies (W44): whoever holds a right in one
// company and not in the next is told no number of the next, nor of a list whose page they could not
// open there. Outside a Next.js request: the signed-in caller is a stand-in, the counts and the
// database are real, with an expense claim and an owed payment of each company to be told of.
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
  currentPrincipalIn: () => Promise.resolve(undefined),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const { listPaymentsDue } = await import('../src/actions/collections');
const { countExpenseClaims } = await import('../src/actions/expense-approval');
const { readTallyWorkCounts } = await import('../src/actions/reconciliation');

/** Each page that names other companies, with the number it asks of one (`CompaniesWaiting`). */
const PAGES: Record<string, (entityId: number) => Promise<number>> = {
  'finance-ageing': async (entityId) => {
    const read = await listPaymentsDue({ entityId, limit: 1 });
    return read.ok ? read.data.views.all.customers : 0;
  },
  'finance-expenses': async (entityId) => {
    const read = await countExpenseClaims({ entityId });
    return read.ok ? read.data.waiting.claims + read.data.toPay.claims : 0;
  },
  reconciliation: async (entityId) => {
    const read = await readTallyWorkCounts({ entityId });
    return read.ok ? read.data.toMatch + read.data.heldChecks : 0;
  },
};
const opens = (grants: readonly PermissionGrant[], page: string) =>
  visibleNav(grants).some((item) => item.id === page);

const HERE = 1;
const THERE = 2;
let person: Principal;
const made: string[] = [];

/** The person with one role here and another there, under All companies in the top bar. */
function signIn(here: StaffRoleKey, there: StaffRoleKey): Principal {
  const access: UserAccess = {
    status: 'active',
    theme: 'system',
    contrast: 'standard',
    name: 'Two roles',
    email: 'two-roles@example.test',
    twoFactorEnabled: true,
    entities: [[HERE, here] as const, [THERE, there] as const].map(([entityId, roleKey]) => ({
      entityId,
      entityName: `Company ${String(entityId)}`,
      roleKey,
      teamId: null,
      grants: principalFor(roleKey).permissions,
    })),
  };
  const all = principalForAll(person, access);
  if (all === undefined) throw new Error('no company');
  request.principal = all;
  return all;
}

beforeAll(async () => {
  person = await createTestPrincipal('accounts', [HERE, THERE]);
  const sender = await createTestPrincipal('field_engineer', [HERE, THERE]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Rows of their own, whose customer and employee nothing here reads.
      await tx`set local session_replication_role = replica`;
      for (const e of [HERE, THERE]) {
        const [account, order, submitted, approved] = [newId(), newId(), newId(), newId()];
        made.push(account, order, submitted, approved);
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${`Waits ${account}`}, ${sender.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${e}, ${sender.id}, ${sender.id})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${`WAIT/${order}`}, '2098-99', ${account}, 'farm', ${tierId('retail')},
                  '08', 'intra', 'confirmed', 500, 0, 0, 0, 0, 0, 500, now(), ${sender.id}, ${sender.id})`;
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   paid_amount, due_rule, due_on, state, created_by)
          values (${newId()}, ${e}, ${order}, 1, 'advance', 'Advance', 500, 0, 'on_confirmation',
                  current_date - 3, 'due', ${sender.id})`;
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, created_by)
          values (${submitted}, ${e}, ${newId()}, 'submitted', 100, now(), ${sender.id})`;
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                   manager_approved_by, manager_approved_at, approved_by, approved_at, created_by)
          values (${approved}, ${e}, ${newId()}, 'approved', 100, now(), ${sender.id}, now(), ${sender.id},
                  now(), ${sender.id})`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from payment_milestones where sales_order_id = any (${made})`;
      await tx`delete from sales_orders where id = any (${made})`;
      await tx`delete from expense_claims where id = any (${made})`;
      await tx`delete from account_entities where account_id = any (${made})`;
      await tx`delete from accounts where id = any (${made})`;
    }),
  );
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

describe('what waits in the other companies', () => {
  it('is a number for whoever opens the page in both, so that the rest here proves something', async () => {
    signIn('accounts', 'accounts');
    for (const page of ['finance-ageing', 'finance-expenses'] as const) {
      expect(await PAGES[page]?.(THERE)).toBeGreaterThan(0);
    }
  });

  it('is told of no company whose page the person could not open there, whatever they hold here', async () => {
    const told: string[] = [];
    const opened = new Set<string>();
    for (const here of STAFF_ROLE_KEYS) {
      for (const there of STAFF_ROLE_KEYS) {
        const all = signIn(here, there);
        for (const [page, count] of Object.entries(PAGES)) {
          const inBoth = [here, there].every((role) => opens(principalFor(role).permissions, page));
          if (inBoth) {
            opened.add(page);
            continue;
          }
          // Neither the page nor, asked outright, the count behind it.
          if (opens(all.permissions, page)) told.push(`${page} opens: ${here}, ${there}`);
          const numbers = [await count(HERE), await count(THERE)];
          if (numbers.some((n) => n > 0)) {
            told.push(`${page} counts ${numbers.join(' and ')}: ${here}, ${there}`);
          }
        }
      }
    }
    expect(told).toEqual([]);
    expect([...opened].sort()).toEqual(Object.keys(PAGES).sort());
  }, 120_000);

  it('names Accounts of one company nothing of the next, where they are the Store Manager', async () => {
    signIn('accounts', 'store_manager');
    for (const [page, count] of Object.entries(PAGES)) {
      expect({ page, there: await count(THERE) }).toEqual({ page, there: 0 });
    }
    expect(await listPaymentsDue({ entityId: THERE, limit: 1 })).toMatchObject({
      ok: false,
      error: 'forbidden',
    });
    expect(await readTallyWorkCounts({ entityId: THERE })).toMatchObject({ ok: false });
    // Nor is a company they hold no role in there to be asked of.
    expect((await countExpenseClaims({ entityId: 3 })).ok).toBe(false);
  });
});
