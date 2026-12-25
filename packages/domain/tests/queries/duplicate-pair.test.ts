import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { dismissDuplicate } from '../../src/commands/crm/duplicates';
import { mergeCustomers } from '../../src/commands/crm/merges';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import type { CompanyRead } from '../../src/queries/across-companies';
import { countCustomerViewsAcross } from '../../src/queries/crm/customer-views';
import { loadDuplicatePairAcross } from '../../src/queries/crm/duplicate-pair';
import { listDuplicates, listDuplicatesAcross } from '../../src/queries/crm/duplicates';

// One pair on its own page (docs/runs/phase7/vs-customers.md, read R13): what tells the two apart,
// its place among the reader's open pairs and the one that follows, for customers and for leads. The
// pairs are of this run's own teams, so a team lead's queue holds these alone.

const tag = testTag(8);
let team1: string;
let team2: string;
let caller: Principal;
let abroad: Principal;
let lead1: Principal;
let leadOfTwo: Principal;
const pairs: Record<string, string> = {};
const paper = newId();

const reader =
  (who: Principal): CompanyRead =>
  (scope, fn) =>
    withRequestContext(who, scope, fn);
const load = (who: Principal, entityId: number, candidateId: string | undefined) =>
  loadDuplicatePairAcross(who, reader(who), { entityId, candidateId });

const run = (who: Principal, command: AnyCommand, input: unknown) =>
  asPrincipal(who, (context) => runCommand(command, { context, audit, outbox }, input)) as Promise<{
    id: string;
    account: { id: string };
  }>;

const leadOf = (who: Principal, entityId: number, name: string, pipelineKey = 'farmer_pumps') =>
  run(who, createLead, {
    entityId,
    pipelineKey,
    contact: { name: `${name} ${tag}`, phone: testPhone() },
    account: { type: 'farm' },
  });

async function pair(
  key: string,
  entityId: number,
  confidence: number,
  sides: { kind: 'customer' | 'lead'; first: string; second: string },
): Promise<void> {
  const id = newId();
  const [first, second] = [sides.first, sides.second].sort();
  const customer = sides.kind === 'customer';
  await asMigrator(
    (m) => m`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
               opportunity_id, other_opportunity_id, reason, signals_json, confidence, created_by)
      values (${id}, ${entityId}, ${sides.kind}, ${customer ? (first ?? null) : null},
              ${customer ? (second ?? null) : null}, ${customer ? null : (first ?? null)},
              ${customer ? null : (second ?? null)}, 'name_village', ${m.json([])},
              ${confidence}, ${caller.id})`,
  );
  pairs[key] = id;
}

beforeAll(async () => {
  team1 = await createTestTeam(1, 'pair team 1');
  team2 = await createTestTeam(2, 'pair team 2');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId: team1 });
  abroad = await createTestPrincipal('tele_caller_cc', [2], { teamId: team2 });
  lead1 = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
  leadOfTwo = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: team1 },
      { entityId: 2, teamId: team2 },
    ],
  });
  const [a, b, c, d] = [
    await leadOf(caller, 1, 'Pair a'),
    await leadOf(caller, 1, 'Pair b'),
    await leadOf(caller, 1, 'Pair c'),
    await leadOf(caller, 1, 'Pair d'),
  ];
  const [x, y] = [await leadOf(abroad, 2, 'Pair x'), await leadOf(abroad, 2, 'Pair y')];
  await pair('sure', 1, 92, { kind: 'customer', first: a.account.id, second: b.account.id });
  await pair('abroad', 2, 80, { kind: 'customer', first: x.account.id, second: y.account.id });
  await pair('leads', 1, 70, { kind: 'lead', first: c.id, second: d.id });
  // The team lead's own two, one in each company, which no company shows by itself.
  const [p, q] = [await leadOf(caller, 1, 'Pair p'), await leadOf(abroad, 2, 'Pair q')];
  await asMigrator(async (m) => {
    const theirs = [p.account.id, q.account.id];
    await m`update account_entities set owner_id = ${leadOfTwo.id}
             where account_id = any(${theirs}::uuid[])`;
    await m`update opportunities set owner_id = ${leadOfTwo.id}
             where account_id = any(${theirs}::uuid[])`;
  });
  await pair('own', 1, 60, { kind: 'customer', first: p.account.id, second: q.account.id });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // A paper without its file, which no query here opens.
      await tx`set local session_replication_role = replica`;
      await tx`insert into documents (id, entity_id, account_id, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
               values (${paper}, 1, ${a.account.id}, 'site_photo', ${newId()}, false, 'person',
                       ${caller.id})`;
    }),
  );
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update duplicate_candidates set state = 'dismissed', decided_by = ${caller.id},
                    decided_at = now()
              where id = any(${Object.values(pairs)}::uuid[]) and state = 'open'`,
  );
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from documents where id = ${paper}`;
    }),
  );
  await closeDb();
});

