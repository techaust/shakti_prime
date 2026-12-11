import {
  CHIEF_CHECK_KEYS,
  CHIEF_NARRATIVE_CHECKS,
  hasGrant,
  newId,
  type ChiefCheckDto,
  type ChiefCheckKey,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHECK_GRANTS, cashWindow, mayRunCheck, runChiefChecks } from '../../src/ai/chief/checks';
import { readChiefFacts } from '../../src/ai/chief/facts';
import { offerableName } from '../../src/ai/chief/filter';
import { agentPrincipal } from '../../src/ai/runtime';
import { listLeads } from '../../src/queries/crm/list-leads';
import { receivedBetweenSql } from '../../src/queries/home/home';
import { listReconQueue } from '../../src/queries/finance/reconciliation';
import { listLapsingDispatches } from '../../src/queries/inventory/dispatch';
import { listQuotes } from '../../src/queries/sales/list-quotes';
import { listSalesOrders } from '../../src/queries/sales/list-orders';
import { QUOTE_EXPIRY_NOTICE_MS } from '../../src/notifications/push-plan';
import {
  REPORT_ROLES,
  removeReportData,
  seedReportData,
  type ReportData,
} from '../fixtures/report-data';

// The Chief of Staff's checks (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 2): each check's
// count equals its list for the same viewer and company, for each role of the report fixture and
// for the Chief; a check the principal's grants do not cover is absent, never zero; the Chief's
// facts never hold the two checks of `finance.read`, nor a money key. Company 4, where other suites
// leave rows, so each comparison reads the check and its list in one go, after this file has made
// one item of each kind.

const E = 4;
const NOW = new Date();
let data: ReportData;
const madeDispatches: string[] = [];
const madePayments: string[] = [];
let unownedLead = '';

type Ctx = Parameters<typeof runChiefChecks>[0];
const as = <T>(who: Principal, read: (ctx: Ctx) => Promise<T>) =>
  asPrincipal(who, (context) => read(context));

/** Every page of a keyset list, its items together. */
async function everyPage<T>(
  page: (cursor: string | undefined) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 500; i += 1) {
    const p = await page(cursor);
    out.push(...p.items);
    if (p.nextCursor === null) return out;
    cursor = p.nextCursor;
  }
  throw new Error('too many pages');
}

/** What each check's own list counts for the viewer in the company. */
async function listCount(who: Principal, check: ChiefCheckKey): Promise<number | undefined> {
  return as(who, async (c) => {
    switch (check) {
      case 'leads_unassigned': {
        const items = await everyPage((cursor) => listLeads(c, { cursor, limit: 200 }));
        return items.filter((l) => l.entityId === E && l.ownerId === null && l.state === 'open')
          .length;
      }
      case 'quotes_expiring': {
        const until = NOW.getTime() + QUOTE_EXPIRY_NOTICE_MS;
        const items = await everyPage((cursor) =>
          listQuotes(c, { entityId: E, limit: 100, ...(cursor ? { cursor } : {}) }, NOW),
        );
        return items.filter((q) => {
          const at = Date.parse(q.validUntil);
          return (q.state === 'draft' || q.state === 'sent') && at > NOW.getTime() && at <= until;
        }).length;
      }
      case 'orders_credit_held': {
        const items = await everyPage((cursor) =>
          listSalesOrders(c, { entityId: E, limit: 100, ...(cursor ? { cursor } : {}) }),
        );
        return items.filter((o) => o.creditHeld).length;
      }
      case 'eway_lapsing':
        return (await listLapsingDispatches(c, { entityId: E }, NOW)).length;
      case 'vouchers_waiting': {
        // The queue's list opens only with `finance.recon.write`; a viewer without it (the General
        // Manager) has the count alone, as RP1a's figure gives it, and no list to compare.
        if (!hasGrant(who.permissions, 'finance.recon.write', 'entity')) return undefined;
        const items = await everyPage((cursor) =>
          listReconQueue(c, { entityId: E, limit: 100, ...(cursor ? { cursor } : {}) }),
        );
        return items.length;
      }
      case 'cash_received':
        return undefined;
    }
  });
}

