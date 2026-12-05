// The ⌘K palette's groups (docs/08-design-system.md §6, Command palette): Go to, Search and Actions. What each
// group holds is decided here from the caller's grants and the search's answer; the shell only
// adds the words and the icons.

import type {
  LeadSearchHitDto,
  OrderSearchHitDto,
  PaletteSearchDto,
  PermissionGrant,
  PersonSearchHitDto,
  QuoteSearchHitDto,
  SerialSearchHitDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import type en from '../../messages/en.json';
import { SEARCH_MIN_CHARS } from './contract-values';
import { boardHref } from './lead-board';
import { orderHref } from './orders';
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

/** The text to search for, or undefined while fewer than two characters are typed. */
export function searchText(query: string): string | undefined {
  const text = query.trim();
  return text.length >= SEARCH_MIN_CHARS ? text : undefined;
}

/** The address a lead found opens: the leads board of its company and pipeline, at its status. */
export function leadHref(hit: Pick<LeadSearchHitDto, 'entityId' | 'pipelineKey' | 'state'>) {
  return boardHref({ entityId: hit.entityId, pipelineKey: hit.pipelineKey, show: hit.state });
}

/** The address a serial found opens: its page, in the company that holds it (H4). */
export function serialHref(entityId: number, serialId: string): Route {
  return `/inventory/serials/${serialId}?company=${String(entityId)}` as Route;
}

/** A screen Go to lists: a menu entry, as `nav.ts` holds it or as the shell receives it. */
export interface PaletteScreen {
  id: string;
  href: Route;
}

export type PaletteEntry<S extends PaletteScreen = PaletteScreen> =
  | { kind: 'page'; id: string; href: Route; item: S }
  | { kind: 'lead'; id: string; href: Route; hit: LeadSearchHitDto }
  | { kind: 'quote'; id: string; href: Route; hit: QuoteSearchHitDto }
  | { kind: 'order'; id: string; href: Route; hit: OrderSearchHitDto }
  | { kind: 'serial'; id: string; href: Route; hit: SerialSearchHitDto }
  | { kind: 'person'; id: string; href: Route; hit: PersonSearchHitDto }
  | { kind: 'action'; id: string; href: Route; action: PaletteAction };

export interface PaletteSection<S extends PaletteScreen = PaletteScreen> {
  id: 'goto' | 'search' | 'actions';
  entries: PaletteEntry<S>[];
  /** The search's own matches: shown as found, not filtered again by the palette. */
  prefiltered: boolean;
}

/**
 * The palette's sections in docs/08-design-system.md order. Go to lists the screens the caller may open, less
 * any screen an action already opens (New lead is an action, not a second page entry). Search
 * holds the leads, the quotes, the orders, the serials and then the team members found, and is left out when
 * nothing was searched.
 */
export function paletteSections<S extends PaletteScreen>(input: {
  nav: readonly S[];
  actions: readonly PaletteAction[];
  found: PaletteSearchDto | undefined;
}): PaletteSection<S>[] {
  const actionHrefs = new Set<string>(input.actions.map((a) => a.href));
  const sections: PaletteSection<S>[] = [
    {
      id: 'goto',
      prefiltered: false,
      entries: input.nav
        .filter((item) => !actionHrefs.has(item.href))
        .map((item) => ({ kind: 'page', id: item.id, href: item.href, item })),
    },
  ];
  if (input.found !== undefined) {
    sections.push({
      id: 'search',
      prefiltered: true,
      entries: [
        ...input.found.leads.map((hit): PaletteEntry<S> => ({
          kind: 'lead',
          id: `lead-${hit.id}`,
          href: leadHref(hit),
          hit,
        })),
        ...input.found.quotes.map((hit): PaletteEntry<S> => ({
          kind: 'quote',
          id: `quote-${hit.id}`,
          href: quoteHref(hit.entityId, hit.id),
          hit,
        })),
        ...input.found.orders.map((hit): PaletteEntry<S> => ({
          kind: 'order',
          id: `order-${hit.id}`,
          href: orderHref(hit.entityId, hit.id),
          hit,
        })),
        // H4: serials by their last characters, each opening its page.
        ...input.found.serials.map((hit): PaletteEntry<S> => ({
          kind: 'serial',
          id: `serial-${hit.id}`,
          href: serialHref(hit.entityId, hit.id),
          hit,
        })),
        ...input.found.people.map((hit): PaletteEntry<S> => ({
          kind: 'person',
          id: `person-${hit.id}`,
          href: '/admin/users',
          hit,
        })),
      ],
    });
  }
  sections.push({
    id: 'actions',
    prefiltered: false,
    entries: input.actions.map((action) => ({
      kind: 'action',
      id: action.id,
      href: action.href,
      action,
    })),
  });
  return sections;
}

/** How many records the search found, for the sentence read out to screen readers. */
export function foundCount(found: PaletteSearchDto): number {
  return (
    found.leads.length +
    found.quotes.length +
    found.orders.length +
    found.serials.length +
    found.people.length
  );
}
