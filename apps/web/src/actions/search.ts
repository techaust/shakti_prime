'use server';

import { hasGrant, PaletteSearchInput, type PaletteSearchDto } from '@shakti/contracts';
import {
  executeQuery,
  searchOrdersWithoutPrices,
  searchLeads,
  searchPeople,
  searchQuotes,
  searchSalesOrders,
  searchSerials,
  seesOrdersWithoutPrices,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/** Hits of each kind the palette shows: a short list the eye takes in, not a page. */
const HITS_PER_KIND = 8;

/**
 * The ⌘K palette's search (docs/08-design-system.md §6): the leads, the quotes and orders by number, the serials
 * by their last characters (H4) and, for a user
 * administrator, the team members that match the typed text, in one read. A kind the caller may not read is skipped,
 * not refused, so a person who cannot see team members still finds their leads.
 */
export async function searchPalette(rawInput: unknown): Promise<ActionResult<PaletteSearchDto>> {
  return toResult('searchPalette', async () => {
    const principal = await signedIn();
    const { q } = parseInput(PaletteSearchInput, rawInput);
    const { requestId } = await requestMeta();
    const grants = principal.permissions;
    return executeQuery(
      principal,
      { requestId },
      async (context) => ({
        leads: hasGrant(grants, 'crm.lead.read', 'own')
          ? await searchLeads(context, { q, limit: HITS_PER_KIND })
          : [],
        // Quotes by number (RPT-03), read with their leads.
        quotes: hasGrant(grants, 'crm.lead.read', 'own')
          ? await searchQuotes(context, { q, limit: HITS_PER_KIND })
          : [],
        // Orders by number (RPT-03), read with their leads or, for a dealer's, the dealer; whoever
        // sends the goods and reads no lead finds every one, without its prices.
        orders: seesOrdersWithoutPrices(principal)
          ? await searchOrdersWithoutPrices(context, { q, limit: HITS_PER_KIND })
          : hasGrant(grants, 'crm.lead.read', 'own') || hasGrant(grants, 'crm.account.read', 'own')
            ? await searchSalesOrders(context, { q, limit: HITS_PER_KIND })
            : [],
        // H4: serials by their last characters (RPT-03), for whoever opens the serial page.
        serials: hasGrant(grants, 'inventory.stock.read', 'entity')
          ? await searchSerials(context, { q, limit: HITS_PER_KIND })
          : [],
        people: hasGrant(grants, 'admin.users.write', 'all')
          ? await searchPeople(context, { q, limit: HITS_PER_KIND })
          : [],
      }),
      { name: 'searchPalette' },
    );
  });
}
