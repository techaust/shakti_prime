import {
  AGENT_PRINCIPAL_IDS,
  newId,
  type Principal,
  type RecordSearchDto,
  STAFF_ROLE_KEYS,
  type StaffRoleKey,
} from '@shakti/contracts';
import { withRequestContext, type RequestTx } from '@shakti/db';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  createTestVoicePrincipal,
  type EntityMatrixFixture,
  entityMatrixFixture,
  PIPELINE_SEED,
  principalFor,
  removeEntityMatrixFixture,
  stageId,
  testPhoneEnding,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerSearchQuery } from '../../src/queries/crm/search-customers';
import { searchSerials } from '../../src/queries/inventory/serial-search';
import { NAME_SIMILARITY } from '../../src/queries/name-match';
import { projectSearchQuery } from '../../src/queries/projects/search-projects';
import { getSalesOrder, searchSalesOrders } from '../../src/queries/sales/list-orders';
import { getQuote, searchQuotes } from '../../src/queries/sales/list-quotes';
import {
  mergeSearches,
  searchRecords,
  searchRecordsAcross,
} from '../../src/queries/search/records';
import {
  containsPattern,
  matchesBySimilarity,
  phoneDigits,
  reversedDigits,
  startsWithPattern,
} from '../../src/queries/search-text';

// The ⌘K search (searchRecords): what each role finds in each company, in what order, and that it
// finds what a plain query over the policies would.
//
// Every text and number made here carries TAG, so one search of it finds a row of each kind. In
// each company OWNER looks after a farmer with a lead and a dealer with none, whose order has a
// project (OWNER on it) and a dispatch with its challan; the company has a purchase order of the
// group's one vendor. STRANGER, in the same roles, owns nothing.

const TAG = `q${testTag(22)}`;
/** The tag with one character dropped: close in spelling, no longer contained. */
const MISSPELT = `${TAG.slice(0, 10)}${TAG.slice(11)}`;
/** Five digits no phone of the database ends with before this run's own do. */
let DIGITS: string;
/** Dispatch numbers of this run alone, one per company. */
const DISPATCH_NO = 100_000_000 + Math.floor(Math.random() * 800_000_000);

type Kind = keyof RecordSearchDto;
const KINDS: readonly Kind[] = [
  'customers',
  'quotes',
  'orders',
  'projects',
  'dispatches',
  'purchaseOrders',
  'vendors',
  'serials',
  'people',
  'staff',
];

interface Rows {
  farmer: string;
  dealer: string;
  order: string;
  project: string;
  dispatch: string;
  purchaseOrder: string;
}

let owner: string;
let stranger: string;
let vendor: string;
/** One of the staff in each company, whom nobody manages. */
const staff = new Map<number, string>();
const teams = new Map<number, string>();
const rows = new Map<number, Rows>();
const of = (e: number): Rows => {
  const found = rows.get(e);
  if (found === undefined) throw new Error(`no rows in ${String(e)}`);
  return found;
};

interface NewCustomer {
  entityId: number;
  name: string;
  type?: 'farm' | 'dealer';
  contact?: string;
  village?: string;
  phone?: string;
  ownerId?: string;
  lead?: boolean;
}

/** Five digits that end no customer's phone yet, another suite's or an earlier run's. */
async function freeDigits(): Promise<string> {
  const [free] = await asMigrator(
    (m) => m<{ digits: string }[]>`
      select n::text as digits from generate_series(10000, 99999) n
       where not exists (select 1 from contact_phones p where right(p.e164, 5) = n::text)
       order by random() limit 1`,
  );
  if (free === undefined) {
    throw new Error('a phone ends with every five digits: this suite needs a fresh database');
  }
  return free.digits;
}

