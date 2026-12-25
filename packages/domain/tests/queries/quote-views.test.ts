import { newId, QUOTE_VIEWS, type Principal, type QuoteView } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { homeSlas } from '../../src/queries/home/home';
import { listQuoteView } from '../../src/queries/sales/quote-views';

// The views of /quotes. The rows are inserted as they stand, at a moment far ahead, so no other
// file's quote runs out near it; they are named by the fy they carry.
const FY = '2096-97';
const NOW = new Date('2096-11-10T06:00:00Z');
const LIST = newId();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const ids: Record<string, string> = {};
let maker: Principal;
let lead: Principal;
let teams: Record<'one' | 'two', string>;

interface Made {
  name: string;
  who: Principal;
  entityId?: number;
  teamId: string;
  state: string;
  /** Milliseconds from now to the end of its validity. */
  lapses: number;
  lead?: { id?: string; state?: string; archived?: boolean };
  customer?: string;
  /** Who looks after the customer, when it is not who has the lead. */
  customerOf?: string;
  lines?: string[];
  madeDaysAgo?: number;
}

async function quote(made: Made): Promise<string> {
  const { name, who, entityId = 1, state } = made;
  const id = newId();
  const leadId = made.lead?.id ?? newId();
  const at = new Date(NOW.getTime() - (made.madeDaysAgo ?? 20) * DAY);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      let [found] = await tx<{ account: string }[]>`
        select account_id as account from opportunities where id = ${leadId}`;
      if (!found) {
        found = { account: newId() };
        await tx`insert into accounts (id, type, name, created_by)
          values (${found.account}, 'farm', ${made.customer ?? 'Quote views customer'}, ${who.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${found.account}, ${entityId}, ${made.customerOf ?? who.id}, ${made.teamId}, ${who.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                   state, archived_at, created_by)
          select ${leadId}, ${entityId}, ${found.account}, p.id,
                 (select s.id from pipeline_stages s where s.pipeline_id = p.id order by s.position limit 1),
                 ${who.id}, ${made.teamId}, ${made.lead?.state ?? 'open'},
                 ${made.lead?.archived === true ? at : null}, ${who.id}
            from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
      }
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id,
                 scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via, withdrawn_reason,
                 sent_at, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        values (${id}, ${entityId}, ${`VIEWS/Q/${name}`}, ${FY}, ${leadId}, ${found.account}, ${tierId('retail')},
                ${LIST}, 'none', '08', 'intra', ${new Date(NOW.getTime() + made.lapses)}, ${state},
                ${state === 'accepted' ? 'whatsapp_reply' : null}, ${state === 'withdrawn' ? 'Not wanted' : null},
                ${state === 'draft' ? null : at}, 0, 0, 0, 0, 0, 0, 0, ${who.id}, ${at})`;
      for (const [n, description] of (made.lines ?? []).entries()) {
        await tx`insert into quote_lines (id, entity_id, quote_id, position, item_id, sku, description, unit, qty,
                   unit_price, taxable_value, cgst, sgst, igst, tax_rate_id, tax_rate_pct, line_total)
          values (${newId()}, ${entityId}, ${id}, ${n + 1}, ${newId()}, 'SKU', ${description}, 'nos', 1, 0, 0, 0, 0, 0, ${newId()}, 0, 0)`;
      }
    }),
  );
  ids[name] = id;
  return leadId;
}