describe('loadDuplicatePairAcross', () => {
  it('shows the pair with its place, the next one, and what tells the two apart', async () => {
    const sure = await load(lead1, 1, pairs.sure);
    expect(sure).toMatchObject({
      pair: { id: pairs.sure, kind: 'customer', state: 'open' },
      place: { number: 1, of: 2 },
      next: { entityId: 1, candidateId: pairs.leads },
      facts: {
        first: { lookedAfterBy: 'test tele_caller_cc', lastContactAt: null },
        second: { lookedAfterBy: 'test tele_caller_cc', lastContactAt: null },
      },
    });
    // A team lead reads no papers, and is told of none.
    expect(sure.facts.first.papers).toBeNull();
    const gm = await createTestPrincipal('general_manager', [1]);
    const { facts } = await load(gm, 1, pairs.sure);
    expect([facts.first.papers, facts.second.papers]).toEqual([1, 0]);
    // The last pair is followed by the first again.
    const leads = await load(lead1, 1, pairs.leads);
    expect(leads).toMatchObject({
      pair: { kind: 'lead', first: { pipelineName: 'Farmer Pumps' } },
      place: { number: 2, of: 2 },
      next: { entityId: 1, candidateId: pairs.sure },
    });
  });

  it('counts a lead of two companies the pairs of both and of the two together', async () => {
    const inOrder = [pairs.sure, pairs.abroad, pairs.leads, pairs.own];
    for (const [n, id] of inOrder.entries()) {
      const entityId = id === pairs.abroad ? 2 : 1;
      const page = await load(leadOfTwo, entityId, id);
      expect(page.place).toEqual({ number: n + 1, of: 4 });
      expect(page.next?.candidateId).toBe(inOrder[(n + 1) % 4]);
    }
    const views = await countCustomerViewsAcross(leadOfTwo, reader(leadOfTwo), {});
    expect(views.find((v) => v.view === 'may_be_same')?.count).toBe(4);
    const across = await listDuplicatesAcross(leadOfTwo, reader(leadOfTwo), {});
    expect(across.items.map((row) => row.id)).toEqual(inOrder);
    // The page's card is the list's, with whose work the merge is.
    for (const card of across.items) {
      expect((await load(leadOfTwo, card.entityId, card.id)).pair).toEqual(card);
    }
    const own = await load(leadOfTwo, 1, pairs.own);
    expect([own.facts.first, own.facts.second].map((side) => side.lookedAfterBy)).toEqual([
      'test sales_team_lead',
      'test sales_team_lead',
    ]);
    const listed = await asPrincipal(lead1, (ctx) => listDuplicates(ctx, { limit: 50 }));
    expect(listed.items.map((row) => row.id)).toEqual([pairs.sure, pairs.leads]);
  });

  it('says before the press that a customer of the pair is with a company the reader is not in', async () => {
    const [m, n] = [await leadOf(caller, 1, 'Pair m'), await leadOf(caller, 1, 'Pair n')];
    await pair('shared', 1, 40, { kind: 'customer', first: m.account.id, second: n.account.id });
    const gm = await createTestPrincipal('general_manager', [1]);
    const both = await createTestPrincipal('general_manager', [1, 2]);
    expect((await load(gm, 1, pairs.shared)).otherCompany).toBe(false);
    await asMigrator(
      (q) => q`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${n.account.id}, 2, ${abroad.id}, ${abroad.id})`,
    );
    const join = (who: Principal) =>
      run(who, mergeCustomers, {
        entityId: 1,
        keptAccountId: m.account.id,
        mergedAccountId: n.account.id,
        candidateId: pairs.shared,
      });
    for (const who of [gm, lead1]) {
      expect(await load(who, 1, pairs.shared)).toMatchObject({
        otherCompany: true,
        pair: { mergeByManager: false },
      });
    }
    // As the join answers, where it is pressed all the same.
    await expect(join(gm)).rejects.toMatchObject({ details: { reason: 'merge_other_company' } });
    // One who works for both joins them; a lead of both teams is told whose work it is.
    expect((await load(both, 1, pairs.shared)).otherCompany).toBe(false);
    expect(await load(leadOfTwo, 1, pairs.shared)).toMatchObject({
      otherCompany: false,
      pair: { mergeByManager: true },
    });
    // A pair of leads is one company's, and one that is answered asks nothing.
    expect((await load(gm, 1, pairs.leads)).otherCompany).toBe(false);
    await run(gm, dismissDuplicate, { entityId: 1, candidateId: pairs.shared });
    expect((await load(gm, 1, pairs.shared)).otherCompany).toBe(false);
  });

  it('is missing where the reader sees none, and refused to a caller and an agent', async () => {
    const missing = { code: 'not_found', details: { reason: 'duplicate_missing' } };
    await expect(load(lead1, 2, pairs.abroad)).rejects.toMatchObject(missing);
    await expect(load(lead1, 1, pairs.abroad)).rejects.toMatchObject(missing);
    const otherTeam = await createTestPrincipal('sales_team_lead', [1], {
      teamId: await createTestTeam(1, 'pair other team'),
    });
    await expect(load(otherTeam, 1, pairs.sure)).rejects.toMatchObject(missing);
    await expect(load(caller, 1, pairs.sure)).rejects.toMatchObject({ code: 'forbidden' });
    const agent = principalFor('agent:copilot', [1], { id: AGENT_PRINCIPAL_IDS['agent:copilot'] });
    await expect(load(agent, 1, pairs.sure)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('shows a pair that was answered with its answer, no place, and the next', async () => {
    await run(lead1, dismissDuplicate, { entityId: 1, candidateId: pairs.sure });
    expect(await load(lead1, 1, pairs.sure)).toMatchObject({
      pair: { state: 'dismissed' },
      place: null,
      next: { entityId: 1, candidateId: pairs.leads },
    });
    // The only one left has no other to go on to.
    expect(await load(lead1, 1, pairs.leads)).toMatchObject({
      place: { number: 1, of: 1 },
      next: null,
    });
  });
});