/** A customer as the commands leave one, written by the table owner. */
async function newCustomer(input: NewCustomer): Promise<string> {
  const [account, contact, site] = [newId(), newId(), newId()];
  const team = teams.get(input.entityId) ?? null;
  const by = input.ownerId ?? owner;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, ${input.type ?? 'farm'}, ${input.name}, ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${input.entityId}, ${by}, ${team}, ${owner})`;
      await tx`insert into contacts (id, name, created_by)
        values (${contact}, ${input.contact ?? input.name}, ${owner})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${contact}, 'owner', ${owner})`;
      if (input.phone !== undefined) {
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${`+91${input.phone}`}, true, ${owner})`;
      }
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', ${input.village ?? null}, ${owner})`;
      if (input.lead === true) {
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                                            owner_id, team_id, created_by)
          values (${newId()}, ${input.entityId}, ${account}, ${site}, ${PIPELINE_SEED[0]?.id ?? ''},
                  ${stageId(1, 1)}, ${by}, ${team}, ${owner})`;
      }
    }),
  );
  return account;
}

let matrix: EntityMatrixFixture;

beforeAll(async () => {
  DIGITS = await freeDigits();
  owner = (await createTestPrincipal('executive')).id;
  stranger = (await createTestPrincipal('executive')).id;
  vendor = newId();
  const hub = newId();
  await asMigrator(async (m) => {
    await m`insert into vendors (id, name, address_json, created_by)
      values (${vendor}, ${`${TAG} Pumps`}, '{"city": "Kherovan"}', ${owner})`;
    await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
      values (${hub}, ${`Q-${TAG.slice(1, 9).toUpperCase()}`}, ${`Hub ${TAG}`}, 'godown', '08', '302001', ${owner})`;
  });
  for (const e of ALL_ENTITY_IDS) {
    teams.set(e, await createTestTeam(e, 'record search team'));
    const farmer = await newCustomer({
      entityId: e,
      name: `${TAG} Farmer`,
      village: `Village ${TAG}`,
      phone: testPhoneEnding(DIGITS),
      lead: true,
    });
    const dealer = await newCustomer({ entityId: e, name: `${TAG} Dealer`, type: 'dealer' });
    const made = {
      farmer,
      dealer,
      order: newId(),
      project: newId(),
      dispatch: newId(),
      purchaseOrder: newId(),
    };
    rows.set(e, made);
    const member = newId();
    staff.set(e, member);
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, name, joined_on, created_by)
               values (${member}, ${e}, ${`${TAG} Sahayak`}, '2026-04-01', ${owner})`,
    );
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${made.order}, ${e}, ${`${TAG}/SO/${String(e)}`}, '2098-99', ${dealer}, 'dealer',
                  ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, owner_id, created_by)
          values (${made.project}, ${e}, ${`${TAG}/PRJ/${String(e)}`}, '2098-99', ${made.order}, ${dealer},
                  'farmer_pumps', 'none', 'standard', null, ${owner})`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${newId()}, ${e}, ${made.project}, ${owner}, ${owner})`;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                   from_warehouse_id, state, consignment_value, created_by)
          values (${made.dispatch}, ${e}, ${DISPATCH_NO + e}, 'delivery', ${made.order}, ${hub}, 'ready', 1000, ${owner})`;
        await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
          values (${newId()}, ${e}, ${made.dispatch}, ${`${TAG}/DC/${String(e)}`}, '2098-99', ${DISPATCH_NO + e}, ${owner})`;
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                   drafted_by, place_of_supply_state_code, created_by)
          values (${made.purchaseOrder}, ${e}, ${`${TAG}/PO/${String(e)}`}, ${vendor}, ${hub}, 'draft', ${owner}, '08', ${owner})`;
      }),
    );
  }
  matrix = await entityMatrixFixture();
});

