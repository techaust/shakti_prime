import {
  PaletteSearchInput,
  STAFF_ROLE_KEYS,
  type PermissionGrant,
  type RecordSearchDto,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { NAV_ITEMS, type NavItem } from '../nav';
import { searchReach, visibleActions, visibleNav } from './menu-access';
import {
  foundCount,
  foundEntries,
  NAMED,
  OWN_SCREENS,
  PALETTE_ACTIONS,
  pageMatch,
  paletteSections,
  searchText,
  type PageEntry,
} from './palette';
import { WORDED_IDS, wordsFor } from './palette-words';

const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const TELE_CALLER: PermissionGrant[] = [
  { key: 'crm.lead.read', scope: 'own' },
  { key: 'crm.lead.write', scope: 'own' },
  { key: 'crm.account.write', scope: 'own' },
];
const EXECUTIVE: PermissionGrant[] = [
  ...TELE_CALLER,
  { key: 'imports.write', scope: 'all' },
  { key: 'admin.users.write', scope: 'all' },
];

const NOTHING: RecordSearchDto = {
  customers: [],
  quotes: [],
  orders: [],
  projects: [],
  dispatches: [],
  purchaseOrders: [],
  vendors: [],
  serials: [],
  people: [],
};
const FOUND: RecordSearchDto = {
  customers: [
    { id: id(1), entityId: 2, name: 'Ramesh Patil', type: 'farm', village: 'Ozar' },
    { id: id(2), entityId: 1, name: 'Shri Ramesh Pumps', type: 'dealer', village: null },
  ],
  quotes: [
    {
      id: id(4),
      entityId: 2,
      quoteNo: 'SMP/Q/2026-27/0012',
      customerName: 'Ramesh Patil',
      state: 'sent',
    },
  ],
  orders: [
    {
      id: id(5),
      entityId: 1,
      soNo: 'SS/SO/2026-27/0042',
      customerName: 'Ramesh Traders',
      state: 'confirmed',
    },
  ],
  projects: [
    {
      id: id(7),
      entityId: 1,
      projectNo: 'SS/PRJ/2026-27/0007',
      customerName: 'Ramesh Traders',
      state: 'active',
    },
  ],
  dispatches: [
    {
      id: id(8),
      entityId: 1,
      dispatchNo: 42,
      challanNo: 'SS/DC/2026-27/0009',
      customerName: 'Ramesh Traders',
      state: 'ready',
    },
  ],
  purchaseOrders: [
    {
      id: id(9),
      entityId: 1,
      poNo: 'SS/PO/2026-27/0003',
      vendorName: 'Ramesh Cables',
      state: 'draft',
    },
  ],
  vendors: [{ id: id(10), name: 'Cables by Ramesh', city: 'Jaipur' }],
  serials: [
    {
      id: id(6),
      entityId: 3,
      serialNo: 'KSB2026A0417',
      sku: 'PMP-5HP',
      itemName: 'Submersible pump 5 HP',
      state: 'in_stock',
    },
  ],
  people: [{ id: id(3), displayName: 'Ramesh Kale', email: 'ramesh.kale@shakti.test' }],
};

/** A page's or an action's name, as the shell gives it from the catalogue. */
function nameOf(entry: PageEntry<NavItem>): string {
  if (entry.kind === 'page') return en.nav[entry.item.label];
  if (entry.kind === 'own') return en.shell[entry.screen.label];
  return en.shell.actions[entry.action.label];
}

function sections(
  query: string,
  grants: readonly PermissionGrant[],
  answer: { found?: RecordSearchDto; searching?: boolean } = {},
) {
  return paletteSections({
    query,
    nav: visibleNav(grants),
    actions: visibleActions(grants),
    found: answer.found,
    searching: answer.searching ?? false,
    nameOf,
  }).filter((s) => s.entries.length > 0);
}
const shape = (...args: Parameters<typeof sections>) =>
  sections(...args).map((s) => [s.id, s.entries.map((e) => e.id)]);

describe('the palette actions', () => {
  it('offer each action only with the grants behind it', () => {
    expect(visibleActions([]).map((a) => a.id)).toEqual([]);
    expect(visibleActions(TELE_CALLER).map((a) => a.id)).toEqual(['new-lead']);
    expect(visibleActions(EXECUTIVE).map((a) => a.id)).toEqual([
      'new-lead',
      'new-import',
      'invite',
    ]);
  });

  it('open the invite dialog on Team members', () => {
    expect(visibleActions(EXECUTIVE).find((a) => a.id === 'invite')?.href).toBe(
      '/admin/users?invite=1',
    );
  });
});

describe('the palette search', () => {
  it('waits for two characters, not counting spaces', () => {
    expect(searchText('')).toBeUndefined();
    expect(searchText(' r ')).toBeUndefined();
    expect(searchText(' ra ')).toBe('ra');
    // A name pasted with its address is longer than a search takes: its start is searched for.
    const pasted = `Ramesh Patil, ${'Ward 4, near the bus stand, '.repeat(4)}`;
    const text = searchText(pasted);
    expect(text).toMatch(/^Ramesh Patil, Ward 4/);
    expect(PaletteSearchInput.safeParse({ q: text }).success).toBe(true);
    expect(PaletteSearchInput.parse({ q: text }).q).toBe(text);
  });

  it('is offered to a caller who can read customers, other records or team members', () => {
    expect(searchReach([])).toBe('pages');
    expect(searchReach([{ key: 'pricing.read', scope: 'entity' }])).toBe('pages');
    expect(searchReach(TELE_CALLER)).toBe('records');
    expect(searchReach([{ key: 'crm.account.read', scope: 'own' }])).toBe('customers');
    expect(searchReach([{ key: 'admin.users.write', scope: 'all' }])).toBe('records');
    expect(searchReach([{ key: 'projects.read', scope: 'own' }])).toBe('records');
    // H4: serials, for whoever opens a serial's page; vendors for any reader of stock.
    expect(searchReach([{ key: 'inventory.stock.read', scope: 'entity' }])).toBe('records');
    expect(searchReach([{ key: 'inventory.stock.read', scope: 'own' }])).toBe('records');
  });

  it('tells every role what its box finds: only an HR Admin has nothing but pages (F13)', () => {
    const reach = Object.fromEntries(
      STAFF_ROLE_KEYS.map((role) => [role, searchReach(grantsForRole(role))]),
    );
    expect(reach).toEqual({
      ...Object.fromEntries(STAFF_ROLE_KEYS.map((role) => [role, 'customers'])),
      hr_admin: 'pages',
    });
  });

  it('counts every record found, of every kind', () => {
    expect(foundCount(FOUND)).toBe(10);
    expect(foundCount(NOTHING)).toBe(0);
  });
});

describe('a record found opens itself (F12)', () => {
  it('each kind on its own page, in its company', () => {
    const opens = Object.fromEntries(foundEntries('zz', FOUND).map((e) => [e.id, e.href]));
    expect(opens).toEqual({
      [`customer-${id(1)}`]: `/customers/${id(1)}?company=2`,
      [`customer-${id(2)}`]: `/customers/${id(2)}?company=1`,
      [`quote-${id(4)}`]: `/quotes/2/${id(4)}`,
      [`order-${id(5)}`]: `/orders/1/${id(5)}`,
      [`project-${id(7)}`]: `/projects/1/${id(7)}`,
      [`dispatch-${id(8)}`]: `/inventory/dispatch/${id(8)}`,
      [`purchase-order-${id(9)}`]: `/procurement/orders/${id(9)}`,
      [`vendor-${id(10)}`]: `/procurement/vendors?vendor=${id(10)}`,
      [`serial-${id(6)}`]: `/inventory/serials/${id(6)}?company=3`,
      [`person-${id(3)}`]: `/admin/users?person=${id(3)}`,
    });
  });

  it('with the name or number typed first, then those that start with it, then each kind in turn', () => {
    const first = (query: string) => foundEntries(query, FOUND).map((e) => e.kind);
    expect(first('zz')).toEqual([
      'customer',
      'customer',
      'quote',
      'order',
      'project',
      'dispatch',
      'purchaseOrder',
      'vendor',
      'serial',
      'person',
    ]);
    expect(foundEntries('ramesh kale', FOUND)[0]?.id).toBe(`person-${id(3)}`);
    expect(
      foundEntries('ramesh', FOUND)
        .slice(0, 2)
        .map((e) => e.id),
    ).toEqual([`customer-${id(1)}`, `person-${id(3)}`]);
    // A document by the whole of its number, by the end of it, and a dispatch as its screens name it.
    expect(first('SS/PRJ/2026-27/0007')[0]).toBe('project');
    expect(first('0003')[0]).toBe('purchaseOrder');
    expect(first('ss/dc/2026-27/0009')[0]).toBe('dispatch');
    expect(first('42')[0]).toBe('dispatch');
    expect(first('Dispatch 42')[0]).toBe('dispatch');
  });
});

describe('pageMatch', () => {
  it('ranks a name, its start, a word of it, then the page’s everyday words, then letters inside', () => {
    const at = (typed: string) => pageMatch(typed, 'Stock counts', ['stock taking', 'audit']);
    expect(at('Stock  COUNTS')).toBe(0);
    expect(at('stock count')).toBe(0);
    expect(at('sto')).toBe(1);
    expect(at('coun')).toBe(NAMED);
    expect(at('audit')).toBe(3);
    expect(at('audits')).toBe(3);
    expect(at('stock tak')).toBe(4);
    expect(at('taking')).toBe(5);
    expect(at('audit stock')).toBe(6);
    expect(at('ount')).toBe(7);
  });

  it('is no match for letters spread through the name, two letters inside it, or nothing', () => {
    expect(pageMatch('scs', 'Stock counts', [])).toBeUndefined();
    expect(pageMatch('un', 'Stock counts', [])).toBeUndefined();
    expect(pageMatch('  ', 'Stock counts', [])).toBeUndefined();
  });

  it('takes a plural for its singular, and leaves a word that ends in ss', () => {
    expect(pageMatch('companies', 'Letterheads', ['company'])).toBe(3);
    expect(pageMatch('invoices', 'Orders', ['invoice'])).toBe(3);
    expect(pageMatch('address', 'Customers', ['address'])).toBe(3);
  });
});

describe('paletteSections', () => {
  it('holds Go to and Actions before anything is typed, without a page an action opens', () => {
    const before = sections('', EXECUTIVE);
    expect(before.map((s) => s.id)).toEqual(['goto', 'actions']);
    const goto = before[0]?.entries.map((e) => e.id) ?? [];
    expect(goto).toContain('leads');
    expect(goto).not.toContain('leads-new');
    // The menu's screens and no others: the palette's own are found by typing.
    expect(goto).not.toContain('profile');
    expect(before[1]?.entries.map((e) => e.href)).toEqual([
      '/leads/new',
      '/imports/new',
      '/admin/users?invite=1',
    ]);
  });

  it('keeps every screen in Go to for a caller with no actions', () => {
    const nav = NAV_ITEMS.filter((i) => i.id === 'leads-new' || i.id === 'home');
    const [goto] = paletteSections({
      query: '',
      nav,
      actions: [],
      found: undefined,
      searching: false,
      nameOf,
    });
    expect(goto?.entries.map((e) => e.id)).toEqual(['home', 'leads-new']);
  });

  it('puts the records found first, so Enter opens the customer and not a page (F10)', () => {
    const everything = grantsForRole('executive');
    const ram = { ...NOTHING, customers: FOUND.customers };
    expect(shape('ram', everything, { found: ram })[0]).toEqual([
      'search',
      [`customer-${id(1)}`, `customer-${id(2)}`],
    ]);
    // "Suresh" offers no Incentive rules and no Visit schedule.
    expect(shape('suresh', everything, { found: NOTHING })).toEqual([]);
    // A page that only holds the letters, or answers to the word, stands below them.
    expect(shape('rations', EXECUTIVE, { found: ram })).toEqual([
      ['search', [`customer-${id(1)}`, `customer-${id(2)}`]],
    ]);
    const word = shape('password', everything, { found: ram });
    expect(word.map(([section]) => section)).toEqual(['goto', 'search', 'more']);
  });

  it('puts a page first when its name, or a word of it, starts with what was typed', () => {
    const everything = grantsForRole('executive');
    for (const typed of ['tax', 'rates', 'TAX R']) {
      const [first] = sections(typed, everything, { found: FOUND });
      expect([first?.id, first?.entries[0]?.id], typed).toEqual(['goto', 'settings-tax']);
    }
    expect(shape('invite', everything, { found: FOUND })[0]).toEqual(['actions', ['invite']]);
    expect(shape('new lead', everything, { found: FOUND })[0]).toEqual(['actions', ['new-lead']]);
  });

  it('holds the other pages back while the search is on its way, never the named ones', () => {
    const everything = grantsForRole('executive');
    expect(shape('warehouse', everything, { searching: true })).toEqual([]);
    expect(shape('warehouse', everything, { found: NOTHING })[0]?.[0]).toBe('more');
    expect(shape('orders', everything, { searching: true })[0]).toEqual(['goto', ['orders']]);
  });

  it('shows the pages that match when the search failed', () => {
    expect(shape('warehouse', grantsForRole('executive'))[0]?.[0]).toBe('more');
  });
});

/** The first page each role is offered for a word; a role left out has no screen for it. */
const EVERYDAY: Record<string, Partial<Record<string, readonly StaffRoleKey[]>>> = {
  'purchase order': {
    procurement: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'field_engineer',
      'accounts',
    ],
  },
  password: { 'change-password': STAFF_ROLE_KEYS },
  notification: { 'notification-settings': STAFF_ROLE_KEYS },
  'dark mode': { profile: STAFF_ROLE_KEYS },
  warehouse: {
    'inventory-hubs': [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  outstanding: {
    'dealer-credit': ['executive', 'accounts'],
    'finance-ageing': ['general_manager', 'sales_team_lead', 'tele_caller_lc'],
  },
  'new quote': {
    quotes: [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
      'project_manager',
      'accounts',
    ],
  },
  'stock report': {
    'inventory-home': [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
    reports: ['sales_team_lead', 'hr_admin'],
  },
  invoice: { orders: STAFF_ROLE_KEYS.filter((role) => role !== 'hr_admin') },
  salary: {
    'hr-salary-sheets': ['executive', 'accounts', 'hr_admin'],
    'hr-incentives': [
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'field_engineer',
    ],
  },
  'new customer': {
    'new-lead': [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
    ],
  },
  challan: {
    'inventory-dispatch': [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  gst: { 'settings-tax': ['executive', 'accounts'] },
  suppliers: {
    procurement: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'field_engineer',
      'accounts',
    ],
  },
};

describe('everyday words find the screen (F14)', () => {
  it.each(
    Object.entries(EVERYDAY).flatMap(([word, screens]) =>
      STAFF_ROLE_KEYS.map((role) => ({
        word,
        role,
        screen: Object.entries(screens).find(([, roles]) => roles?.includes(role))?.[0],
      })),
    ),
  )('"$word" for $role: $screen', ({ word, role, screen }) => {
    const [first] = sections(word, grantsForRole(role), { found: NOTHING });
    expect(first?.entries[0]?.id).toBe(screen);
  });

  it('belong to a screen or an action, in small letters', () => {
    const known: string[] = [...NAV_ITEMS, ...OWN_SCREENS, ...PALETTE_ACTIONS].map(
      (entry) => entry.id,
    );
    expect(WORDED_IDS.filter((worded) => !known.includes(worded))).toEqual([]);
    for (const worded of WORDED_IDS) {
      for (const word of wordsFor(worded)) expect(word).toMatch(/^[a-z][a-z-]*( [a-z-]+)*$/);
    }
  });
});
