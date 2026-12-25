// The ⌘K palette's groups (docs/08-design-system.md §6, Command palette): people and dealers, orders,
// quotes and projects, screens, and what the person can start. What each group holds, and which comes first, is decided here from the caller's grants, the typed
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
  StaffSearchHitDto,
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
import { personHref } from './user-roles';

/** How long typing must pause before the palette searches, so each key press is not a read. */
export const PALETTE_DEBOUNCE_MS = 250;

/** An action's name in the palette, under `shell.actions.*`. */
export type PaletteActionLabelKey = keyof (typeof en)['shell']['actions'];

export interface PaletteAction {
  id: 'new-lead' | 'walk-in' | 'new-import' | 'invite';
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
    id: 'walk-in',
    href: '/leads/walk-in',
    label: 'walkIn',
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
 * What everyone signed in has that is not in the menu, and typing finds: the screens of the profile
 * menu, and the help of the screen they are on, which is a panel and has no address.
 */
export interface OwnScreen {
  id: 'profile' | 'notification-settings' | 'help';
  href: Route | undefined;
  label: 'profile' | 'notificationSettings' | 'helpForScreen';
}
export const OWN_SCREENS: readonly OwnScreen[] = [
  { id: 'help', href: undefined, label: 'helpForScreen' },
  { id: 'profile', href: '/settings/profile', label: 'profile' },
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

/** The address a vendor found opens: the vendor list with their sheet open. */
export function vendorHref(vendorId: string): Route {
  return `/procurement/vendors?vendor=${vendorId}` as Route;
}

/** A screen the box lists: a menu entry, as `nav.ts` holds it or as the shell receives it. */
export interface PaletteScreen {
  id: string;
  href: Route;
}

/** A record the search found, as the palette lists it. */
export type FoundEntry = { id: string; href: Route } & (
  | { kind: 'staff'; hit: StaffSearchHitDto }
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
  | { kind: 'own'; id: string; href: Route | undefined; screen: OwnScreen }
  | { kind: 'action'; id: string; href: Route; action: PaletteAction };

export type PaletteEntry<S extends PaletteScreen = PaletteScreen> = PageEntry<S> | FoundEntry;

export interface PaletteSection<S extends PaletteScreen = PaletteScreen> {
  /**
   * `goto` and `actions` hold the screens and the actions named by the typed text; `more` and
   * `moreActions` those that only touch on it, below what was found: `people` (customers,
   * dealers, vendors and team members) and `records` (everything with a number).
   */
  id: 'goto' | 'actions' | 'people' | 'records' | 'more' | 'moreActions';
  entries: PaletteEntry<S>[];
}

/** A word without its plural ending: "invoices" finds what "invoice" does, "companies" "company". */
function singular(word: string): string {
  if (word.length <= 3 || word.endsWith('ss')) return word;
  return word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.replace(/s$/, '');
}

/** Small letters, with a hyphen or a stroke read as the space people type for it. */
const lower = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replaceAll(/[\s/-]+/g, ' ');

/** The typed text as the palette compares it: `lower()`, no plural. */
function plain(text: string): string {
  return lower(text).split(' ').map(singular).join(' ');
}

/** A phrase without its spaces: "callback" and "call back" are the same, "walkin" starts "walk in". */
const joined = (text: string) => text.replaceAll(' ', '');

/** Whether `text` stands in `phrase` at the start of a word. */
const atWord = (phrase: string, text: string) => ` ${phrase}`.includes(` ${text}`);

/** The least letters of a word that is found with one of them wrong. */
const MISSPELT_MIN_CHARS = 5;

/**
 * Whether one letter dropped, added or changed, or two that changed places, makes one word of the
 * other: "salry", "passward", "qoute".
 */
function oneLetterOff(typed: string, word: string): boolean {
  if (Math.min(typed.length, word.length) < MISSPELT_MIN_CHARS) return false;
  let from = 0;
  while (from < typed.length && typed[from] === word[from]) from += 1;
  const rest = [typed, word].map((w) => w.slice(from)) as [string, string];
  const [ours, theirs] = rest;
  return (
    ours.slice(1) === theirs.slice(1) ||
    ours.slice(1) === theirs ||
    ours === theirs.slice(1) ||
    theirs === ours.charAt(1) + ours.charAt(0) + ours.slice(2)
  );
}

/** Letters typed without a space that a name starts with: "walkin". */
const JOINED_MIN_CHARS = 5;

/** Letters that need not start a word to find a page: fewer would sit in half the menu. */
const INSIDE_MIN_CHARS = 3;

/**
 * How well a page answers the typed text, the best at 0, or undefined when it does not. Up to
 * `NAMED` the page's name is the text, starts with it, or has a word that does: such a page may
 * come before the records found. Above it the text is one of the page's everyday words
 * (`palette-words.ts`), its words are spread over the name and those, it stands inside the name, or
 * a word of either is spelt almost so; last, one of these is true of the text without the words
 * people put round a name (`ASIDE`).
 */
export function pageMatch(
  typed: string,
  name: string,
  words: readonly string[],
): number | undefined {
  const text = plain(typed);
  if (text === '') return undefined;
  const own = lower(name);
  const close = joined(text);
  if (joined(plain(own)) === close) return 0;
  if (own.startsWith(text)) return 1;
  if (atWord(own, text)) return NAMED;
  const said = words.map(lower);
  if (close.length >= JOINED_MIN_CHARS && joined(own).startsWith(close)) return NAMED;
  if (said.some((w) => joined(w) === close)) return SAID;
  if (said.some((w) => w.startsWith(text))) return 4;
  if (said.some((w) => atWord(w, text))) return 5;
  const all = [own, ...said].join(' ');
  if (text.includes(' ') && text.split(' ').every((word) => atWord(all, word))) return 6;
  if (text.length >= INSIDE_MIN_CHARS && own.includes(text)) return 7;
  if (all.split(' ').some((word) => oneLetterOff(text, word))) return 8;
  // "my leads", "set target", "customer list" and "dealer ka rate" ask for the screen of what is left.
  const rest = text.replace(ASIDE, '').replace(JOINING, '');
  return rest === text || rest === '' || pageMatch(rest, name, words) === undefined ? undefined : 9;
}

/** What people put round the name of a screen: a word of doing before it, or that it is a list. */
const ASIDE =
  /^(?:(?:my|all|the|show|open|see|view|set|send|make|check|find) )+| (?:list|screen|page)$/g;

/**
 * The small words of a phrase in Hinglish, wherever one stands after another word: "of" (ka, ki, ke)
 * and "is" (hai). Only a screen is looked for without them: a customer or a village is searched for by
 * what was typed, so a name that holds or is one of them is found as before.
 */
const JOINING = / (?:ka|ki|ke|hai)(?= |$)/g;

/** The `pageMatch()` of a page one of whose everyday words is the typed text. */
const SAID = 3;

/** The last `pageMatch()` of a page whose name, or a word of it, starts with the typed text. */
export const NAMED = 2;

/**
 * What the box holds once something is typed, best first, so the first entry is what Enter opens:
 * the pages and actions whose name, or a word of it, starts with the text; then the records found,
 * people before what has a number unless a number answers better; then the other pages and actions the
 * text finds. When the text is a page's own everyday word ("rate", "bank") and the records found are
 * only spelt like it, those pages come first. They wait while the search is on its way, so Enter never opens a page that
 * only touches on the text a moment before the customer it names is there. An action's own page is
 * listed once, as the action. Nothing is listed for an empty text: the shell then shows the
 * person's pinned screens and their actions.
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
  if (input.query.trim() === '') return [];
  const actionHrefs = new Set<string>(input.actions.map((a) => a.href));
  const pages: PageEntry<S>[] = [
    ...input.nav
      .filter((item) => !actionHrefs.has(item.href))
      .map((item) => ({ kind: 'page' as const, id: item.id, href: item.href, item })),
    ...OWN_SCREENS.map((screen) => ({
      kind: 'own' as const,
      id: screen.id,
      href: screen.href,
      screen,
    })),
    ...actionEntries(input.actions),
  ];
  const ranked = pages
    .flatMap((entry) => {
      const match = pageMatch(input.query, input.nameOf(entry), wordsFor(entry.id));
      return match === undefined ? [] : [{ entry, match }];
    })
    .sort((a, b) => a.match - b.match);
  const of = (named: boolean, action: boolean) =>
    ranked
      .filter((r) => r.match <= NAMED === named && (r.entry.kind === 'action') === action)
      .map((r) => r.entry);
  const top: PaletteSection<S>[] = [
    { id: 'goto', entries: of(true, false) },
    { id: 'actions', entries: of(true, true) },
  ];
  // "Invite" is the action's own word: whichever of the two answers best stands first.
  if (ranked[0]?.entry.kind === 'action' && ranked[0].match <= NAMED) top.reverse();
  const others: PaletteSection<S>[] = [
    { id: 'more', entries: input.searching ? [] : of(false, false) },
    { id: 'moreActions', entries: input.searching ? [] : of(false, true) },
  ];
  const { sections, sure } =
    input.found === undefined
      ? { sections: [], sure: true }
      : foundSections(input.query, input.found);
  const said = ranked.some((r) => r.match === SAID);
  return said && !sure ? [...top, ...others, ...sections] : [...top, ...sections, ...others];
}

/** The actions as entries of the box, in their own order. */
export function actionEntries(
  actions: readonly PaletteAction[],
): Extract<PageEntry, { kind: 'action' }>[] {
  return actions.map((action) => ({ kind: 'action', id: action.id, href: action.href, action }));
}

/** The kinds of record that are a person or a firm; every other kind goes by its number. */
const PEOPLE: ReadonlySet<FoundEntry['kind']> = new Set(['customer', 'vendor', 'person', 'staff']);

/**
 * The records found in their two groups: people first, unless what was typed is a number, or the
 * start of one, and nobody's name. `sure` when a record holds what was typed, and does not only
 * resemble it.
 */
function foundSections(
  query: string,
  found: RecordSearchDto,
): { sections: { id: 'people' | 'records'; entries: FoundEntry[] }[]; sure: boolean } {
  const rows = foundRows(query, found);
  const group = (id: 'people' | 'records') => {
    const own = rows.filter((r) => PEOPLE.has(r.entry.kind) === (id === 'people'));
    return { id, entries: own.map((r) => r.entry), tier: own[0]?.tier ?? 0 };
  };
  const [people, records] = [group('people'), group('records')];
  const typed = query.trim().toLowerCase();
  return {
    sections: records.tier > people.tier ? [records, people] : [people, records],
    sure:
      Math.max(records.tier, people.tier) > 0 ||
      found.customers.some((c) => c.village?.toLowerCase().includes(typed) === true),
  };
}

/**
 * The records found, each opening its own page: customers, quotes, orders, projects, dispatches,
 * purchase orders, vendors, serials, team members and staff, each kind in the search's order, with the
 * records whose name or number is the text first, then those that start with it, those that hold it,
 * and the rest.
 */
export function foundEntries(query: string, found: RecordSearchDto): FoundEntry[] {
  return foundRows(query, found).map((r) => r.entry);
}

function foundRows(query: string, found: RecordSearchDto): { entry: FoundEntry; tier: number }[] {
  const typed = query.trim().toLowerCase();
  const rows: { entry: FoundEntry; tier: number }[] = [];
  const add = (entry: FoundEntry, ...names: (string | null)[]) => {
    rows.push({ entry, tier: Math.max(...names.map((n) => (n === null ? 0 : tierOf(typed, n)))) });
  };
  const addNumbered = (entry: FoundEntry, ...numbers: (string | null)[]) => {
    const tiers = numbers.map((n) => (n === null ? 0 : numberTier(typed, n)));
    rows.push({ entry, tier: Math.max(...tiers) });
  };
  for (const hit of found.customers) {
    const href = customerHref(hit.id, hit.entityId);
    add({ kind: 'customer', id: `customer-${hit.id}`, href, hit }, hit.name);
  }
  for (const hit of found.quotes) {
    const href = quoteHref(hit.entityId, hit.id);
    addNumbered({ kind: 'quote', id: `quote-${hit.id}`, href, hit }, hit.quoteNo);
  }
  for (const hit of found.orders) {
    const href = orderHref(hit.entityId, hit.id);
    addNumbered({ kind: 'order', id: `order-${hit.id}`, href, hit }, hit.soNo);
  }
  for (const hit of found.projects) {
    const href = projectHref(hit.entityId, hit.id);
    addNumbered({ kind: 'project', id: `project-${hit.id}`, href, hit }, hit.projectNo);
  }
  for (const hit of found.dispatches) {
    addNumbered(
      { kind: 'dispatch', id: `dispatch-${hit.id}`, href: dispatchHref(hit.id), hit },
      String(hit.dispatchNo),
      hit.challanNo,
    );
  }
  for (const hit of found.purchaseOrders) {
    const href = `/procurement/orders/${hit.id}` as Route;
    addNumbered({ kind: 'purchaseOrder', id: `purchase-order-${hit.id}`, href, hit }, hit.poNo);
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
  for (const hit of found.staff) {
    add({ kind: 'staff', id: `staff-${hit.id}`, href: staffHref(hit.id), hit }, hit.name);
  }
  return rows.sort((a, b) => b.tier - a.tier);
}

/** The address of a person of the staff: their own page. */
export function staffHref(employeeId: string): Route {
  return `/hr/people/${employeeId}` as Route;
}

/** What people call a record before its number, as `numberText()` of the search takes it. */
const RECORD_WORD =
  /^(?:sales order|purchase order|delivery challan|quotation|quote|order|invoice|bill|project|dispatch|delivery|challan|po|so|q)(?:\s+(?:number|no)\b)?[\s.:#-]+(?=.*\d)/;

/**
 * `tierOf()` for a number, which is the same number whatever its signs, with the record's word before
 * it ("quote 0001") and with no noughts ("order 1").
 */
function numberTier(typed: string, number: string): number {
  const bare = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
  const text = bare(typed.replace(RECORD_WORD, ''));
  if (!/\d/.test(text)) return tierOf(typed, number);
  const own = bare(number);
  if (own === text) return 3;
  const serial = /\d+$/.exec(number)?.[0] ?? '';
  if (own.startsWith(text) || (/^\d+$/.test(text) && Number(serial) === Number(text))) return 2;
  return own.includes(text) ? 1 : 0;
}

/**
 * 3 when a record's name or number is the typed text, 2 when it starts with it or its last part is
 * it, 1 when it holds it, and 0 for one found another way: by a phone number, a village, whose it
 * is, or a spelling close to it.
 */
function tierOf(typed: string, name: string): number {
  const own = name.toLowerCase();
  if (own === typed) return 3;
  if (own.startsWith(typed) || own.endsWith(`/${typed}`)) return 2;
  return own.includes(typed) ? 1 : 0;
}

/** How many lines the box lists, for the sentence read out to screen readers. */
export function listedCount(sections: readonly Pick<PaletteSection, 'entries'>[]): number {
  return sections.reduce((sum, { entries }) => sum + entries.length, 0);
}