afterAll(async () => {
  await removeEntityMatrixFixture();
  await asMigrator((m) => m`delete from employees where created_by = ${owner}`);
  // The orders and what hangs on them go, so no other suite's lists and counts meet them.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from project_assignments where project_id in
        (select id from projects where created_by = ${owner})`;
      for (const table of [
        'delivery_challans',
        'dispatches',
        'projects',
        'sales_orders',
        'purchase_orders',
        'vendors',
        'warehouses',
      ]) {
        await tx`delete from ${tx(table)} where created_by = ${owner}`;
      }
    }),
  );
  await closeDb();
});

const as = (role: StaffRoleKey, entityIds: readonly number[], id = owner): Principal => {
  const teamId = entityIds.length === 1 ? teams.get(entityIds[0] ?? 0) : undefined;
  return principalFor(role, entityIds, {
    id,
    ...(teamId === undefined || id !== owner ? {} : { teamId }),
  });
};
const search = (who: Principal, q: string, limit = 20) =>
  asPrincipal(who, (ctx) => searchRecords(ctx, { q, limit }));
const idsOf = (found: RecordSearchDto) =>
  Object.fromEntries(KINDS.map((k) => [k, found[k].map((h) => h.id).sort()])) as Record<
    Kind,
    string[]
  >;

/** What a person finds of their own work in a company, by role (docs/07-security.md §3.2). */
const OWNER_FINDS: Record<StaffRoleKey, readonly Kind[]> = {
  executive: [
    'customers',
    'orders',
    'projects',
    'dispatches',
    'purchaseOrders',
    'vendors',
    'staff',
  ],
  general_manager: [
    'customers',
    'orders',
    'projects',
    'dispatches',
    'purchaseOrders',
    'vendors',
    'staff',
  ],
  sales_team_lead: ['customers', 'orders'],
  tele_caller_cc: ['customers', 'orders'],
  tele_caller_lc: ['customers', 'orders', 'projects'],
  store_manager: ['customers', 'orders', 'dispatches', 'purchaseOrders', 'vendors'],
  inventory_manager: ['customers', 'orders', 'dispatches', 'purchaseOrders', 'vendors'],
  project_manager: ['customers', 'orders', 'projects', 'dispatches', 'purchaseOrders', 'vendors'],
  field_engineer: ['customers', 'orders', 'projects', 'vendors'],
  accounts: ['customers', 'orders', 'projects', 'dispatches', 'purchaseOrders', 'vendors'],
  hr_admin: ['staff'],
};

/** What a person who owns none of it finds: only what their role reads for the whole company. */
const STRANGER_FINDS: Record<StaffRoleKey, readonly Kind[]> = {
  ...OWNER_FINDS,
  sales_team_lead: [],
  tele_caller_cc: [],
  tele_caller_lc: [],
  store_manager: ['dispatches', 'purchaseOrders', 'vendors'],
  field_engineer: ['vendors'],
};

function expected(kinds: readonly Kind[], entityIds: readonly number[]): Record<Kind, string[]> {
  const all: Record<Kind, string[]> = {
    customers: entityIds.flatMap((e) => [of(e).farmer, of(e).dealer]),
    quotes: [],
    orders: entityIds.map((e) => of(e).order),
    projects: entityIds.map((e) => of(e).project),
    dispatches: entityIds.map((e) => of(e).dispatch),
    purchaseOrders: entityIds.map((e) => of(e).purchaseOrder),
    vendors: [vendor],
    serials: [],
    people: [],
    staff: entityIds.map((e) => staff.get(e) ?? ''),
  };
  return Object.fromEntries(
    KINDS.map((k) => [k, kinds.includes(k) ? all[k].sort() : []]),
  ) as unknown as Record<Kind, string[]>;
}

describe('searchRecords: what each role finds in each company', () => {
  it.each(STAFF_ROLE_KEYS)('%s', async (role) => {
    for (const e of ALL_ENTITY_IDS) {
      expect(idsOf(await search(as(role, [e]), TAG)), `their own in ${String(e)}`).toEqual(
        expected(OWNER_FINDS[role], [e]),
      );
      expect(
        idsOf(await search(as(role, [e], stranger), TAG)),
        `a stranger's in ${String(e)}`,
      ).toEqual(expected(STRANGER_FINDS[role], [e]));
    }
  });

  it('every company of the request together, and no other', async () => {
    expect(idsOf(await search(as('executive', ALL_ENTITY_IDS), TAG))).toEqual(
      expected(OWNER_FINDS.executive, ALL_ENTITY_IDS),
    );
    expect(idsOf(await search(as('executive', [2, 4]), TAG))).toEqual(
      expected(OWNER_FINDS.executive, [2, 4]),
    );
  });

  it('is for people: an agent and a voice session are refused, whatever they read', async () => {
    for (const who of [
      principalFor('agent:chief', [1], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
      await createTestVoicePrincipal('executive', [1]),
    ]) {
      await expect(search(who, TAG)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('no order to a role that reads leads but not customers, whose page would refuse it', async () => {
    const reads = principalFor('executive', [2], { id: matrix.ownerId });
    const leadsOnly: Principal = {
      ...reads,
      permissions: reads.permissions.filter((g) => g.key !== 'crm.account.read'),
    };
    expect((await search(reads, 'MX2')).orders).not.toEqual([]);
    const found = await search(leadsOnly, 'MX2');
    expect(found.quotes).not.toEqual([]);
    expect(found.orders).toEqual([]);
  });

  it('the Inventory Manager finds an order made from a quote, by its number and no more', async () => {
    const manager = principalFor('inventory_manager', [2], { id: matrix.ownerId });
    const found = await search(manager, 'MX2');
    const whole = await search(principalFor('executive', [2], { id: matrix.ownerId }), 'MX2');
    expect(whole.quotes).not.toEqual([]);
    expect(found.quotes).toEqual([]);
    expect(found.orders).not.toEqual([]);
    expect(found.orders).toEqual(whole.orders);
    for (const order of found.orders) {
      expect(Object.keys(order).sort()).toEqual([
        'customerName',
        'entityId',
        'id',
        'soNo',
        'state',
      ]);
    }
    const elsewhere = principalFor('inventory_manager', [1], { id: matrix.ownerId });
    expect((await search(elsewhere, 'MX2')).orders).toEqual([]);
  });

  it('answers quotes, orders and serials as each search alone does', async () => {
    const who = principalFor('executive', ALL_ENTITY_IDS, { id: matrix.ownerId });
    const found = await search(who, 'MX2/Q/2098');
    const orders = await search(who, 'MX2');
    const serials = await search(who, 'MX-SERIAL-2');
    await asPrincipal(who, async (ctx) => {
      expect(found.quotes).toEqual(await searchQuotes(ctx, { q: 'MX2/Q/2098', limit: 20 }));
      expect(orders.orders).toEqual(await searchSalesOrders(ctx, { q: 'MX2', limit: 20 }));
      expect(serials.serials).toEqual(await searchSerials(ctx, { q: 'MX-SERIAL-2', limit: 20 }));
    });
    expect([found.quotes.length, orders.orders.length, serials.serials.length]).not.toContain(0);
  });
});

describe('searchRecords: what a hit carries', () => {
  it('names each record, with no phone, price, rate or value', async () => {
    const found = await search(as('executive', [1]), TAG);
    const dealer = `${TAG} Dealer`;
    expect(found.customers).toContainEqual({
      id: of(1).farmer,
      entityId: 1,
      name: `${TAG} Farmer`,
      type: 'farm',
      village: `Village ${TAG}`,
    });
    expect(found.customers).toContainEqual({
      id: of(1).dealer,
      entityId: 1,
      name: dealer,
      type: 'dealer',
      village: null,
    });
    expect(found.projects).toEqual([
      {
        id: of(1).project,
        entityId: 1,
        projectNo: `${TAG}/PRJ/1`,
        customerName: dealer,
        state: 'active',
      },
    ]);
    expect(found.dispatches).toEqual([
      {
        id: of(1).dispatch,
        entityId: 1,
        dispatchNo: DISPATCH_NO + 1,
        challanNo: `${TAG}/DC/1`,
        customerName: dealer,
        state: 'ready',
      },
    ]);
    expect(found.purchaseOrders).toEqual([
      {
        id: of(1).purchaseOrder,
        entityId: 1,
        poNo: `${TAG}/PO/1`,
        vendorName: `${TAG} Pumps`,
        state: 'draft',
      },
    ]);
    expect(found.vendors).toEqual([{ id: vendor, name: `${TAG} Pumps`, city: 'Kherovan' }]);
  });

  it('names the customer of a project for the engineer on it, who reads no customer', async () => {
    const engineer = await createTestPrincipal('field_engineer', [1]);
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
               values (${newId()}, 1, ${of(1).project}, ${engineer.id}, ${owner})`,
    );
    const found = await search(engineer, `${TAG} Dealer`);
    expect(found.customers).toEqual([]);
    expect(found.projects.map((p) => [p.id, p.customerName])).toEqual([
      [of(1).project, `${TAG} Dealer`],
    ]);
  });
});

describe('searchRecords: how a record is found', () => {
  const manager = () => as('general_manager', [1]);

  it('a customer by a name spelt differently, a contact, a village or the end of a phone', async () => {
    const contact = `t${testTag(20)}`;
    const other = await newCustomer({ entityId: 1, name: `Anand ${testTag(16)}`, contact });
    const customers = async (q: string) => (await search(manager(), q)).customers.map((c) => c.id);
    expect((await customers(MISSPELT)).sort()).toEqual([of(1).farmer, of(1).dealer].sort());
    expect(await customers(contact)).toEqual([other]);
    expect(await customers(`Village ${TAG}`)).toContain(of(1).farmer);
    expect(await customers(DIGITS)).toEqual([of(1).farmer]);
    expect(await customers(`${DIGITS.slice(0, 2)} ${DIGITS.slice(2)}`)).toEqual([of(1).farmer]);
  });

  it('a phone from its last four digits, never from fewer or from its middle', async () => {
    const phone = testPhoneEnding(DIGITS);
    const made = await newCustomer({ entityId: 1, name: `Phone ${testTag(16)}`, phone });
    const customers = async (q: string) => (await search(manager(), q)).customers.map((c) => c.id);
    expect(await customers(phone.slice(-4))).toContain(made);
    expect(await customers(`+91 ${phone}`)).toEqual([made]);
    expect(await customers(phone.slice(-3))).not.toContain(made);
    expect(await customers(phone.slice(0, 4))).not.toContain(made);
    expect(await customers(phone.slice(2, 8))).not.toContain(made);
  });

  it('a phone as people dial and write it, and by its first digits from five on (P1)', async () => {
    const phone = testPhoneEnding(DIGITS);
    const made = await newCustomer({ entityId: 1, name: `Dialled ${testTag(16)}`, phone });
    const customers = async (q: string, who = manager()) =>
      (await search(who, q)).customers.map((c) => c.id);
    const [first, last] = [phone.slice(0, 5), phone.slice(5)];
    for (const whole of [
      `0${phone}`,
      `0 ${first} ${last}`,
      `0${first}-${last}`,
      `${first}.${last}`,
      `0091 ${phone}`,
      `0091${phone}`,
      `91 ${phone}`,
      `+91-${first}-${last}`,
      `(0) ${first} ${last}`,
    ]) {
      expect(await customers(whole), whole).toEqual([made]);
    }
    for (const start of [phone.slice(0, 8), `0${phone.slice(0, 9)}`, `+91 ${phone.slice(0, 9)}`]) {
      expect(await customers(start), start).toContain(made);
    }
    // The rows of their role and no other's: a caller who looks after nobody finds nobody.
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    expect(await customers(phone.slice(0, 9), caller)).toEqual([]);
    expect(await customers(phone.slice(0, 9), as('general_manager', [2]))).toEqual([]);
    const own = await newCustomer({
      entityId: 1,
      name: `Own ${testTag(16)}`,
      phone: `${phone.slice(0, 9)}${phone.endsWith('1') ? '2' : '1'}`,
      ownerId: caller.id,
    });
    expect(await customers(phone.slice(0, 9), caller)).toEqual([own]);
    // One customer once, however many of their numbers begin so, and the customer changed last first.
    expect((await customers(phone.slice(0, 9))).filter((id) => id === made || id === own)).toEqual([
      own,
      made,
    ]);
  });

  it('the staff by name, for whoever opens HR › Staff, whom they may read alone (P2)', async () => {
    const name = `Sampat ${testTag(16)}`;
    const [here, gone, elsewhere] = [newId(), newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, entityId, active] of [
        [here, 1, true],
        [gone, 1, false],
        [elsewhere, 2, true],
      ] as const) {
        await m`insert into employees (id, entity_id, name, office, joined_on, active, left_on, created_by)
          values (${id}, ${entityId}, ${name}, 'Jaipur', '2026-04-01', ${active},
                  ${active ? null : '2026-06-01'}, ${owner})`;
      }
    });
    const people = async (who: Principal, q = name) =>
      (await search(who, q)).staff.map((s) => [s.id, s.office]);
    const near = name.replace('Sampat', 'Sampt');
    for (const q of [name, near]) {
      expect(await people(as('general_manager', [1]), q), q).toEqual([[here, 'Jaipur']]);
      expect(await people(as('hr_admin', [1]), q), q).toEqual([[here, 'Jaipur']]);
    }
    expect((await people(as('hr_admin', [1, 2]))).map(([id]) => id).sort()).toEqual(
      [here, elsewhere].sort(),
    );
    // A team lead finds the people they manage; a caller opens no such screen and finds nobody.
    const user = await createTestUser([{ entityId: 1, roleKey: 'sales_team_lead' }]);
    const lead = principalFor('sales_team_lead', [1], { id: user.id });
    expect(await people(lead)).toEqual([]);
    const manager = newId();
    await asMigrator(async (m) => {
      await m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
        values (${manager}, 1, ${user.id}, 'Their manager', '2026-04-01', ${owner})`;
      await m`update employees set manager_id = ${manager} where id = ${here}`;
    });
    expect(await people(lead)).toEqual([[here, 'Jaipur']]);
    expect(await people(as('tele_caller_cc', [1]))).toEqual([]);
    const [hit] = (await search(as('hr_admin', [1]), name)).staff;
    expect(Object.keys(hit ?? {}).sort()).toEqual(['entityId', 'id', 'name', 'office']);
    await asMigrator(
      (m) => m`delete from employees where id in ${m([here, gone, elsewhere, manager])}`,
    );
  });

  it('a project by its customer and a misspelling of the name', async () => {
    for (const q of [`${TAG} Dealer`, `${MISSPELT} Dealer`]) {
      const found = await search(manager(), q);
      expect(found.projects.map((p) => p.id)).toContain(of(1).project);
    }
  });

  it('a dispatch by its number, bare or as its screens name it', async () => {
    const no = String(DISPATCH_NO + 1);
    for (const q of [no, `Dispatch ${no}`, ` dispatch ${no} `, `${TAG}/DC/1`]) {
      const found = await search(manager(), q);
      expect(
        found.dispatches.map((d) => d.id),
        q,
      ).toEqual([of(1).dispatch]);
    }
    expect((await search(manager(), no.slice(0, 7))).dispatches).toEqual([]);
  });

  it('a number whatever its signs, the word before it or its noughts (P4)', async () => {
    const code = `X${testTag(6)
      .replaceAll(/[^a-z]/g, 'x')
      .toUpperCase()}`;
    const [order, project, purchase, dispatch, challan] = Array.from({ length: 5 }, newId);
    const serial = String(1000 + Math.floor(Math.random() * 8999));
    const no = (kind: string) => `${code}/${kind}/2097-98/${serial}`;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const from = of(1);
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order ?? ''}, 1, ${no('SO')}, '2097-98', ${from.dealer}, 'dealer',
                  ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, owner_id, created_by)
          values (${project ?? ''}, 1, ${no('PRJ')}, '2097-98', ${order ?? ''}, ${from.dealer},
                  'farmer_pumps', 'none', 'standard', ${owner}, ${owner})`;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                   from_warehouse_id, state, consignment_value, created_by)
          select ${dispatch ?? ''}, 1, ${DISPATCH_NO + 50}, 'delivery', ${order ?? ''},
                 from_warehouse_id, 'ready', 1000, ${owner} from dispatches where id = ${from.dispatch}`;
        await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
          values (${challan ?? ''}, 1, ${dispatch ?? ''}, ${no('DC')}, '2097-98', ${DISPATCH_NO + 50}, ${owner})`;
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                   drafted_by, place_of_supply_state_code, created_by)
          select ${purchase ?? ''}, 1, ${no('PO')}, vendor_id, deliver_to_warehouse_id, 'draft', ${owner},
                 '08', ${owner} from purchase_orders where id = ${from.purchaseOrder}`;
      }),
    );
    const kinds = [
      ['orders', 'SO', order, 'order'],
      ['projects', 'PRJ', project, 'project'],
      ['dispatches', 'DC', dispatch, 'challan'],
      ['purchaseOrders', 'PO', purchase, 'PO'],
    ] as const;
    try {
      const dispatcher = as('inventory_manager', [1]);
      for (const [kind, letters, id, word] of kinds) {
        for (const typed of [
          no(letters),
          `${code} ${letters} 2097-98 ${serial}`,
          `${code}-${letters}-2097-98-${serial}`.toLowerCase(),
          `${code}${letters}209798${serial}`,
          `${word} ${code}-${letters}-2097-98-${serial}`,
        ]) {
          const found = await search(manager(), typed);
          expect(
            found[kind].map((h) => h.id),
            typed,
          ).toEqual([id]);
          if (kind === 'projects') continue;
          // Whoever sends the goods finds an order through a lookup of its own.
          expect(
            (await search(dispatcher, typed))[kind].map((h) => h.id),
            typed,
          ).toEqual([id]);
        }
        expect((await search(manager(), `${word} ${serial}`))[kind].map((h) => h.id)).toContain(id);
        // The word names one kind: the others hold no such text.
        const others = await search(manager(), `${word} ${serial}`);
        for (const [other] of kinds) {
          if (other !== kind) expect(others[other], `${word}: ${other}`).toEqual([]);
        }
      }
    } finally {
      // The other tests count what hangs on this dealer.
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`delete from delivery_challans where id = ${challan ?? ''}`;
          await tx`delete from dispatches where id = ${dispatch ?? ''}`;
          await tx`delete from projects where id = ${project ?? ''}`;
          await tx`delete from purchase_orders where id = ${purchase ?? ''}`;
          await tx`delete from sales_orders where id = ${order ?? ''}`;
        }),
      );
    }
  });

  it('a vendor by a name spelt differently, and no vendor set aside', async () => {
    expect((await search(manager(), `${MISSPELT} Pumps`)).vendors.map((v) => v.id)).toEqual([
      vendor,
    ]);
    const away = newId();
    const name = `Kept ${testTag(18)}`;
    await asMigrator(
      (m) => m`insert into vendors (id, name, is_active, created_by)
               values (${away}, ${name}, false, ${owner})`,
    );
    expect((await search(manager(), name)).vendors).toEqual([]);
  });

  it('nothing set aside: an archived customer is not found', async () => {
    const name = `Archived ${testTag(18)}`;
    const account = await newCustomer({ entityId: 1, name });
    expect((await search(manager(), name)).customers.map((c) => c.id)).toEqual([account]);
    await asMigrator((m) => m`update accounts set archived_at = now() where id = ${account}`);
    expect((await search(manager(), name)).customers).toEqual([]);
  });

  it('refuses a text of one character, and keeps to the limit', async () => {
    await expect(search(manager(), 'R')).rejects.toMatchObject({ code: 'validation_failed' });
    expect((await search(manager(), TAG, 1)).customers).toHaveLength(1);
  });

  it('puts the exact name first, then names that start with it, then the closest', async () => {
    const own = `v${testTag(22)}`;
    // Made in the reverse of the expected order, so newest-first alone would invert it.
    const exact = await newCustomer({ entityId: 1, name: own });
    const starts = await newCustomer({ entityId: 1, name: `${own} Joshi` });
    const contains = await newCustomer({ entityId: 1, name: `Shri ${own}` });
    const close = await newCustomer({
      entityId: 1,
      name: `Anil ${own.slice(0, 10)}${own.slice(11)}`,
    });
    const found = await search(manager(), own);
    expect(found.customers.map((c) => c.id)).toEqual([exact, starts, contains, close]);
  });
});

