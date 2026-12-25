import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  grantsForRole,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { createTranslator } from 'next-intl';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// The not-found page's question (F22): is the record this address asks for one of another of the
// person's companies? It answers only for a record they read there themselves.

const request: { principal: Principal | undefined; session: unknown } = {
  principal: undefined,
  session: undefined,
};
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(request.session),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'recordPlace' | 'nav') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
const { findRecordElsewhere } = await import('../src/actions/record-place');

const NAMES: Record<number, string> = { 1: 'First Company', 2: 'Second Company', 3: 'Third' };
const customer = newId();
const order = newId();
const vendor = newId();
const hub = newId();
const purchaseOrder = newId();
let owner: string;
let team: string;

/** Signs a person in with a role in each company, viewing one company or all of them. */
function signIn(
  roles: Record<number, StaffRoleKey>,
  viewed: number | 'all',
  options: { id?: string; teams?: Record<number, string> } = {},
) {
  const held = Object.entries(roles).map(([id, roleKey]) => ({
    entityId: Number(id),
    entityName: NAMES[Number(id)] ?? '',
    roleKey,
    teamId: options.teams?.[Number(id)] ?? null,
    grants: grantsForRole(roleKey),
  }));
  const ids = viewed === 'all' ? held.map((e) => e.entityId) : [viewed];
  const role = roles[ids[0] ?? 0] ?? 'executive';
  request.principal = principalFor(role, ids, { id: options.id ?? newId() });
  request.session = { access: { entities: held }, principal: request.principal };
}
const ask = async (pathname: string, search = '') => {
  const result = await findRecordElsewhere({ pathname, search });
  if (!result.ok) throw new Error(result.error);
  return result.data;
};

beforeAll(async () => {
  owner = (await createTestPrincipal('executive')).id;
  team = await createTestTeam(2, `place ${testTag(8)}`);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${customer}, 'dealer', 'Record place dealer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${customer}, 2, ${owner}, ${team}, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, created_by)
        values (${order}, 2, ${`PLACE/${order}`}, '2096-97', ${customer}, 'dealer', ${tierId('dealer')},
                '08', 'intra', 'draft', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into vendors (id, name, created_by) values (${vendor}, 'Record place vendor', ${owner})`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${hub}, ${`RP-${hub.slice(-8)}`}, ${`Place ${hub}`}, 'godown', '08', '302001', ${owner})`;
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                 drafted_by, place_of_supply_state_code, created_by)
        values (${purchaseOrder}, 2, ${`PLACE/PO/${order}`}, ${vendor}, ${hub}, 'draft', ${owner}, '08', ${owner})`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from purchase_orders where id = ${purchaseOrder}`;
      await tx`delete from sales_orders where id = ${order}`;
      await tx`delete from account_entities where account_id = ${customer}`;
      await tx`delete from accounts where id = ${customer}`;
      await tx`delete from vendors where id = ${vendor}`;
      await tx`delete from warehouses where id = ${hub}`;
    }),
  );
  await closeDb();
});

beforeEach(() => {
  request.principal = undefined;
  request.session = undefined;
});

const missingBody = 'It may have been removed, or it is not one you look after.';
const missingOrder = {
  found: false,
  title: "We couldn't find this order",
  body: missingBody,
  list: { href: '/orders', label: 'Go to Orders' },
};
const missingCustomer = {
  found: false,
  title: "We couldn't find this customer",
  body: missingBody,
  list: { href: '/customers', label: 'Go to Customers' },
};

