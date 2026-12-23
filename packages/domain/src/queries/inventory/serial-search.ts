import { SearchSerialsInput, SerialSearchHitDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/**
 * Serials in ⌘K (H4, PRD RPT-03, brief point 6): the serials of the request's companies whose
 * number ends with the typed text, so a whole serial finds itself and its last four characters
 * find it too. For whoever opens a serial's page (`inventory.stock.read` for a company); row
 * security decides the rows, H3's blind count included, so a counter finds no serial a live
 * count hides from them. An exact match first, then by number. A hit carries the serial, its
 * item and its state, never its customer, site or cost. No index serves the match: under row
 * security only leakproof conditions reach an index, and `lower()` and `reverse()` are not, so
 * the company's serials are read by `serials_entity_item_idx` and filtered (point 8's plans).
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The typed text reversed, lower-cased and with `%`, `_` and `\` escaped, as a prefix pattern. */
export function serialTailPattern(q: string): string {
  // By code point, as Postgres's reverse() reads the number; a serial is plain letters and digits.
  const reversed = Array.from(q.trim().toLowerCase()).reverse().join('');
  return `${reversed.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function searchSerials(ctx: Ctx, rawInput: unknown): Promise<SerialSearchHitDto[]> {
  const input = parseQueryInput(SearchSerialsInput, rawInput, 'inventory.serial.search');
  const rows = (await ctx.tx.execute(serialSearchQuery(ctx, input))) as unknown as Record<
    string,
    unknown
  >[];
  return rows.map((r) => SerialSearchHitDto.parse(r));
}

/** The query `searchSerials` runs, its columns named as the hit's. Checks the permission. */
export function serialSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  return sql`
    select s.id, s.entity_id as "entityId", s.serial_no as "serialNo", i.sku,
           i.name as "itemName", s.state
      from serials s join items i on i.id = s.item_id
     where s.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
       and reverse(lower(s.serial_no)) like ${serialTailPattern(input.q)}
     order by lower(s.serial_no) = ${input.q.toLowerCase()} desc, s.serial_no, s.id
     limit ${input.limit}`;
}