describe('searchRecords: a customer of several companies (ADR 0008)', () => {
  it('is one hit, in the company whose lead of theirs changed last, among those asked', async () => {
    const name = `Shared ${testTag(18)}`;
    const account = await newCustomer({ entityId: 1, name, lead: true });
    await asMigrator(async (m) => {
      for (const e of [2, 3]) {
        await m`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${account}, ${e}, ${owner}, ${teams.get(e) ?? null}, ${owner})`;
      }
      await m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                         team_id, created_by, updated_at)
        values (${newId()}, 3, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${owner},
                ${teams.get(3) ?? null}, ${owner}, now() + interval '1 hour')`;
    });
    const company = async (entityIds: number[]) =>
      (await search(as('executive', entityIds), name)).customers.map((c) => [c.id, c.entityId]);
    expect(await company([1, 2, 3, 4])).toEqual([[account, 3]]);
    expect(await company([1, 2])).toEqual([[account, 1]]);
    expect(await company([2])).toEqual([[account, 2]]);
    expect(await company([4])).toEqual([]);
  });
});

describe('searchRecords: an order and a quote of a lead since archived', () => {
  it('are found only where their own company still shows the customer, as their pages do', async () => {
    const name = `Left ${testTag(18)}`;
    const account = await newCustomer({ entityId: 1, name });
    const [lead, quote, order] = [newId(), newId(), newId()];
    const no = `l${testTag(20)}`;
    const caller = (entityIds: number[]) =>
      principalFor('tele_caller_cc', entityIds, { id: stranger });
    // The caller had the archived lead in company 1, where the customer is another's, and looks
    // after the same customer in company 2.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, 2, ${stranger}, ${owner})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                            created_by, archived_at)
          values (${lead}, 1, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${stranger},
                  ${owner}, now())`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal,
                   cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${quote}, 1, ${`${no}/Q`}, '2098-99', ${lead}, ${account}, ${tierId('dealer')},
                  ${newId()}, 'none', '08', 'intra', now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0,
                  ${owner})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                   account_type, tier_id, price_list_id, place_of_supply_state, supply_kind, subtotal,
                   cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${order}, 1, ${`${no}/SO`}, '2098-99', ${quote}, ${lead}, ${account}, 'farm', ${tierId('dealer')},
                  ${newId()}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      }),
    );
    try {
      const found = async (entityIds: number[]) => {
        const hits = await search(caller(entityIds), no);
        return [...hits.quotes, ...hits.orders].map((h) => h.id);
      };
      // Their pages read company 1 alone, where this caller no longer reads the customer.
      await expect(
        asPrincipal(caller([1]), (ctx) => getSalesOrder(ctx, { entityId: 1, orderId: order })),
      ).rejects.toMatchObject({ code: 'not_found' });
      await expect(
        asPrincipal(caller([1]), (ctx) => getQuote(ctx, { entityId: 1, quoteId: quote })),
      ).rejects.toMatchObject({ code: 'not_found' });
      expect(await found([1])).toEqual([]);
      expect(await found([1, 2])).toEqual([]);
      // Back in use, the lead shows its customer in company 1, and both are found again.
      await asMigrator((m) => m`update opportunities set archived_at = null where id = ${lead}`);
      expect(await found([1, 2])).toEqual([quote, order]);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from sales_orders where id = ${order}`;
          await tx`delete from quotes where id = ${quote}`;
          await tx`delete from opportunities where id = ${lead}`;
        }),
      );
    }
  });
});

describe('searchRecordsAcross: with All companies chosen', () => {
  /** The box's search of a person for a whole request, and how many reads it took. */
  async function across(who: Principal, q: string, limit = 20) {
    const scopes: (readonly number[] | undefined)[] = [];
    const found = await searchRecordsAcross(
      who,
      (scope, read) => {
        scopes.push(scope.entityIds);
        return withRequestContext(who, scope, read);
      },
      { q, limit },
    );
    return { found, scopes };
  }
  const lead = (entityIds: readonly number[], teamsHeld: readonly number[]) =>
    principalFor('sales_team_lead', entityIds, {
      id: stranger,
      entityTeams: teamsHeld.map((e) => ({ entityId: e, teamId: teams.get(e) ?? '' })),
    });

  it('a Sales Team Lead of several companies finds their teams’ customers in each', async () => {
    const both = await across(lead([1, 2], [1, 2]), TAG);
    expect(idsOf(both.found)).toEqual(expected(OWNER_FINDS.sales_team_lead, [1, 2]));
    expect(both.scopes).toEqual([[1], [2]]);
    // A company where they lead no team adds nothing, and one they are not in is never read.
    expect(idsOf((await across(lead([1, 2, 3], [2]), TAG)).found)).toEqual(
      expected(OWNER_FINDS.sales_team_lead, [2]),
    );
  });

  it('finds in each company exactly what the search of that company alone finds', async () => {
    const all = await across(lead([1, 2, 3], [1, 2, 3]), TAG);
    const alone = await Promise.all(
      [1, 2, 3].map((e) =>
        search(
          principalFor('sales_team_lead', [e], { id: stranger, teamId: teams.get(e) ?? '' }),
          TAG,
        ),
      ),
    );
    for (const kind of KINDS) {
      expect(new Set(all.found[kind].map((h) => h.id)), kind).toEqual(
        new Set(alone.flatMap((part) => part[kind].map((h) => h.id))),
      );
    }
  });

  it('everyone else’s search stays one read, and finds what it found', async () => {
    for (const role of STAFF_ROLE_KEYS.filter((r) => r !== 'sales_team_lead')) {
      const { found, scopes } = await across(as(role, [1, 2]), TAG);
      expect(scopes, role).toEqual([undefined]);
      expect(idsOf(found), role).toEqual(expected(OWNER_FINDS[role], [1, 2]));
    }
  });

  it('keeps to the limit, and refuses a text of one character', async () => {
    const { found } = await across(lead([1, 2], [1, 2]), TAG, 3);
    expect(found.customers).toHaveLength(3);
    await expect(across(lead([1, 2], [1, 2]), 'r')).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('mergeSearches', () => {
  const none = {
    customers: [],
    quotes: [],
    orders: [],
    projects: [],
    dispatches: [],
    purchaseOrders: [],
    vendors: [],
    serials: [],
    people: [],
    staff: [],
  } satisfies RecordSearchDto;
  const customer = (n: number, name: string, entityId: number) => ({
    id: `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    entityId,
    name,
    type: 'farm' as const,
    village: null,
  });
  const names = (limit: number, ...lists: RecordSearchDto['customers'][]) =>
    mergeSearches(
      { q: 'Meru', limit },
      lists.map((customers) => ({ ...none, customers })),
    ).customers.map((c) => `${c.name} ${String(c.entityId)}`);

  it('puts the exact name first, then one that starts so, then each company’s best in turn', () => {
    expect(
      names(
        9,
        [customer(1, 'Meru Patel', 1), customer(2, 'Shri Meru', 1), customer(3, 'Merulal', 1)],
        [customer(4, 'Meru', 2), customer(5, 'Maru', 2)],
      ),
    ).toEqual(['Meru 2', 'Meru Patel 1', 'Shri Meru 1', 'Merulal 1', 'Maru 2']);
  });

  it('shows a customer of both companies once, where they rank best, within the limit', () => {
    const lists = [
      [customer(1, 'Shri Meru', 1), customer(2, 'Meru', 1)],
      [customer(2, 'Meru', 2), customer(3, 'Merulal', 2)],
    ];
    expect(names(9, ...lists)).toEqual(['Meru 2', 'Merulal 2', 'Shri Meru 1']);
    expect(names(2, ...lists)).toEqual(['Meru 2', 'Merulal 2']);
  });
});

