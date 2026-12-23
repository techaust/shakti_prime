// The ⌘K palette's groups (docs/08-design-system.md §6, Command palette): Go to, Search and Actions.
// What each group holds, and which comes first, is decided here from the caller's grants, the typed
// text and the search's answer; the shell only adds the words and the icons.

import type {
  CustomerSearchHitDto,
  DispatchSearchHitDto,
  OrderSearchHitDto,
  PermissionGrant,
  PersonSearchHitDto,
  ProjectSearchHitDto,
  PurchaseOrderSearchHitDto,
  QuoteSearchHitDto,
  RecordSearchDto,
  SerialSearchHitDto,
  VendorSearchHitDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import type en from '../../messages/en.json';
import { SEARCH_MAX_CHARS, SEARCH_MIN_CHARS } from './contract-values';
import { customerHref } from './customers';
import { dispatchHref } from './dispatch';
import { serialHref } from './inventory';
import { orderHref } from './orders';
import { wordsFor } from './palette-words';
import { projectHref } from './projects';
import { quoteHref } from './quotes';

/** How long typing must pause before the palette searches, so each key press is not a read. */
export const PALETTE_DEBOUNCE_MS = 250;

/** An action's name in the palette, under `shell.actions.*`. */
export type PaletteActionLabelKey = keyof (typeof en)['shell']['actions'];

export interface PaletteAction {
  id: 'new-lead' | 'new-import' | 'invite';
  href: Route;
  label: PaletteActionLabelKey;
  /** Every grant the screen behind the action needs, as the menu's items state them. */
  requires: readonly PermissionGrant[];
}

/**
 * The palette's actions, each opening the screen or dialog that does it. Shown only to a caller
 * whose grants let the command behind it run; the screen and the command check again.
 */
export const PALETTE_ACTIONS: readonly PaletteAction[] = [
  {
    id: 'new-lead',
    href: '/leads/new',
    label: 'newLead',
    requires: [
      { key: 'crm.lead.write', scope: 'own' },
      { key: 'crm.account.write', scope: 'own' },
    ],
  },
  {
    id: 'new-import',
    href: '/imports/new',
    label: 'newImport',
    requires: [{ key: 'imports.write', scope: 'entity' }],
  },
  {
    id: 'invite',
    href: '/admin/users?invite=1',
    label: 'invite',
    requires: [{ key: 'admin.users.write', scope: 'all' }],
  },
];

/**
 * The screens everyone signed in has that are not in the menu: the profile menu opens them, and
 * typing finds them. Not listed before anything is typed, when Go to is the menu's own list.
 */
export interface OwnScreen {
  id: 'profile' | 'change-password' | 'notification-settings';
  href: Route;
  label: 'profile' | 'changePassword' | 'notificationSettings';
}
export const OWN_SCREENS: readonly OwnScreen[] = [
  { id: 'profile', href: '/settings/profile', label: 'profile' },
  {
    id: 'change-password',
    href: '/settings/profile#change-password',
    label: 'changePassword',
  },
  { id: 'notification-settings', href: '/settings/notifications', label: 'notificationSettings' },
];

/**
 * What a person can find in the box besides pages: customers (by name, village or phone) and
 * whatever else they read, other records only, or nothing but pages. The box's own words say so.
 */
export type SearchReach = 'customers' | 'records' | 'pages';

/**
 * The text to search for, or undefined while fewer than two characters are typed. A longer text
 * than a search takes, such as a pasted name with its address, is searched for by its start.
 */
export function searchText(query: string): string | undefined {
  const text = query.trim().slice(0, SEARCH_MAX_CHARS).trim();
  return text.length >= SEARCH_MIN_CHARS ? text : undefined;
}

/** The address a team member found opens: Team members, narrowed to them. */
export function personHref(userId: string): Route {
  return `/admin/users?person=${userId}` as Route;
}

/** The address a vendor found opens: the vendor list with their sheet open. */
export function vendorHref(vendorId: string): Route {
  return `/procurement/vendors?vendor=${vendorId}` as Route;
}

/** A screen Go to lists: a menu entry, as `nav.ts` holds it or as the shell receives it. */
export interface PaletteScreen {
  id: string;
  href: Route;
}

/** A record the search found, as the palette lists it. */
export type FoundEntry = { id: string; href: Route } & (
  | { kind: 'customer'; hit: CustomerSearchHitDto }
  | { kind: 'quote'; hit: QuoteSearchHitDto }
  | { kind: 'order'; hit: OrderSearchHitDto }
  | { kind: 'project'; hit: ProjectSearchHitDto }
  | { kind: 'dispatch'; hit: DispatchSearchHitDto }
  | { kind: 'purchaseOrder'; hit: PurchaseOrderSearchHitDto }
  | { kind: 'vendor'; hit: VendorSearchHitDto }
  | { kind: 'serial'; hit: SerialSearchHitDto }
  | { kind: 'person'; hit: PersonSearchHitDto }
);

export type PageEntry<S extends PaletteScreen = PaletteScreen> =
  | { kind: 'page'; id: string; href: Route; item: S }
  | { kind: 'own'; id: string; href: Route; screen: OwnScreen }
  | { kind: 'action'; id: string; href: Route; action: PaletteAction };

export type PaletteEntry<S extends PaletteScreen = PaletteScreen> = PageEntry<S> | FoundEntry;

export interface PaletteSection<S extends PaletteScreen = PaletteScreen> {
  /** `more`: the pages and actions that only touch on the typed text, below what was found. */
  id: 'goto' | 'actions' | 'search' | 'more';
  entries: PaletteEntry<S>[];
}

/** A word without its plural ending: "invoices" finds what "invoice" does, "companies" "company". */
function singular(word: string): string {
  if (word.length <= 3 || word.endsWith('ss')) return word;
  return word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.replace(/s$/, '');
}

/** The typed text as the palette compares it: small letters, single spaces, no plural. */
function plain(text: string): string {
  return text.trim().toLowerCase().split(/\s+/).map(singular).join(' ');
}

/** Whether `text` stands in `phrase` at the start of a word. */
const atWord = (phrase: string, text: string) => ` ${phrase}`.includes(` ${text}`);

/** Letters that need not start a word to find a page: fewer would sit in half the menu. */
const INSIDE_MIN_CHARS = 3;

/**
 * How well a page answers the typed text, the best at 0, or undefined when it does not. Up to
 * `NAMED` the page's name is the text, starts with it, or has a word that does: such a page may
 * come before the records found. Above it the text is one of the page's everyday words
 * (`palette-words.ts`), its words are spread over the name and those, or it stands inside the name.
 */
export function pageMatch(typed: string, name: string, words: readonly string[]) {
  const text = plain(typed);
  if (text === '') return undefined;
  const own = name.toLowerCase();
  if (plain(own) === text) return 0;
  if (own.startsWith(text)) return 1;
  if (atWord(own, text)) return NAMED;
  if (words.includes(text)) return 3;
  if (words.some((w) => w.startsWith(text))) return 4;
  if (words.some((w) => atWord(w, text))) return 5;
  const all = [own, ...words].join(' ');
  if (text.includes(' ') && text.split(' ').every((word) => atWord(all, word))) return 6;
  return text.length >= INSIDE_MIN_CHARS && own.includes(text) ? 7 : undefined;
}

/** The last `pageMatch()` of a page whose name, or a word of it, starts with the typed text. */
export const NAMED = 2;

/**
 * The palette's sections, best first, so the first entry is what Enter opens. Before anything is
 * typed: Go to, the screens the caller may open less any an action already opens (New lead is an
 * action, not a second page entry), then Actions. Once something is: the pages and actions whose
 * name, or a word of it, starts with the text; then the records found; then the other pages the
 * text finds. Those last wait while the search is on its way, so Enter never opens a page that
 * only touches on the text a moment before the customer it names is there.
 */
export function paletteSections<S extends PaletteScreen>(input: {
  query: string;
  nav: readonly S[];
  actions: readonly PaletteAction[];
  /** What the search found; undefined when nothing was searched or it failed. */
  found: RecordSearchDto | undefined;
  /** Whether a search of the typed text is on its way. */
  searching: boolean;
  /** A page's or an action's name, as the palette shows it. */
  nameOf: (entry: PageEntry<S>) => string;
}): PaletteSection<S>[] {
  const actionHrefs = new Set<string>(input.actions.map((a) => a.href));
  const pages: PageEntry<S>[] = input.nav
    .filter((item) => !actionHrefs.has(item.href))
    .map((item) => ({ kind: 'page', id: item.id, href: item.href, item }));
  const actions: PageEntry<S>[] = input.actions.map((action) => ({
    kind: 'action',
    id: action.id,
    href: action.href,
    action,
  }));
  if (input.query.trim() === '') {
    return [
      { id: 'goto', entries: pages },
      { id: 'actions', entries: actions },
    ];
  }
  const own: PageEntry<S>[] = OWN_SCREENS.map((screen) => ({
    kind: 'own',
    id: screen.id,
    href: screen.href,
    screen,
  }));
  const ranked = [...pages, ...own, ...actions]
    .flatMap((entry) => {
      const match = pageMatch(input.query, input.nameOf(entry), wordsFor(entry.id));
      return match === undefined ? [] : [{ entry, match }];
    })
    .sort((a, b) => a.match - b.match);
  const named = ranked.filter((r) => r.match <= NAMED);
  const goto = named.filter((r) => r.entry.kind !== 'action').map((r) => r.entry);
  const does = named.filter((r) => r.entry.kind === 'action').map((r) => r.entry);
  const top: PaletteSection<S>[] = [
    { id: 'goto', entries: goto },
    { id: 'actions', entries: does },
  ];
  // "Invite" is the action's own word: whichever of the two answers best stands first.
  if (named[0]?.entry.kind === 'action') top.reverse();
  return [
    ...top,
    {
      id: 'search',
      entries: input.found === undefined ? [] : foundEntries(input.query, input.found),
    },
    {
      id: 'more',
      entries: input.searching ? [] : ranked.filter((r) => r.match > NAMED).map((r) => r.entry),
    },
  ];
}

/**
 * The records found, each opening its own page: customers, quotes, orders, projects, dispatches,
 * purchase orders, vendors, serials and team members, each kind in the search's order, with the
 * records whose name or number is the text before those that start with it, and those before the rest.
 */
export function foundEntries(query: string, found: RecordSearchDto): FoundEntry[] {
  const typed = query.trim().toLowerCase();
  const rows: { entry: FoundEntry; tier: number }[] = [];
  const add = (entry: FoundEntry, ...names: (string | null)[]) => {
    rows.push({ entry, tier: Math.max(...names.map((n) => (n === null ? 0 : tierOf(typed, n)))) });
  };
  for (const hit of found.customers) {
    const href = customerHref(hit.id, hit.entityId);
    add({ kind: 'customer', id: `customer-${hit.id}`, href, hit }, hit.name);
  }
  for (const hit of found.quotes) {
    const href = quoteHref(hit.entityId, hit.id);
    add({ kind: 'quote', id: `quote-${hit.id}`, href, hit }, hit.quoteNo);
  }
  for (const hit of found.orders) {
    const href = orderHref(hit.entityId, hit.id);
    add({ kind: 'order', id: `order-${hit.id}`, href, hit }, hit.soNo);
  }
  for (const hit of found.projects) {
    const href = projectHref(hit.entityId, hit.id);
    add({ kind: 'project', id: `project-${hit.id}`, href, hit }, hit.projectNo);
  }
  for (const hit of found.dispatches) {
    add(
      { kind: 'dispatch', id: `dispatch-${hit.id}`, href: dispatchHref(hit.id), hit },
      String(hit.dispatchNo),
      `dispatch ${String(hit.dispatchNo)}`,
      hit.challanNo,
    );
  }
  for (const hit of found.purchaseOrders) {
    const href = `/procurement/orders/${hit.id}` as Route;
    add({ kind: 'purchaseOrder', id: `purchase-order-${hit.id}`, href, hit }, hit.poNo);
  }
  for (const hit of found.vendors) {
    add({ kind: 'vendor', id: `vendor-${hit.id}`, href: vendorHref(hit.id), hit }, hit.name);
  }
  for (const hit of found.serials) {
    const href = serialHref(hit.entityId, hit.id);
    add({ kind: 'serial', id: `serial-${hit.id}`, href, hit }, hit.serialNo);
  }
  for (const hit of found.people) {
    add({ kind: 'person', id: `person-${hit.id}`, href: personHref(hit.id), hit }, hit.displayName);
  }
  return rows.sort((a, b) => b.tier - a.tier).map((r) => r.entry);
}

/** 2 when a record's name or number is the typed text, 1 when it starts with it or its last part is it. */
function tierOf(typed: string, name: string): number {
  const own = name.toLowerCase();
  if (own === typed) return 2;
  return own.startsWith(typed) || own.endsWith(`/${typed}`) ? 1 : 0;
}

/** How many records the search found, for the sentence read out to screen readers. */
export function foundCount(found: RecordSearchDto): number {
  return Object.values(found).reduce((sum, hits) => sum + hits.length, 0);
}