describe('findRecordElsewhere', () => {
  it('names the company of an order, with the list of the company chosen and the way back', async () => {
    signIn({ 1: 'executive', 2: 'executive' }, 1);
    expect(await ask(`/orders/2/${order}`)).toEqual({
      found: true,
      title: 'This order belongs to Second Company',
      body: 'You are now viewing First Company. Open its own list, or go back to Second Company.',
      list: { href: '/orders', label: 'Go to Orders' },
      back: { entityId: 2, label: 'Back to Second Company', returnTo: `/orders/2/${order}` },
    });
    expect(await ask(`/customers/${customer}`, 'tab=quotes')).toMatchObject({
      title: 'This customer belongs to Second Company',
      back: { returnTo: `/customers/${customer}?tab=quotes&company=2` },
    });
    expect((await ask(`/procurement/orders/${purchaseOrder}`))?.list?.href).toBe(
      '/procurement/orders',
    );
  });

  it('with All companies chosen, offers the record in its company', async () => {
    signIn({ 1: 'executive', 2: 'executive' }, 'all');
    expect(await ask(`/customers/${customer}`, 'company=1')).toEqual({
      found: true,
      title: 'This customer belongs to Second Company',
      body: 'Choose Second Company to see it.',
      list: null,
      back: {
        entityId: 2,
        label: 'Show Second Company',
        returnTo: `/customers/${customer}?company=2`,
      },
    });
  });

  it('offers only the way back when the role in the company chosen has no such list', async () => {
    signIn({ 1: 'hr_admin', 2: 'executive' }, 1);
    expect(await ask(`/orders/2/${order}`)).toMatchObject({
      body: 'You are now viewing First Company. Go back to Second Company to see it.',
      list: null,
    });
  });

  it('asks with the role and the team the person holds there', async () => {
    signIn({ 1: 'sales_team_lead', 2: 'sales_team_lead' }, 1, { teams: { 2: team } });
    expect(await ask(`/customers/${customer}`)).toMatchObject({
      found: true,
      back: { entityId: 2 },
    });
    signIn({ 1: 'sales_team_lead', 2: 'sales_team_lead' }, 1);
    expect(await ask(`/customers/${customer}`)).toEqual(missingCustomer);
  });

  it('says the same of a record the person could not read as of one that is not there', async () => {
    const nobody = newId();
    signIn({ 1: 'executive', 2: 'executive' }, 1);
    expect(await ask(`/orders/2/${nobody}`)).toEqual(missingOrder);
    // An order's id on another kind of page.
    expect(await ask(`/customers/${order}`)).toEqual(missingCustomer);
    // No role in the record's company.
    signIn({ 1: 'executive', 3: 'executive' }, 1);
    expect(await ask(`/orders/2/${order}`)).toEqual(missingOrder);
    // A role there that reads only its own.
    signIn({ 1: 'executive', 2: 'tele_caller_cc' }, 1);
    expect(await ask(`/orders/2/${order}`)).toEqual(missingOrder);
    expect(await ask(`/customers/${customer}`)).toEqual(missingCustomer);
    // A role there that does not open the page, though row security would show the row.
    signIn({ 1: 'executive', 2: 'accounts' }, 1);
    expect(await ask(`/inventory/counts/${order}/review`)).toBeNull();
    // A part of a record's page may be all that is missing, so no record is named.
    expect(await ask(`/orders/2/${nobody}`, 'tab=loan')).toBeNull();
    signIn({ 1: 'executive', 2: 'executive' }, 2);
    expect(await ask(`/orders/2/${order}`, 'tab=loan')).toBeNull();
    // One company, or all of them, has the same words.
    signIn({ 1: 'executive' }, 1);
    expect(await ask(`/orders/2/${order}`)).toEqual(missingOrder);
    signIn({ 1: 'executive', 3: 'executive' }, 'all');
    expect(await ask(`/orders/2/${order}`)).toEqual(missingOrder);
  });

  it('says a customer, and a quote, went to a colleague to whoever was told of the lead, and to nobody else', async () => {
    const caller = (await createTestPrincipal('tele_caller_cc')).id;
    const quote = newId();
    const tell = (userId: string, type: string, payload: Record<string, string>) =>
      asMigrator(
        (m) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id,
                   payload_json, dedupe_key)
          values (${newId()}, ${userId}, 2, ${type}, 'opportunity', ${newId()},
                  ${m.json(payload)}, ${`place/${newId()}`})`,
      );
    const gone = {
      found: false,
      title: 'This customer is now with a colleague',
      body: 'You no longer look after this customer, so the page does not open for you.',
    };
    // Told of nothing: the customer exists, and the answer does not say so.
    signIn({ 2: 'tele_caller_cc' }, 2, { id: caller });
    expect(await ask(`/customers/${customer}`, 'company=2')).toEqual(missingCustomer);
    await tell(caller, 'lead_assigned', { accountId: customer });
    await tell(caller, 'quote_expiring', { accountId: customer, quoteId: quote });
    expect(await ask(`/customers/${customer}`, 'company=2')).toEqual({
      ...gone,
      list: missingCustomer.list,
    });
    expect(await ask(`/quotes/2/${quote}`)).toEqual({
      ...gone,
      list: { href: '/quotes', label: 'Go to Quotes' },
    });
    // While they view another of their companies, whose notice it is not.
    signIn({ 1: 'tele_caller_cc', 2: 'tele_caller_cc' }, 1, { id: caller });
    expect(await ask(`/customers/${customer}`)).toMatchObject(gone);
    // Another caller was told nothing, and a notice of something else says nothing of the customer.
    const other = (await createTestPrincipal('tele_caller_cc')).id;
    signIn({ 2: 'tele_caller_cc' }, 2, { id: other });
    await tell(other, 'visit_assigned', { accountId: customer });
    expect(await ask(`/customers/${customer}`, 'company=2')).toEqual(missingCustomer);
  });

  it('names no record of a screen the role does not open, nor for an address of no record', async () => {
    // HR opens no orders, and a Cold Calling caller no form for a quote: the screen is not there.
    signIn({ 1: 'hr_admin' }, 1);
    expect(await ask(`/orders/2/${order}`)).toBeNull();
    signIn({ 2: 'tele_caller_cc' }, 2);
    expect(await ask('/quotes/new', `company=2&lead=${order}`)).toBeNull();
    expect(await ask('/orders')).toBeNull();
    expect(await ask('/orders/2/not-an-id')).toBeNull();
  });

  it('is refused to nobody signed in, and to an address that is none', async () => {
    await expect(
      findRecordElsewhere({ pathname: `/orders/2/${order}`, search: '' }),
    ).resolves.toMatchObject({ ok: false, error: 'unauthorized' });
    signIn({ 1: 'executive', 2: 'executive' }, 1);
    await expect(findRecordElsewhere({ pathname: 5 })).resolves.toMatchObject({ ok: false });
  });
});