describe('searchRecords: how many reads one search makes', () => {
  /** The statements sent with `execute`, each a read of its own. */
  async function reads(who: Principal): Promise<number> {
    return asPrincipal(who, async (ctx) => {
      let n = 0;
      const tx: RequestTx = new Proxy(ctx.tx, {
        get(target, key, receiver) {
          if (key === 'execute') n += 1;
          return Reflect.get(target, key, receiver) as unknown;
        },
      });
      await searchRecords({ ...ctx, tx }, { q: TAG });
      return n;
    });
  }

  it('one for all the kinds, whatever the role', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      // A user administrator's search of team members adds its threshold and its own read.
      const most = role === 'executive' ? 2 : 1;
      expect(await reads(as(role, [1])), role).toBe(most);
    }
  });
});

describe('the lookups find what a plain query over the policies finds, in its order', () => {
  /** The village of the sites the projects below stand at. */
  const GRAM = `Gram ${testTag(20)}`;
  /** Rows whose best matched text scores as the lookups score it, read under the policies alone. */
  async function plain(tx: RequestTx, texts: ReturnType<typeof sql>, q: string, limit: number) {
    const near = matchesBySimilarity(q)
      ? sql`or word_similarity(${q}::text, t.text) >= ${NAME_SIMILARITY}::real`
      : sql``;
    const found = (await tx.execute(sql`
      select t.id
        from (${texts}) t
       where t.text is null or t.text ilike ${containsPattern(q)} ${near}
       group by t.id, t.updated_at
       order by max(case when t.text is null then 0
                         else case when lower(t.text) = lower(${q}::text) then 4
                                   when t.text ilike ${startsWithPattern(q)} then 2 else 0 end
                              + word_similarity(${q}::text, t.text) end) desc,
                t.updated_at desc, t.id desc
       limit ${limit}`)) as unknown as { id: string }[];
    return found.map((r) => r.id);
  }
  const customerTexts = (q: string) => {
    const digits = phoneDigits(q);
    const tail = digits === undefined || digits.length < 4 ? null : reversedDigits(digits);
    // A text that is null stands for a phone that matched.
    return sql`
      select a.id, a.updated_at, a.name as text from accounts a where a.archived_at is null
      union all
      select a.id, a.updated_at, c.name from accounts a
        join account_contacts ac on ac.account_id = a.id join contacts c on c.id = ac.contact_id
       where a.archived_at is null
      union all
      select a.id, a.updated_at, cs.village from accounts a
        join customer_sites cs on cs.account_id = a.id
       where a.archived_at is null and cs.archived_at is null and cs.village is not null
      union all
      select a.id, a.updated_at, null from accounts a
        join account_contacts ac on ac.account_id = a.id
        join contact_phones ph on ph.contact_id = ac.contact_id
       where a.archived_at is null and ph.e164_reversed ^@ ${tail}`;
  };
  // A number matches only where it holds the text: another suite's random number may resemble it.
  const projectTexts = (q: string) => sql`
    select p.id, p.updated_at, p.project_no as text from projects p
     where p.project_no ilike ${containsPattern(q)}
    union all
    select p.id, p.updated_at, c.account_name
      from projects p cross join lateral app.project_customers(array[p.id]) c
    union all
    select p.id, p.updated_at, c.village
      from projects p cross join lateral app.project_customers(array[p.id]) c
     where c.village is not null`;

  beforeAll(async () => {
    // Enough close names in company 3 that the lookups stop at one of their narrow passes for
    // whoever reads that company, and go on to the last for everyone else.
    for (let n = 1; n <= 12; n++) {
      const exact = await newCustomer({ entityId: 3, name: TAG, village: GRAM });
      const near = await newCustomer({ entityId: 3, name: `${MISSPELT} ${String(n)}`, lead: true });
      await asMigrator(async (m) => {
        for (const [i, account] of [exact, near].entries()) {
          const order = newId();
          const no = `${testTag(12)}/${String(n)}/${String(i)}`;
          await m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                     place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                     round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${order}, 3, ${no}, '2098-99', ${account}, 'farm', ${tierId('dealer')}, '08',
                    'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
          await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                     segment, scheme, flow, owner_id, created_by)
            values (${newId()}, 3, ${no}, '2098-99', ${order}, ${account},
                    (select id from customer_sites where account_id = ${account} limit 1),
                    'farmer_pumps', 'none', 'standard', ${owner}, ${owner})`;
        }
      });
    }
  });

  const CALLERS: readonly [string, () => Principal][] = [
    ['an Executive, every company', () => as('executive', ALL_ENTITY_IDS)],
    ['a General Manager', () => as('general_manager', [3])],
    ['a team lead', () => as('sales_team_lead', [3])],
    ['a Lead Converter, their own', () => as('tele_caller_lc', [3])],
    ['a Lead Converter who owns nothing', () => as('tele_caller_lc', [3], stranger)],
    ['a Field Engineer, their own', () => as('field_engineer', [1])],
  ];
  const TEXTS = () => [
    TAG,
    TAG.toUpperCase(),
    MISSPELT,
    TAG.slice(0, 9),
    `${TAG} Dealer`,
    `Village ${MISSPELT}`,
    // The village of a project's own site, as it is written and close to it.
    GRAM,
    GRAM.slice(0, 9),
    GRAM.toLowerCase(),
    `${TAG}/PRJ`,
    DIGITS,
    // Texts many rows of other suites match, so a lookup meets more than it hands back.
    'Ra',
    'ramesh',
  ];

  it.each(CALLERS)('for %s', { timeout: 120_000 }, async (_label, caller) => {
    const who = caller();
    let compared = 0;
    for (const q of TEXTS()) {
      for (const limit of [20, 8]) {
        await asPrincipal(who, async (ctx) => {
          const input = { q, limit };
          const hits = async (query: ReturnType<typeof sql>) =>
            ((await ctx.tx.execute(query)) as unknown as { id: string }[]).map((r) => r.id);
          const customers = await plain(ctx.tx, customerTexts(q), q, limit);
          expect(await hits(customerSearchQuery(ctx, input)), `customers ${q}`).toEqual(customers);
          compared += customers.length;
          if (!who.permissions.some((g) => g.key === 'projects.read')) return;
          // A project's number is looked for from three characters, its customer's name from two.
          if (q.length < 3) return;
          const projects = await plain(ctx.tx, projectTexts(q), q, limit);
          expect(await hits(projectSearchQuery(ctx, input)), `projects ${q}`).toEqual(projects);
          compared += projects.length;
        });
      }
    }
    if (who.id === owner) expect(compared).toBeGreaterThan(0);
    else expect(compared).toBe(0);
  });
});