const removeRows = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from quote_lines where quote_id in (select id from quotes where fy = ${FY})`;
      await tx`delete from quotes where fy = ${FY}`;
    }),
  );

beforeAll(async () => {
  await removeRows();
  teams = {
    one: await createTestTeam(1, 'quote views team 1'),
    two: await createTestTeam(2, 'quote views team 2'),
  };
  maker = await createTestPrincipal('tele_caller_lc', [1], { teamId: teams.one });
  lead = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: teams.one },
      { entityId: 2, teamId: teams.two },
    ],
  });
  const mine = { who: maker, teamId: teams.one };
  await quote({
    ...mine,
    name: 'draftLapsing',
    state: 'draft',
    lapses: 5 * HOUR,
    lines: ['Pump set', 'Cable', 'Pipe'],
  });
  await quote({ ...mine, name: 'sentLapsing', state: 'sent', lapses: DAY, lines: ['One pump'] });
  await quote({ ...mine, name: 'sentLater', state: 'sent', lapses: DAY + 1000 });
  await quote({ ...mine, name: 'draftLater', state: 'draft', lapses: 9 * DAY });
  await quote({ ...mine, name: 'ranOut', state: 'sent', lapses: -1000 });
  await quote({ ...mine, name: 'ranOutMarked', state: 'expired', lapses: -15 * DAY });
  await quote({ ...mine, name: 'ranOutLongAgo', state: 'expired', lapses: -15 * DAY - 1000 });
  const requoted = await quote({ ...mine, name: 'ranOutRequoted', state: 'sent', lapses: -DAY });
  await quote({
    ...mine,
    name: 'newer',
    state: 'withdrawn',
    lapses: 9 * DAY,
    lead: { id: requoted },
    madeDaysAgo: 1,
  });
  await quote({
    ...mine,
    name: 'ranOutLost',
    state: 'sent',
    lapses: -DAY,
    lead: { state: 'lost' },
  });
  await quote({
    ...mine,
    name: 'ranOutArchived',
    state: 'sent',
    lapses: -DAY,
    lead: { archived: true },
  });
  // The lead was put away and the customer is a colleague's: the maker reads the customer no more.
  await quote({
    ...mine,
    name: 'customerGone',
    state: 'sent',
    lapses: 5 * DAY,
    lead: { archived: true },
    customerOf: lead.id,
  });
  await quote({ ...mine, name: 'accepted', state: 'accepted', lapses: 3 * HOUR });
  await quote({ ...mine, name: 'replaced', state: 'superseded', lapses: 3 * HOUR });
  const other = await createTestTeam(1, 'quote views other team');
  await quote({
    name: 'colleague',
    who: await createTestPrincipal('tele_caller_lc', [1], { teamId: other }),
    teamId: other,
    state: 'sent',
    lapses: 2 * HOUR,
    customer: 'Quote views Bhanwarlal',
  });
  await quote({
    name: 'second',
    who: await createTestPrincipal('tele_caller_lc', [2], { teamId: teams.two }),
    entityId: 2,
    teamId: teams.two,
    state: 'draft',
    lapses: HOUR,
    customer: 'Quote views Bhanwari 100%',
  });
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

/** Every page of a view by this file's names, and the counts that came with the first. */
async function view(who: Principal, name: QuoteView, options: object = {}) {
  const read = (cursor?: string) =>
    listQuoteView(
      who,
      (scope, fn) => withRequestContext(who, scope, fn),
      { view: name, limit: 100, ...options, ...(cursor === undefined ? {} : { cursor }) },
      NOW,
    );
  const first = await read();
  const rows = [...first.items];
  let cursor = first.nextCursor;
  while (cursor !== null) {
    const next = await read(cursor);
    expect(next.counts).toBeNull();
    rows.push(...next.items);
    cursor = next.nextCursor;
  }
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  return {
    rows,
    counts: first.counts,
    capped: first.searchCapped,
    names: rows.flatMap((r) => Object.keys(ids).filter((n) => ids[n] === r.id)),
  };
}

const FOLLOW_UP = ['ranOutMarked', 'ranOut', 'draftLapsing', 'sentLapsing'];

describe('the views of the quotes list', () => {
  it('hold what needs a follow-up, soonest to run out first, and each state on its own', async () => {
    expect((await view(maker, 'follow_up')).names).toEqual(FOLLOW_UP);
    expect((await view(maker, 'not_sent')).names).toEqual(['draftLapsing', 'draftLater']);
    expect((await view(maker, 'waiting')).names).toEqual(['sentLapsing', 'sentLater']);
    expect((await view(maker, 'accepted')).names).toEqual(['accepted']);
    const all = await view(maker, 'all');
    // The one made last comes first.
    expect(all.names[0]).toBe('newer');
    expect(all.names).toHaveLength(13);
    expect(all.rows.find((r) => r.id === ids.ranOut)?.state).toBe('expired');
  });

  it('count as many as they list, for each reader over what they read', async () => {
    const readers: [Principal, string[], number][] = [
      [maker, FOLLOW_UP, 1],
      [lead, ['ranOutMarked', 'ranOut', 'second', 'draftLapsing', 'sentLapsing'], 2],
      [
        await createTestPrincipal('executive'),
        ['ranOutMarked', 'ranOut', 'second', 'colleague', 'draftLapsing', 'sentLapsing'],
        2,
      ],
      [
        await createTestPrincipal('general_manager', [1]),
        ['ranOutMarked', 'ranOut', 'colleague', 'draftLapsing', 'sentLapsing'],
        1,
      ],
      // A store manager reads their own customers' quotes alone, and has none here.
      [await createTestPrincipal('store_manager', [1]), [], 1],
    ];
    for (const [who, followUp, limit] of readers) {
      expect((await view(who, 'follow_up', { limit })).names).toEqual(followUp);
      for (const name of QUOTE_VIEWS) {
        const page = await view(who, name);
        expect(page.counts?.[name]).toBe(page.rows.length);
        expect(page.counts).toEqual((await view(who, 'follow_up')).counts);
      }
    }
  });

  it('count for the first kind of follow-up what Home counts as lapsing', async () => {
    const gm = await createTestPrincipal('general_manager', [1, 2]);
    const lapsing = (await view(gm, 'follow_up')).rows.filter((r) => r.state !== 'expired');
    const home = await withRequestContext(gm, {}, (ctx) => homeSlas(ctx, NOW));
    for (const entityId of [1, 2]) {
      const here = lapsing.filter((r) => r.entityId === entityId).length;
      expect(here).toBeGreaterThan(0);
      expect(home.find((h) => h.entityId === entityId)?.quotesLapsing?.count).toBe(here);
    }
  });

  it('say what a quote is for from its own lines, and who made it', async () => {
    const { rows } = await view(maker, 'not_sent');
    const [first, second] = rows;
    expect(first).toMatchObject({ firstItem: 'Pump set', moreItems: 2, sentAt: null });
    expect(first?.madeByName).toEqual(expect.any(String));
    expect(second).toMatchObject({ firstItem: null, moreItems: 0 });
    const [sent] = (await view(maker, 'waiting')).rows;
    expect(sent).toMatchObject({ firstItem: 'One pump', moreItems: 0 });
    expect(sent?.sentAt).toEqual(expect.any(String));
  });

  it('are searched by the customer’s name or the number, with the counts of what was found', async () => {
    const exec = await createTestPrincipal('executive');
    const named = await view(exec, 'follow_up', { q: 'bhanwar' });
    expect(named.names).toEqual(['second', 'colleague']);
    expect(named.counts).toMatchObject({ follow_up: 2, not_sent: 1, waiting: 1, all: 2 });
    expect(named.capped).toBe(false);
    expect((await view(exec, 'all', { q: 'views/q/ranOutM' })).names).toEqual(['ranOutMarked']);
    // The wildcards of a pattern are letters like any other.
    expect((await view(exec, 'all', { q: '100%' })).names).toEqual(['second']);
    expect((await view(exec, 'all', { q: 'r_nOutM' })).names).toEqual([]);
    // Whoever may not read the quote does not find it.
    expect((await view(maker, 'all', { q: 'bhanwar' })).names).toEqual([]);
    expect((await view(maker, 'all', { q: 'views/q/colleague' })).names).toEqual([]);
  });

  it('keep to one maker, one company and the other order when asked', async () => {
    const exec = await createTestPrincipal('executive');
    expect((await view(exec, 'follow_up', { madeBy: maker.id })).names).toEqual(FOLLOW_UP);
    expect((await view(exec, 'follow_up', { entityId: 2 })).names).toEqual(['second']);
    expect((await view(lead, 'follow_up', { entityId: 2 })).names).toEqual(['second']);
    const newest = await view(maker, 'follow_up', { order: 'newest', limit: 2 });
    expect([...newest.names].sort()).toEqual([...FOLLOW_UP].sort());
    const made = newest.rows.map((r) => r.createdAt);
    expect(made).toEqual([...made].sort().reverse());
  });

  it('refuse a company outside the request, a cursor of the other order, and who reads no leads', async () => {
    await expect(view(maker, 'all', { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    const first = await listQuoteView(
      maker,
      (scope, fn) => withRequestContext(maker, scope, fn),
      { limit: 1 },
      NOW,
    );
    await expect(
      view(maker, 'follow_up', { order: 'newest', cursor: first.nextCursor }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    for (const role of ['inventory_manager', 'hr_admin'] as const) {
      const who = await createTestPrincipal(role, [1]);
      await expect(view(who, 'all'), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      view(await createTestVoicePrincipal('executive', [1]), 'all'),
    ).rejects.toMatchObject({ details: { reason: 'people_only' } });
  });
});
