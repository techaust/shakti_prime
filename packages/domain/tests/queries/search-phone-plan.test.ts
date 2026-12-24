import { asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { leadSearchQuery } from '../../src/queries/crm/search-leads';

afterAll(closeDb);

type Role = 'general_manager' | 'tele_caller_cc';

/**
 * The scans of the reversed-phone index and the full reads of `contact_phones` that the ⌘K lead
 * search for `q` made, as the given role runs it through the policies. The phones are looked up
 * by `app.lead_search_ids()` inside the search, where a plan of the search does not show them, so
 * the scans are counted instead: Postgres keeps a transaction's counts until it reports them, so a
 * count read twice in one transaction tells what happened in between.
 */
async function phoneScans(q: string, role: Role): Promise<{ index: number; fullReads: number }> {
  return asPrincipal(principalFor(role, [1]), async (ctx) => {
    // The suite's tables are small, where a full read is cheapest; turned off only to show that
    // the index can serve the search. With 100,000 phones the planner picks it unaided.
    await ctx.tx.execute(sql`set local enable_seqscan = off`);
    const counts = async () => {
      const rows = (await ctx.tx.execute(sql`
        select pg_stat_get_xact_numscans('public.contact_phones_e164_reversed_idx'::regclass)::int as index,
               pg_stat_get_xact_numscans('public.contact_phones'::regclass)::int as full_reads`)) as unknown as {
        index: number;
        full_reads: number;
      }[];
      return { index: rows[0]?.index ?? 0, fullReads: rows[0]?.full_reads ?? 0 };
    };
    const before = await counts();
    const { query } = await leadSearchQuery(ctx, { q });
    await query;
    const after = await counts();
    return { index: after.index - before.index, fullReads: after.fullReads - before.fullReads };
  });
}

describe('⌘K search by the last digits of a phone (0051)', () => {
  it('finds the phones through the index on the reversed number, under the policies', async () => {
    for (const role of ['general_manager', 'tele_caller_cc'] as const) {
      // A caller with no lead is answered without the phones once a name holds the digits, and the
      // fixtures put six random ones in theirs: more than six digits meet no name.
      const short = role === 'general_manager' ? '4821' : '7304821';
      for (const q of [short, '98765 43210', '+91 98765 43210']) {
        const scans = await phoneScans(q, role);
        expect(scans.index, `${role} ${q}`).toBeGreaterThan(0);
        expect(scans.fullReads, `${role} ${q}`).toBe(0);
      }
    }
  });

  it('matches the digits as a prefix of the reversed number, never as a pattern', async () => {
    const { params, sql: text } = await asPrincipal(
      principalFor('general_manager', [1]),
      async (ctx) => (await leadSearchQuery(ctx, { q: '4821' })).query.toSQL(),
    );
    // The lookup is handed the digits written backwards, which it matches with `^@` (starts with)
    // on `contact_phones.e164_reversed` (lead-search-candidates.test.ts); the search itself never
    // matches a phone, so no pattern of the digits meets the number.
    expect(text).toContain('app.lead_search_ids(');
    expect(params).toContain('1284');
    expect(text).not.toMatch(/e164/);
  });
});
