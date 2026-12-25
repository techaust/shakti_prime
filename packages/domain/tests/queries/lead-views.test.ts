import {
  AGENT_PRINCIPAL_IDS,
  LEAD_VIEWS,
  newId,
  type LeadRowDto,
  type LeadView,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  principalFor,
  ROLE_SEED,
  stageId,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { istDayStart } from '../../src/numbering/financial-year';
import { listCallQueue } from '../../src/queries/calls/call-queue';
import { customerScope, type CompanyRead } from '../../src/queries/across-companies';
import { loadLeadPage } from '../../src/queries/crm/lead-page';
import {
  countBoardKindsAcross,
  listBoardLeadsAcross,
  listBoardStageLeadsAcross,
} from '../../src/queries/crm/list-board-leads';
import { listLeadRowsAcross } from '../../src/queries/crm/list-lead-rows';
import { countLeadViewsAcross, leadViewsOf } from '../../src/queries/crm/lead-views';

// The leads list by view (docs/runs/phase7/vs-customers.md, reads R8 and R9): what each view holds
// for a caller, a team lead of one company and of two, and a whole company's reader; that each
// count is what its view lists; and that a row waits for what the lead's own page says. The teams
// are this run's own, since other suites write in the same companies.

const HOUR = 3_600_000;
/** Noon in India today, so a call an hour later is today's and one of tomorrow is not. */
const NOW = new Date(istDayStart(new Date()).getTime() + 12 * HOUR);
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
const FARM = PIPELINE_SEED.find((p) => p.key === 'farmer_pumps')?.id ?? '';
/** The first pipeline of the seed is the farmers'; its stages are numbered from 1. */
const farmStage = (n: number) => stageId(PIPELINE_SEED.findIndex((p) => p.id === FARM) + 1, n);
const tag = testTag(8);
const village = `Viewpur ${tag}`;
const LIMITED = newId();
const campaign = `views-${tag}`;

let team1: string;
let team2: string;
let caller: Principal;
let colleague: Principal;
let abroad: Principal;
let lead1: Principal;
let leadOfTwo: Principal;
const id: Record<string, string> = {};

const rows = (who: Principal, view: LeadView, input: object = {}) =>
  listLeadRowsAcross(
    who,
    (scope, fn) => withRequestContext(who, scope, fn),
    { view, ...input },
    NOW,
  );
const counts = (who: Principal, input: object = {}) =>
  countLeadViewsAcross(who, (scope, fn) => withRequestContext(who, scope, fn), input, NOW);
const names = (items: readonly LeadRowDto[]) =>
  items.map((row) => Object.entries(id).find(([, lead]) => lead === row.id)?.[0] ?? row.id);
const sorted = (list: readonly string[]) => [...list].sort();

/** Every page of a view, two leads at a time. */
async function all(who: Principal, view: LeadView, input: object = {}): Promise<LeadRowDto[]> {
  const out: LeadRowDto[] = [];
  let cursor: string | undefined;
  do {
    const page = await rows(who, view, { limit: 2, cursor, ...input });
    out.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return out;
}

async function leadOf(
  key: string,
  owner: Principal,
  entityId: number,
  change: Record<string, unknown> = {},
): Promise<void> {
  const lead = await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Views ${key} ${tag}`, phone: testPhone() },
        account: { type: 'farm' },
        sourceCode: 'walk_in',
        site: { type: 'borewell', village, pin: '303604' },
      },
    ),
  );
  id[key] = lead.id;
  // Each lead a minute older than the one before, so the order of the enquiries is known.
  const set = {
    created_at: new Date(NOW.getTime() - (100 - Object.keys(id).length) * 60_000),
    ...change,
  };
  await asMigrator((m) => m`update opportunities set ${m(set)} where id = ${lead.id}`);
}

const task = (key: string, kind: string, dueAt: Date) =>
  asMigrator(
    (m) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                kind, due_at, created_by)
             select ${newId()}, o.entity_id, o.id, o.account_id, o.owner_id, o.team_id,
                    ${kind}, ${dueAt}, o.owner_id
               from opportunities o where o.id = ${id[key] ?? ''}`,
  );

beforeAll(async () => {
  team1 = await createTestTeam(1, 'lead views 1');
  team2 = await createTestTeam(2, 'lead views 2');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId: team1 });
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId: team1 });
  abroad = await createTestPrincipal('tele_caller_cc', [2], { teamId: team2 });
  lead1 = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
  leadOfTwo = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: team1 },
      { entityId: 2, teamId: team2 },
    ],
  });
  // A line of business of company 1 with a limit for the first call; no seeded one has any.
  await asMigrator(async (m) => {
    await m`insert into pipelines (id, entity_id, key, name, segment, first_contact_sla_minutes)
            values (${LIMITED}, 1, ${`views_${tag.toLowerCase()}`}, 'Views with a limit', 'farmer_pumps', 60)`;
  });
  const [limitedNew, limitedQualified] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into pipeline_stages (id, entity_id, pipeline_id, key, name, position, kind)
             values (${limitedNew}, 1, ${LIMITED}, 'new', 'New', 1, 'open'),
                    (${limitedQualified}, 1, ${LIMITED}, 'qualified', 'Qualified', 2, 'open')`,
  );

  await leadOf('due', caller, 1);
  await task('due', 'callback', at(-2));
  await leadOf('today', caller, 1);
  await task('today', 'callback', at(3));
  await leadOf('tomorrow', caller, 1);
  await task('tomorrow', 'callback', at(24));
  await leadOf('fresh', caller, 1);
  await leadOf('laterDue', caller, 1, { state: 'nurture' });
  await task('laterDue', 'nurture', at(-1));
  await leadOf('later', caller, 1, { state: 'nurture' });
  await task('later', 'nurture', at(48));
  // An open lead's old nurture call holds nothing up.
  await leadOf('freshWithNurture', caller, 1);
  await task('freshWithNurture', 'nurture', at(-5));
  await leadOf('qualifiedDue', caller, 1, { stage_id: farmStage(3) });
  await task('qualifiedDue', 'callback', at(-3));
  await leadOf('qualified', caller, 1, { stage_id: farmStage(3) });
  await leadOf('won', caller, 1, { state: 'won', stage_id: farmStage(5) });
  await leadOf('lost', caller, 1, { state: 'lost', stage_id: farmStage(6) });
  await leadOf('lateFirst', caller, 1, {
    pipeline_id: LIMITED,
    stage_id: limitedNew,
    created_at: at(-4),
    campaign_json: { utm: { campaign } },
  });
  await leadOf('inTime', caller, 1, {
    pipeline_id: LIMITED,
    stage_id: limitedNew,
    created_at: at(-0.5),
  });
  await leadOf('colleagues', colleague, 1);
  await leadOf('nobody', caller, 1, { owner_id: null });
  await leadOf('abroad', abroad, 2);
  await leadOf('abroadNobody', abroad, 2, { owner_id: null });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    // Leads that nobody has, and a limit, would stand on other suites' screens of the company.
    await m`update opportunities set owner_id = ${caller.id} where id = ${id.nobody ?? null}`;
    await m`update opportunities set owner_id = ${abroad.id} where id = ${id.abroadNobody ?? null}`;
    await m`update pipelines set archived_at = now(), is_active = false,
                                 first_contact_sla_minutes = null where id = ${LIMITED}`;
  });
  await closeDb();
});

const OPEN = [
  'due',
  'today',
  'tomorrow',
  'fresh',
  'freshWithNurture',
  'qualifiedDue',
  'qualified',
  'lateFirst',
  'inTime',
];

describe('the views of a caller', () => {
  it('opens at To call: today’s calls and the leads to call first, the longest wait first', async () => {
    expect(leadViewsOf(caller)).toEqual(['to_call', 'open', 'later', 'closed']);
    expect(names(await all(caller, 'to_call'))).toEqual([
      'lateFirst', // came four hours ago
      'qualifiedDue', // its call was due three hours ago
      'due', // two hours ago
      'fresh', // came 96 minutes ago
      'freshWithNurture', // 93 minutes ago
      'laterDue', // its call was due an hour ago
      'inTime', // came half an hour ago
      'today', // its call is in three hours
    ]);
  });

  it('holds what the caller’s own queue holds today, and the calls due past Qualified', async () => {
    const queue = await asPrincipal(caller, (ctx) => listCallQueue(ctx, { limit: 100 }, NOW));
    const [toCall] = await counts(caller);
    expect(toCall).toEqual({
      view: 'to_call',
      count: queue.counts.now + queue.counts.later + 1,
      more: false,
    });
  });

  it('shows their own leads alone in every view', async () => {
    expect(sorted(names(await all(caller, 'open')))).toEqual(sorted(OPEN));
    expect(sorted(names(await all(caller, 'later')))).toEqual(['later', 'laterDue']);
    expect(sorted(names(await all(caller, 'closed')))).toEqual(['lost', 'won']);
    // The team's views are not refused, and hold nothing that is not theirs.
    expect(names(await all(caller, 'unowned'))).toEqual([]);
    expect(names(await all(colleague, 'open'))).toEqual(['colleagues']);
  });
});

describe('the views of a team', () => {
  it('puts first what needs attention: a late call, a late first call, a lead nobody has', async () => {
    expect(leadViewsOf(lead1)).toEqual(['attention', 'unowned', 'open', 'later', 'closed']);
    expect(names(await all(lead1, 'attention'))).toEqual([
      'lateFirst',
      'qualifiedDue',
      'due',
      'nobody',
      'laterDue',
    ]);
    expect(names(await all(lead1, 'unowned'))).toEqual(['nobody']);
    expect(sorted(names(await all(lead1, 'open')))).toEqual(
      sorted([...OPEN, 'colleagues', 'nobody']),
    );
  });

  it('is read company by company for a lead of two', async () => {
    const seen = names(await all(leadOfTwo, 'open'));
    expect(sorted(seen)).toEqual(
      sorted([...OPEN, 'colleagues', 'nobody', 'abroad', 'abroadNobody']),
    );
    expect(names(await all(leadOfTwo, 'unowned', { entityId: 2 }))).toEqual(['abroadNobody']);
    expect(sorted(names(await all(leadOfTwo, 'attention')))).toEqual(
      sorted(['lateFirst', 'qualifiedDue', 'due', 'nobody', 'laterDue', 'abroadNobody']),
    );
  });

  it('counts in every view what the view lists, also under a filter', async () => {
    for (const who of [caller, colleague, lead1, leadOfTwo, abroad]) {
      for (const filter of [{}, { segment: 'farmer_pumps' }, { ownerId: caller.id }, { q: tag }]) {
        for (const { view, count, more } of await counts(who, filter)) {
          const listed = await all(who, view, { limit: 100, ...filter });
          expect({ view, filter, count, more }).toEqual({
            view,
            filter,
            count: listed.length,
            more: false,
          });
          expect(new Set(listed.map((row) => row.id)).size).toBe(listed.length);
        }
      }
    }
  });
});

describe('the filters', () => {
  it('narrow a view by person, stage, kind of work, source, campaign and words', async () => {
    const of = async (input: object) => names(await all(lead1, 'open', input));
    expect(await of({ ownerId: colleague.id })).toEqual(['colleagues']);
    expect(sorted(await of({ stageKey: 'qualified' }))).toEqual(['qualified', 'qualifiedDue']);
    expect(await of({ segment: 'commercial_epc' })).toEqual([]);
    expect(await of({ campaign })).toEqual(['lateFirst']);
    expect(await of({ campaign: 'another one' })).toEqual([]);
    expect(await of({ q: `Views fresh ${tag}` })).toContain('fresh');
    expect(await of({ q: village, ownerId: colleague.id })).toEqual(['colleagues']);
    const [source] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from lead_sources where code = 'walk_in'`,
    );
    expect(await of({ sourceId: source?.id })).toHaveLength(OPEN.length + 2);
    expect(await of({ sourceId: newId() })).toEqual([]);
  });

  it('keep the order a person asked for, and refuse a cursor of another', async () => {
    const page = await rows(lead1, 'open', { limit: 2 });
    expect(page.nextCursor).not.toBeNull();
    await expect(rows(lead1, 'attention', { cursor: page.nextCursor })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await asMigrator((m) => m`update opportunities set score = 91 where id = ${id.due ?? null}`);
    const byScore = await rows(lead1, 'attention', {
      sort: { column: 'score', direction: 'desc' },
    });
    expect(names(byScore.items)[0]).toBe('due');
  });
});