beforeAll(async () => {
  data = await seedReportData(E);
  const [first, , , fourth] = data.leads;
  const [quote] = data.quotes;
  const [order] = data.orders;
  if (first === undefined || fourth === undefined || quote === undefined || order === undefined) {
    throw new Error('the report fixture is short');
  }
  unownedLead = fourth.id;
  const by = data.people.executive.id;
  const dispatch = newId();
  madeDispatches.push(dispatch);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // A lead nobody owns, a quote lapsing within the notice's window, an order held for credit
      // and a dispatch on the road whose e-way bill lapses within the warning hours.
      await tx`update opportunities set owner_id = null, state = 'open' where id = ${unownedLead}`;
      await tx`update quotes set state = 'sent', accepted_via = null, signed_file_id = null,
                       valid_until = ${new Date(NOW.getTime() + 3_600_000)}
                where id = ${quote}`;
      await tx`update sales_orders set state = 'draft', confirmed_at = null, confirmed_by = null,
                       credit_held_at = ${new Date(NOW.getTime() - 86_400_000)},
                       credit_hold_reason = 'credit_limit_exceeded', credit_hold_json = '{}'::jsonb
                where id = ${order}`;
      await tx`select pg_advisory_xact_lock(hashtext('app.dispatch_no'), ${E})`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                       state, state_changed_at, consignment_value, departed_at,
                                       created_by, updated_by)
        values (${dispatch}, ${E},
                (select coalesce(max(x.dispatch_no), 0) + 1 from dispatches x where x.entity_id = ${E}),
                'delivery', ${order}, ${data.hub.id}, 'in_transit', ${NOW}, 1000, ${NOW}, ${by}, ${by})`;
      // A receipt three days ago in India, inside the cash check's seven days.
      const payment = newId();
      madePayments.push(payment);
      await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id, tally_voucher_id,
                                     reconciliation_link_id, source, amount, paid_on, created_by)
        values (${payment}, ${E}, ${first.accountId}, ${order}, ${newId()}, ${newId()}, ${newId()},
                'tally_receipt', 700, ${cashWindow(NOW).from}::date + 4, ${by})`;
      await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until,
                                       vehicle_no, linked_ref_type, linked_ref, recorded_by)
        values (${newId()}, ${E}, ${dispatch}, ${'2'.repeat(12)}, ${new Date(NOW.getTime() - 86_400_000)},
                ${new Date(NOW.getTime() + 3_600_000)}, 'RJ14AB1234', 'challan', 'CHIEF-1', ${by})`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from payments where id = any(${madePayments}::uuid[])`;
      await tx`delete from eway_bills where dispatch_id = any(${madeDispatches}::uuid[])`;
      await tx`delete from dispatches where id = any(${madeDispatches}::uuid[])`;
    }),
  );
  await removeReportData(data);
  await closeDb();
});

describe('runChiefChecks', () => {
  const viewers = () => [
    ...REPORT_ROLES.map((role) => [role, data.people[role]] as const),
    ['agent:chief', agentPrincipal('agent:chief', E)] as const,
  ];

  it('counts what each check’s own list shows, for each role and the Chief', async () => {
    for (const [role, who] of viewers()) {
      const checks = await as(who, (c) => runChiefChecks(c, NOW));
      for (const check of CHIEF_CHECK_KEYS) {
        const found = checks.find((x) => x.check === check);
        // A check the grants do not cover is absent, never zero.
        expect({ role, check, present: found !== undefined }).toEqual({
          role,
          check,
          present: mayRunCheck(who, check),
        });
        if (found === undefined) continue;
        const listed = await listCount(who, check);
        if (listed !== undefined) {
          expect({ role, check, count: found.count }).toEqual({ role, check, count: listed });
        }
      }
    }
  });

  it('finds what this file made, for the Executive', async () => {
    const checks = await as(data.people.executive, (c) => runChiefChecks(c, NOW));
    const of = (k: ChiefCheckKey): ChiefCheckDto => {
      const found = checks.find((x) => x.check === k);
      if (found === undefined) throw new Error(`no ${k} check`);
      return found;
    };
    for (const k of [
      'leads_unassigned',
      'quotes_expiring',
      'orders_credit_held',
      'eway_lapsing',
    ] as const) {
      expect(of(k).count).toBeGreaterThanOrEqual(1);
      expect(of(k).at).not.toBeNull();
    }
    // A held order has no limit: a count and an age, never late.
    expect(of('orders_credit_held')).toMatchObject({ limitSet: false, pastLimit: null });
    expect(of('vouchers_waiting')).toMatchObject({ limitSet: false, pastLimit: null });
    // A lapsing quote or e-way bill names when the first lapses.
    expect(of('quotes_expiring').time).toBe('until');
    expect(of('eway_lapsing').time).toBe('until');
    // No cash floor is set until the client gives one: the figure, and never past it.
    expect(of('cash_received')).toMatchObject({ limitSet: false, pastLimit: null, floor: null });
  });

  it('leaves out the checks a role’s grants do not cover', async () => {
    const store = await as(data.people.store_manager, (c) => runChiefChecks(c, NOW));
    expect(store.map((c) => c.check)).toEqual(['eway_lapsing']);
    const lead = await as(data.people.sales_team_lead, (c) => runChiefChecks(c, NOW));
    expect(lead.map((c) => c.check)).toEqual([]);
    const people = await as(data.people.hr_admin, (c) => runChiefChecks(c, NOW));
    expect(people).toEqual([]);
    for (const [check, grants] of Object.entries(CHECK_GRANTS)) {
      expect({ check, grants: grants.length > 0 }).toEqual({ check, grants: true });
    }
  });

  it('reads the cash over the seven whole days before today in India', () => {
    const { from, to } = cashWindow(new Date('2026-12-03T03:00:00Z'));
    expect({ from, to }).toEqual({ from: '2026-11-26', to: '2026-12-03' });
    // Just before midnight in India it is still the same day.
    expect(cashWindow(new Date('2026-12-03T18:29:00Z')).to).toBe('2026-12-03');
    expect(cashWindow(new Date('2026-12-03T18:31:00Z')).to).toBe('2026-12-04');
  });
});

