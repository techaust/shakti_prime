import type { Principal } from '@shakti/contracts';
import {
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memoryAuditSink } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { memoryOutboxSink } from '../../src/outbox/sink';
import { leadSearchQuery } from '../../src/queries/crm/search-leads';

afterAll(closeDb);

let caller: Principal;

/**
 * A caller with a lead of their own: for one with none the planner may look for the caller's leads
 * first, find nobody's, and rightly look up no phone at all.
 */
beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_cc', [1]);
  await asPrincipal(caller, (context) =>
    runCommand(
      createLead,
      { context, audit: memoryAuditSink(), outbox: memoryOutboxSink() },
      {
        entityId: 1,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Phone plan', phone: testPhone() },
        account: { type: 'farm' },
      },
    ),
  );
});

/**
 * The scans of the reversed-phone index and the full reads of `contact_phones` that the ⌘K lead
 * search for `q` made, as the given person runs it through the policies. The phones are looked up
 * by `app.lead_search_ids()` inside the search, where a plan of the search does not show them, so
 * the scans are counted instead: Postgres keeps a transaction's counts until it reports them, so a
 * count read twice in one transaction tells what happened in between.
 */
async function phoneScans(
  q: string,
  who: Principal,
): Promise<{ index: number; fullReads: number }> {
  return asPrincipal(who, async (ctx) => {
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
    for (const who of [principalFor('general_manager', [1]), caller]) {
      for (const q of ['4821', '98765 43210', '+91 98765 43210']) {
        const scans = await phoneScans(q, who);
        expect(scans.index, `${who.roleKey} ${q}`).toBeGreaterThan(0);
        expect(scans.fullReads, `${who.roleKey} ${q}`).toBe(0);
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