describe('a row', () => {
  it('waits for what the lead’s own page says, for each who may open it', async () => {
    for (const who of [caller, lead1, leadOfTwo]) {
      for (const view of ['open', 'later', 'closed'] as const) {
        for (const row of await all(who, view, { limit: 50 })) {
          const page = await withRequestContext(who, customerScope(who, row.entityId), (ctx) =>
            loadLeadPage(ctx, { entityId: row.entityId, opportunityId: row.id }, NOW),
          );
          expect({ lead: names([row]), waitsFor: row.waitsFor }).toEqual({
            lead: names([row]),
            waitsFor: page.waitsFor,
          });
          expect([row.stageName, row.segment, row.size, row.phoneLast4]).toEqual([
            page.stageName,
            page.segment,
            page.size,
            page.phoneLast4,
          ]);
        }
      }
    }
  });

  it('says whether the reader may call or give the lead out, and why not', async () => {
    const [nobody] = await all(lead1, 'unowned');
    expect(nobody).toMatchObject({
      owner: null,
      mayGiveOut: true,
      village,
      waitsFor: { kind: 'owner' },
      callBlock: null,
    });
    const own = (await all(caller, 'open')).find((row) => row.id === id.fresh);
    expect(own).toMatchObject({ mayCall: true, mayGiveOut: false, callBlock: null });
    const closed = await all(caller, 'closed');
    expect(closed.map((row) => row.mayCall)).toEqual([false, false]);
    expect(closed.map((row) => row.waitsFor)).toEqual([null, null]);

    // A number on the do-not-disturb list is not offered, and the full number is never in a row.
    const phone = await asMigrator(
      (m) => m<{ id: string; e164: string }[]>`
        update contact_phones p set is_dnd = true
          from account_contacts ac, opportunities o
         where ac.contact_id = p.contact_id and ac.account_id = o.account_id
           and o.id = ${id.fresh ?? ''}
        returning p.id, p.e164`,
    );
    const barred = (await all(caller, 'open')).find((row) => row.id === id.fresh);
    expect(barred?.callBlock).toBe('on_dnd');
    expect(JSON.stringify(barred)).not.toContain(phone[0]?.e164.slice(3));
  });

  it('offers neither Call nor Give out to who reads the leads without the right to them', async () => {
    for (const role of ['accounts', 'project_manager'] as const) {
      const who = await createTestPrincipal(role, [1]);
      const seen = await all(who, 'open', { q: tag, limit: 100 });
      expect(names(seen)).toContain('nobody');
      expect(names(seen)).toContain('fresh');
      expect(seen.map((row) => [row.mayCall, row.mayGiveOut])).toEqual(
        seen.map(() => [false, false]),
      );
    }
    // Who may give leads out is not offered to call one of nobody by that right alone.
    const [nobody] = await all(lead1, 'unowned');
    expect(nobody?.mayGiveOut).toBe(true);
  });

  it('says that the customer asked for no calls, on the list and on the board', async () => {
    await asMigrator(
      (
        m,
      ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at,
                                     withdrawn_at, created_by)
               select ${newId()}, ac.contact_id, 'call', 'service', 'verbal', 'v1',
                      now() - interval '2 days', now() - interval '1 day', ${caller.id}
                 from opportunities o
                 join account_contacts ac on ac.account_id = o.account_id and ac.role = 'owner'
                where o.id = ${id.today ?? ''}`,
    );
    const listed = (await all(caller, 'open')).find((row) => row.id === id.today);
    expect(listed).toMatchObject({ mayCall: true, callBlock: 'consent_withdrawn' });
    const board = await listBoardLeadsAcross(
      caller,
      (scope, fn) => withRequestContext(caller, scope, fn),
      { pipelineKey: 'farmer_pumps' },
      NOW,
    );
    expect(board.items.find((card) => card.id === id.today)?.callBlock).toBe('consent_withdrawn');
  });

  it('offers no call on the list or the board to a number another customer’s record has on the list', async () => {
    const e164 = `+91${testPhone()}`;
    const numberOf = (key: string, onDnd: boolean) =>
      asMigrator(
        (m) => m`update contact_phones p set e164 = ${e164}, is_dnd = ${onDnd}
                   from account_contacts ac, opportunities o
                  where ac.contact_id = p.contact_id and ac.account_id = o.account_id
                    and o.id = ${id[key] ?? ''}`,
      );
    await numberOf('tomorrow', false);
    // The colleague's customer, whom this caller does not see.
    await numberOf('colleagues', false);
    const row = async () => (await all(caller, 'open')).find((r) => r.id === id.tomorrow);
    const card = async () => {
      const board = await listBoardLeadsAcross(
        caller,
        (scope, fn) => withRequestContext(caller, scope, fn),
        { pipelineKey: 'farmer_pumps' },
        NOW,
      );
      return board.items.find((c) => c.id === id.tomorrow);
    };
    expect([(await row())?.callBlock, (await card())?.callBlock]).toEqual([null, null]);
    await numberOf('colleagues', true);
    expect([(await row())?.callBlock, (await card())?.callBlock]).toEqual(['on_dnd', 'on_dnd']);
    // Nothing of the other customer is in the answer.
    const shown = JSON.stringify([await row(), await card()]);
    expect(shown).not.toContain('colleagues');
    expect(shown).not.toContain(e164);
    await numberOf('colleagues', false);
  });
});

describe('the board', () => {
  const read =
    (who: Principal): CompanyRead =>
    (scope, fn) =>
      withRequestContext(who, scope, fn);
  const board = (who: Principal, input: object = {}) =>
    listBoardLeadsAcross(who, read(who), { pipelineKey: 'farmer_pumps', ...input }, NOW);
  const kinds = (who: Principal, input: object = {}) =>
    countBoardKindsAcross(who, read(who), input);
  const BOARD = OPEN.filter((key) => key !== 'lateFirst' && key !== 'inTime');

  it('reads a lead of two companies company by company, and counts what it shows', async () => {
    const both = await board(leadOfTwo);
    const cards = both.items.map((card) => Object.entries(id).find(([, l]) => l === card.id)?.[0]);
    expect(sorted(cards as string[])).toEqual(
      sorted([...BOARD, 'colleagues', 'nobody', 'abroad', 'abroadNobody']),
    );
    expect(both.counts.reduce((sum, stage) => sum + stage.count, 0)).toBe(both.items.length);
    // Two cards a stage, then the rest by Load more, each card once.
    const first = await board(leadOfTwo, { limit: 2 });
    const seen = first.items.map((card) => card.id);
    for (let more = first.more; more.length > 0;) {
      const [{ stageId, cursor }] = more as [(typeof more)[number]];
      const page = await listBoardStageLeadsAcross(
        leadOfTwo,
        read(leadOfTwo),
        { pipelineKey: 'farmer_pumps', stageId, cursor, limit: 2 },
        NOW,
      );
      seen.push(...page.items.map((card) => card.id));
      more = [
        ...more.slice(1),
        ...(page.nextCursor === null ? [] : [{ stageId, cursor: page.nextCursor }]),
      ];
    }
    expect(sorted(seen)).toEqual(sorted(both.items.map((card) => card.id)));
  });

  it('is filtered by person and words, with its counts, and says what each lead waits for', async () => {
    const own = await board(lead1, { ownerId: colleague.id });
    expect(own.items.map((card) => card.id)).toEqual([id.colleagues]);
    expect(own.counts.map((stage) => stage.count)).toEqual([1]);
    const found = await board(lead1, { q: `Views qualifiedDue ${tag}`, ownerId: caller.id });
    const card = found.items.find((c) => c.id === id.qualifiedDue);
    expect(card).toMatchObject({ waitsFor: { kind: 'callback_due' }, mayCall: true });
    expect(JSON.stringify(found)).not.toMatch(/\+91|phone/i);
    // A customer who may not be called says so on the card, in the list's words.
    for (const listed of await all(lead1, 'open', { limit: 100 })) {
      const shown = (await board(lead1, { q: tag })).items.find((c) => c.id === listed.id);
      if (shown !== undefined) expect(shown.callBlock).toBe(listed.callBlock);
    }
    const barred = await board(lead1, { q: `Views fresh ${tag}` });
    expect(barred.items.find((c) => c.id === id.fresh)?.callBlock).toBe('on_dnd');
    const accounts = await createTestPrincipal('accounts', [1]);
    const seen = await board(accounts, { q: tag });
    expect(seen.items.length).toBeGreaterThan(0);
    expect(seen.items.some((c) => c.mayCall)).toBe(false);
  });

  it('counts each kind of work as its own board does', async () => {
    for (const who of [caller, lead1, leadOfTwo]) {
      for (const filter of [{}, { q: tag }, { ownerId: caller.id }]) {
        const listed = await kinds(who, filter);
        expect(listed.map((kind) => kind.name)).toEqual(
          [...listed.map((kind) => kind.name)].sort((a, b) => a.localeCompare(b, 'en')),
        );
        for (const kind of listed) {
          const shown = await board(who, { pipelineKey: kind.key, ...filter });
          expect({ kind: kind.key, count: kind.count }).toEqual({
            kind: kind.key,
            count: shown.counts.reduce((sum, stage) => sum + stage.count, 0),
          });
        }
      }
    }
    const limited = (await kinds(caller)).find((kind) => kind.name === 'Views with a limit');
    expect(limited).toMatchObject({ segment: 'farmer_pumps', count: 2 });
  });

  it('is refused for a company outside the request, and for a kind of work that is not there', async () => {
    await expect(board(lead1, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(kinds(lead1, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(board(leadOfTwo, { pipelineKey: 'no_such' })).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'lead_pipeline_missing' },
    });
  });
});

describe('who may read it', () => {
  it('each role sees what the leads it reads hold, and the others are refused', async () => {
    const seen: string[] = [];
    for (const { key } of ROLE_SEED) {
      const who = principalFor(key, [1], { teamId: team1 });
      const answer = await rows(who, 'open', { q: tag, limit: 100 }).then(
        (page) => names(page.items).length,
        (error: unknown) => (error as { code: string }).code,
      );
      if (answer !== 'forbidden') seen.push(`${key} ${String(answer)}`);
    }
    // The company's readers see the eleven open leads of company 1, a team's the team's, and one
    // who sees their own leads alone none of these.
    expect(seen).toMatchInlineSnapshot(`
      [
        "executive 11",
        "general_manager 11",
        "sales_team_lead 11",
        "tele_caller_cc 0",
        "tele_caller_lc 0",
        "store_manager 0",
        "project_manager 11",
        "accounts 11",
      ]
    `);
  });

  it('is refused outside the reader’s companies, and to agents', async () => {
    for (const view of LEAD_VIEWS) {
      await expect(rows(lead1, view, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    }
    const gm = await createTestPrincipal('general_manager', [2]);
    expect(names(await all(gm, 'open', { q: tag, limit: 100 })).sort()).toEqual([
      'abroad',
      'abroadNobody',
    ]);
    const agent = principalFor('agent:copilot', [1], { id: AGENT_PRINCIPAL_IDS['agent:copilot'] });
    await expect(rows(agent, 'open')).rejects.toMatchObject({ code: 'forbidden' });
    await expect(counts(agent)).rejects.toMatchObject({ code: 'forbidden' });
  });
});