describe('the cash figure', () => {
  it('is read under the viewer as the card renders, never by the Chief', async () => {
    // The Executive, who holds finance.read, has the figure, this file's receipt in it.
    const [exec] = await as(data.people.executive, (c) =>
      runChiefChecks(c, NOW, ['cash_received']),
    );
    expect(exec?.check).toBe('cash_received');
    expect(Number(exec?.received ?? '0')).toBeGreaterThanOrEqual(700);
    // The Chief holds no finance.read: the check is absent, and the payments behind it are not
    // even readable to it under the policies.
    const chief = agentPrincipal('agent:chief', E);
    expect(await as(chief, (c) => runChiefChecks(c, NOW, ['cash_received']))).toEqual([]);
    const seen = await as(chief, async ({ tx }) => {
      const { from, to } = cashWindow(NOW);
      return tx.execute(receivedBetweenSql([E], from, to));
    });
    expect(seen.length).toBe(0);
  });
});

describe('the Chief’s facts', () => {
  it('hold only the checks of the narrative, under the Chief’s own grants', async () => {
    const chief = agentPrincipal('agent:chief', E);
    expect(mayRunCheck(chief, 'vouchers_waiting')).toBe(false);
    expect(mayRunCheck(chief, 'cash_received')).toBe(false);
    const facts = await as(chief, (c) => readChiefFacts(c, { entityId: E, now: NOW }));
    expect(facts.checks.map((c) => c.check)).toEqual([...CHIEF_NARRATIVE_CHECKS]);
    // Counts equal the Executive's own checks for the same company.
    const exec = await as(data.people.executive, (c) => runChiefChecks(c, NOW));
    for (const f of facts.checks) {
      expect(f.count).toBe(exec.find((x) => x.check === f.check)?.count);
    }
  });

  it('carry no money key or value, and no customer’s name', async () => {
    const chief = agentPrincipal('agent:chief', E);
    const facts = await as(chief, (c) => readChiefFacts(c, { entityId: E, now: NOW }));
    const keys: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v !== null && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          keys.push(k);
          walk(x);
        }
      }
    };
    walk(facts);
    for (const key of keys) {
      expect(key).not.toMatch(/amount|cost|margin|rate|price|received|floor|cash|total/i);
    }
    const text = JSON.stringify(facts);
    expect(text).not.toContain('Report customer');
    expect(text).not.toMatch(/₹|\d+\.\d{2}/);
    // The people named are staff, by display names the model may read, at most three a check.
    for (const f of facts.checks) {
      expect(f.people.length).toBeLessThanOrEqual(3);
      for (const p of f.people) expect(offerableName(p.name)).toBe(true);
    }
  });
});
