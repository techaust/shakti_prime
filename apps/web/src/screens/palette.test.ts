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
import {
  FIRST_WORDS,
  NOT_IN_THE_PRODUCT,
  NOT_THEIRS,
  SCREEN_WORDS,
} from '../../e2e/support/search-words';
import { NAV_ITEMS, type NavItem } from '../nav';
import { searchReach, staffMenu, visibleActions, visibleNav } from './menu-access';
import {
  actionEntries,
  foundEntries,
  listedCount,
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
  staff: [],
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
  staff: [{ id: id(11), entityId: 1, name: 'Kale Ramesh', office: null }],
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
    expect(visibleActions(TELE_CALLER).map((a) => a.id)).toEqual(['new-lead', 'walk-in']);
    expect(visibleActions(EXECUTIVE).map((a) => a.id)).toEqual([
      'new-lead',
      'walk-in',
      'new-import',
      'invite',
    ]);
    expect(actionEntries(visibleActions(EXECUTIVE)).map((e) => e.href)).toEqual([
      '/leads/new',
      '/leads/walk-in',
      '/imports/new',
      '/admin/users?invite=1',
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
    expect(searchReach([{ key: 'hr.leave.approve', scope: 'team' }])).toBe('records');
    expect(searchReach([{ key: 'projects.read', scope: 'own' }])).toBe('records');
    // H4: serials, for whoever opens a serial's page; vendors for any reader of stock.
    expect(searchReach([{ key: 'inventory.stock.read', scope: 'entity' }])).toBe('records');
    expect(searchReach([{ key: 'inventory.stock.read', scope: 'own' }])).toBe('records');
  });

  it('tells every role what its box finds: an HR Admin the staff and no customer (F13)', () => {
    const reach = Object.fromEntries(
      STAFF_ROLE_KEYS.map((role) => [role, searchReach(grantsForRole(role))]),
    );
    expect(reach).toEqual({
      ...Object.fromEntries(STAFF_ROLE_KEYS.map((role) => [role, 'customers'])),
      hr_admin: 'records',
    });
  });

  it('counts what is listed: every record found, and the screens (N3)', () => {
    const caller = grantsForRole('tele_caller_cc');
    expect(listedCount(sections('zz', EXECUTIVE, { found: FOUND }))).toBe(11);
    expect(listedCount(sections('zz', EXECUTIVE, { found: NOTHING }))).toBe(0);
    // "password" lists a screen and no record: one match, and not none.
    expect(listedCount(sections('password', caller, { found: NOTHING }))).toBe(1);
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
      [`staff-${id(11)}`]: `/hr/people/${id(11)}`,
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
      'staff',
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

  it('a number is the same with other signs, the word before it, or no noughts (P4)', () => {
    const first = (query: string) => foundEntries(query, FOUND)[0]?.kind;
    for (const typed of ['SS SO 2026-27 0042', 'ss-so-2026-27-0042', 'SSSO2026270042']) {
      expect(first(typed), typed).toBe('order');
    }
    expect(first('quote 12')).toBe('quote');
    expect(first('PO 0003')).toBe('purchaseOrder');
    expect(first('project no 7')).toBe('project');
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
    expect(pageMatch('suresh', 'Refresh rules', ['mahesh'])).toBeUndefined();
    expect(pageMatch('un', 'Stock counts', [])).toBeUndefined();
    expect(pageMatch('  ', 'Stock counts', [])).toBeUndefined();
  });

  it('reads a hyphen, a stroke and a missing space alike, and one letter wrong (P3)', () => {
    for (const typed of ['walk-in', 'walk in', 'walkin', 'Walk in customer']) {
      expect(pageMatch(typed, 'Walk-in customer', []), typed).toBeLessThanOrEqual(NAMED);
    }
    expect(pageMatch('call back', 'Calling', ['callback'])).toBe(3);
    expect(pageMatch('e way bill', 'Dispatch', ['e-way bill'])).toBe(3);
    for (const typed of ['passward', 'pasword', 'passsword']) {
      expect(pageMatch(typed, 'Password and devices', []), typed).toBe(8);
    }
    expect(pageMatch('salry', 'Incentives', ['salary'])).toBe(8);
    // Four letters with one wrong are another word.
    expect(pageMatch('rake', 'Price lists', ['rate'])).toBeUndefined();
  });

  it('leaves the small words of Hinglish aside, but where they are all that was typed', () => {
    const price = ['dealer price', 'rate'];
    expect(pageMatch('dealer ka rate', 'Price list', price)).toBe(9);
    expect(pageMatch('rate hai', 'Price list', price)).toBe(9);
    expect(pageMatch('ka rate', 'Price list', price)).toBeUndefined();
    expect(pageMatch('ka', 'Price list', price)).toBeUndefined();
    // Only whole words: "kaka", "kesar" and "haik" are none of them.
    expect(pageMatch('rate kaka', 'Price list', price)).toBeUndefined();
    expect(pageMatch('ke', 'Kept leads', [])).toBe(1);
  });

  it('takes a plural for its singular, and leaves a word that ends in ss', () => {
    expect(pageMatch('companies', 'Letterheads', ['company'])).toBe(3);
    expect(pageMatch('invoices', 'Orders', ['invoice'])).toBe(3);
    expect(pageMatch('address', 'Customers', ['address'])).toBe(3);
  });
});

describe('paletteSections', () => {
  it('lists nothing for an empty box, which has the pins and the actions of its own', () => {
    expect(sections('', EXECUTIVE)).toEqual([]);
    expect(sections('  ', EXECUTIVE)).toEqual([]);
  });

  it('lists an action’s own page once, as the action, and as a page to whoever has no action', () => {
    const everything = grantsForRole('executive');
    const listed = shape('walk-in', everything, { found: NOTHING });
    expect(listed).toEqual([['actions', ['walk-in']]]);
    const nav = NAV_ITEMS.filter((i) => i.id === 'leads-walk-in');
    const alone = paletteSections({
      query: 'walk-in',
      nav,
      actions: [],
      found: undefined,
      searching: false,
      nameOf,
    });
    expect(alone.flatMap((s) => s.entries.map((e) => e.id))).toEqual(['leads-walk-in']);
  });

  it('puts the records found first, so Enter opens the customer and not a page (F10)', () => {
    const everything = grantsForRole('executive');
    const ram = { ...NOTHING, customers: FOUND.customers };
    expect(shape('ram', everything, { found: ram })[0]).toEqual([
      'people',
      [`customer-${id(1)}`, `customer-${id(2)}`],
    ]);
    // "Suresh" offers no Incentive rules and no Visit schedule.
    expect(shape('suresh', everything, { found: NOTHING })).toEqual([]);
    // A page that only holds the letters, or answers to the word, stands below them.
    expect(shape('rations', EXECUTIVE, { found: ram })).toEqual([
      ['people', [`customer-${id(1)}`, `customer-${id(2)}`]],
    ]);
    const word = shape('password', everything, { found: ram });
    // A page's own word comes before customers who are only spelt like it, never before one it names.
    expect(word.map(([section]) => section)).toEqual(['goto', 'more', 'people']);
    expect(shape('bank', everything, { found: ram }).map(([section]) => section)).toEqual([
      'more',
      'people',
    ]);
    const named = { ...NOTHING, customers: [{ ...FOUND.customers[0], name: 'Bank Lal' }] };
    expect(
      shape('bank', everything, { found: named as RecordSearchDto }).map(([section]) => section),
    ).toEqual(['people', 'more']);
    const village = { ...NOTHING, customers: [{ ...FOUND.customers[0], village: 'Bankpura' }] };
    expect(
      shape('bank', everything, { found: village as RecordSearchDto }).map(([section]) => section),
    ).toEqual(['people', 'more']);
  });

  it('puts people and dealers before what has a number, unless the number was typed', () => {
    const everything = grantsForRole('executive');
    const found = (query: string) =>
      shape(query, everything, { found: FOUND }).filter(([section]) =>
        ['people', 'records'].includes(String(section)),
      );
    expect(found('zz').map(([section]) => section)).toEqual(['people', 'records']);
    expect(found('zz')[0]?.[1]).toEqual([
      `customer-${id(1)}`,
      `customer-${id(2)}`,
      `vendor-${id(10)}`,
      `person-${id(3)}`,
      `staff-${id(11)}`,
    ]);
    expect(found('ramesh').map(([section]) => section)).toEqual(['people', 'records']);
    // The whole of a number, the end of one or a piece of it: Enter opens a record that holds it.
    for (const typed of ['SS/PRJ/2026-27/0007', '0042', '42', '/PRJ/']) {
      expect(found(typed)[0]?.[0], typed).toBe('records');
    }
  });

  it('puts a page first when its name, or a word of it, starts with what was typed', () => {
    const everything = grantsForRole('executive');
    for (const typed of ['tax', 'rates', 'TAX R']) {
      const [first] = sections(typed, everything, { found: FOUND });
      expect([first?.id, first?.entries[0]?.id], typed).toEqual(['goto', 'settings-tax']);
    }
    expect(shape('invite', everything, { found: FOUND })[0]).toEqual(['actions', ['invite']]);
    expect(shape('add a l', everything, { found: FOUND })[0]).toEqual(['actions', ['new-lead']]);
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
  password: { profile: STAFF_ROLE_KEYS },
  'change password': { profile: STAFF_ROLE_KEYS },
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

describe('the names of the menu find their screens (F6)', () => {
  it('for every role, among the first three of the box', () => {
    const lost = STAFF_ROLE_KEYS.flatMap((role) => {
      const grants = grantsForRole(role);
      const menu = staffMenu(grants, role);
      const entries = [...menu.lines, ...menu.areas.flatMap((area) => area.entries)];
      return entries.flatMap((entry) => {
        const name = en.shell.menu[entry.key];
        const found = sections(name, grants, { found: NOTHING }).flatMap((s) => s.entries);
        const first = found.slice(0, 3).map((e) => e.id);
        return entry.screens.some((screen) => first.includes(screen.id))
          ? []
          : [`${role}: ${name}`];
      });
    });
    expect([...new Set(lost.map((line) => line.split(': ')[1]))]).toEqual([]);
  });
});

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

  const rows = <T>(table: Partial<Record<StaffRoleKey, T>>, of: (value: T) => string[][]) =>
    STAFF_ROLE_KEYS.flatMap((role) =>
      table[role] === undefined ? [] : of(table[role]).map((cells) => [role, ...cells] as const),
    );
  const listed = (word: string, role: StaffRoleKey) =>
    sections(word, grantsForRole(role), { found: NOTHING }).flatMap((s) =>
      s.entries.map((e) => e.id),
    );

  it.each(rows(SCREEN_WORDS, (words) => Object.entries(words)))(
    '%s types "%s" and finds %s among the first three (P2, P3)',
    (role, word, screen) => {
      expect(listed(word, role as StaffRoleKey).slice(0, 3)).toContain(screen);
    },
  );

  /** Customers the search offers since they are spelt a little like what was typed. */
  const LIKE: RecordSearchDto = { ...NOTHING, customers: FOUND.customers };

  it.each(rows(FIRST_WORDS, (words) => Object.entries(words)))(
    '%s types "%s" and %s stands first',
    (role, word, screen) => {
      expect(listed(word, role as StaffRoleKey)[0]).toBe(screen);
    },
  );

  // A phrase is found by its words and stands below the records; a word of the screen's own above.
  it.each(
    rows(FIRST_WORDS, (words) =>
      Object.entries(words).filter(([word]) => !/ (?:ka|ki|ke|hai)\b/.test(word)),
    ),
  )('%s types "%s" and %s stands before customers of like names', (role, word, screen) => {
    const [first] = sections(word, grantsForRole(role as StaffRoleKey), { found: LIKE });
    expect(first?.entries[0]?.id).toBe(screen);
  });

  it.each([
    ['Ke', null],
    ['Hai Ram', null],
    ['Kailash Ka Bas', null],
    ['Stock Ki Dukan', null],
    ['Godown Ke Malik', null],
    ['Ramesh Patil', 'Naya Ka Bas'],
    ['Ramesh Patil', 'Ki Dhani'],
  ])(
    'leaves the customer %s of %s first: "ka", "ki", "ke" and "hai" stay in a name',
    (name, village) => {
      const customers = [{ ...FOUND.customers[0], name, village }] as RecordSearchDto['customers'];
      for (const role of ['executive', 'store_manager', 'tele_caller_cc'] as const) {
        const box = sections(village ?? name, grantsForRole(role), {
          found: { ...NOTHING, customers },
        });
        expect([box[0]?.id, box[0]?.entries.map((e) => e.id)], role).toEqual([
          'people',
          [`customer-${id(1)}`],
        ]);
      }
    },
  );

  it.each([
    ...rows(NOT_THEIRS, (words) => words.map((word) => [word])),
    ...rows(NOT_IN_THE_PRODUCT, (words) => words.map((word) => [word])),
  ])('%s types "%s" and is offered no screen', (role, word) => {
    expect(listed(word, role as StaffRoleKey)).toEqual([]);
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
