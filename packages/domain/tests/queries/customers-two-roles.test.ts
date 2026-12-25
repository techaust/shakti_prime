import { newId, type LeadView, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import {
  principalForAll,
  principalForEntity,
  type UserAccess,
} from '../../src/auth/resolve-principal';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { customerScope, type CompanyRead } from '../../src/queries/across-companies';
import {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from '../../src/queries/crm/customer-page';
import {
  countCustomerViewsAcross,
  customerViewsOf,
  listCustomersWithWorkAcross,
} from '../../src/queries/crm/customer-views';
import { listCustomersAcross, listTimeline } from '../../src/queries/crm/customers';
import { loadDuplicatePairAcross } from '../../src/queries/crm/duplicate-pair';
import { listDuplicatesAcross } from '../../src/queries/crm/duplicates';
import { countLeadViewsAcross, leadViewsOf } from '../../src/queries/crm/lead-views';
import {
  countBoardKindsAcross,
  listBoardLeadsAcross,
} from '../../src/queries/crm/list-board-leads';
import { listLeadRowsAcross } from '../../src/queries/crm/list-lead-rows';

// A person with one role in one company and another in the next, on every read of the leads and
// customers screens (docs/runs/phase7/vs-customers.md): over all their companies they are shown no
// lead, customer or pair that their role in its company does not show them, no count says more than
// its list, and a customer's page opens for nobody whom their company's list does not have. The
// principals are worked out by the session's own functions.

const [ONE, TWO] = [1, 2];
const tag = `Tr${testTag(9)}`;
const village = `Roleville ${tag}`;
const PIPELINE = 'farmer_pumps';

let owners: Record<number, Principal>;
const theirs: Record<number, { lead: string; account: string }> = {};
const pairs: Record<number, string> = {};

interface TwoRoles {
  /** With All companies chosen. */
  all: Principal;
  /** In one company. */
  in: (entityId: number) => Principal;
  /** Their own lead and customer in each company where their role may have one. */
  own: string[];
}

const reader =
  (who: Principal): CompanyRead =>
  (scope, fn) =>
    withRequestContext(who, scope, fn);

const leadOf = async (owner: Principal, entityId: number, name: string) => {
  const lead = await asPrincipal({ ...owner, entityIds: [entityId] }, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: PIPELINE,
        contact: { name: `${name} ${tag}`, phone: testPhone() },
        account: { type: 'farm' },
        site: { type: 'borewell', village, pin: '303604' },
      },
    ),
  );
  return { lead: lead.id, account: lead.account.id };
};

async function person(one: StaffRoleKey, two: StaffRoleKey): Promise<TwoRoles> {
  const roles = [
    { entityId: ONE, roleKey: one, teamId: await createTestTeam(ONE, 'two roles 1') },
    { entityId: TWO, roleKey: two, teamId: await createTestTeam(TWO, 'two roles 2') },
  ];
  const user = await createTestUser(roles);
  const access: UserAccess = {
    status: 'active',
    theme: 'system',
    contrast: 'standard',
    name: 'Two roles',
    email: user.email,
    twoFactorEnabled: true,
    entities: roles.map((r) => ({
      entityId: r.entityId,
      entityName: `Company ${String(r.entityId)}`,
      roleKey: r.roleKey,
      teamId: r.teamId,
      grants: principalFor(r.roleKey).permissions,
    })),
  };
  const all = principalForAll({ ...principalFor(one, [ONE, TWO]), id: user.id }, access);
  if (all === undefined) throw new Error('no company');
  return {
    all,
    in: (entityId) => {
      const there = principalForEntity(all, access, entityId);
      if (there === undefined) throw new Error('no role there');
      return there;
    },
    own: [],
  };
}

/** Every lead the reader is shown, in every view they are offered, by company and id. */
async function leadsOf(who: Principal): Promise<Set<string>> {
  const seen = new Set<string>();
  for (const view of leadViewsOf(who)) {
    const page = await listLeadRowsAcross(who, reader(who), { view, q: tag, limit: 100 });
    for (const row of page.items) seen.add(`${String(row.entityId)} ${row.id}`);
    const counts = await countLeadViewsAcross(who, reader(who), { q: tag });
    expect(
      counts.find((c) => c.view === view),
      view,
    ).toMatchObject({ count: page.items.length });
  }
  return seen;
}

async function boardOf(who: Principal): Promise<Set<string>> {
  const board = await listBoardLeadsAcross(who, reader(who), { pipelineKey: PIPELINE, q: tag });
  const kinds = await countBoardKindsAcross(who, reader(who), { q: tag });
  expect(kinds.find((k) => k.key === PIPELINE)?.count ?? 0).toBe(board.items.length);
  return new Set(board.items.map((lead) => `${String(lead.entityId)} ${lead.id}`));
}

async function customersOf(who: Principal): Promise<Set<string>> {
  const found = await listCustomersAcross(who, reader(who), { q: tag, limit: 100 });
  const seen = new Set(found.items.map((c) => `${String(c.entityId)} ${c.accountId}`));
  const counts = await countCustomerViewsAcross(who, reader(who), { q: tag });
  expect(counts.find((c) => c.view === 'all')).toMatchObject({ count: found.items.length });
  if (customerViewsOf(who).includes('with_work')) {
    const open = await listCustomersWithWorkAcross(who, reader(who), { q: tag, limit: 100 });
    for (const c of open.items) expect(seen).toContain(`${String(c.entityId)} ${c.accountId}`);
  }
  return seen;
}

/** The pairs of this run that the reader is shown in the list. */
async function pairsOf(who: Principal): Promise<Set<string>> {
  if (!customerViewsOf(who).includes('may_be_same')) return new Set();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listDuplicatesAcross(who, reader(who), { limit: 100, cursor });
    for (const row of page.items) if (Object.values(pairs).includes(row.id)) seen.add(row.id);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return seen;
}

const union = async (
  who: TwoRoles,
  read: (one: Principal) => Promise<Set<string>>,
): Promise<Set<string>> => new Set([...(await read(who.in(ONE))), ...(await read(who.in(TWO)))]);

beforeAll(async () => {
  owners = {
    [ONE]: await createTestPrincipal('tele_caller_cc', [ONE], {
      teamId: await createTestTeam(ONE, 'two roles others 1'),
    }),
    [TWO]: await createTestPrincipal('tele_caller_cc', [TWO], {
      teamId: await createTestTeam(TWO, 'two roles others 2'),
    }),
  };
  for (const entityId of [ONE, TWO]) {
    const owner = owners[entityId];
    if (owner === undefined) throw new Error('no owner');
    const first = await leadOf(owner, entityId, `Theirs ${String(entityId)}`);
    const second = await leadOf(owner, entityId, `Second ${String(entityId)}`);
    theirs[entityId] = first;
    const [low = '', high = ''] = [first.account, second.account].sort();
    const id = newId();
    await asMigrator(
      (m) => m`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
                 reason, signals_json, confidence, created_by)
        values (${id}, ${entityId}, 'customer', ${low}, ${high}, 'name_village', ${m.json([])},
                99, ${owner.id})`,
    );
    pairs[entityId] = id;
  }
});

afterAll(closeDb);

describe.each<[StaffRoleKey, StaffRoleKey]>([
  ['tele_caller_cc', 'general_manager'],
  ['general_manager', 'tele_caller_lc'],
  ['sales_team_lead', 'tele_caller_cc'],
  ['tele_caller_lc', 'sales_team_lead'],
  ['sales_team_lead', 'general_manager'],
  ['field_engineer', 'general_manager'],
  ['accounts', 'sales_team_lead'],
  ['inventory_manager', 'general_manager'],
  ['project_manager', 'tele_caller_cc'],
])('%s in one company and %s in the other', (one, two) => {
  let who: TwoRoles;

  beforeAll(async () => {
    who = await person(one, two);
    for (const [entityId, role] of [
      [ONE, one],
      [TWO, two],
    ] as const) {
      if (!principalFor(role).permissions.some((g) => g.key === 'crm.lead.write')) continue;
      const mine = await leadOf(who.in(entityId), entityId, `Own ${one} ${two}`);
      who.own.push(`${String(entityId)} ${mine.lead}`, `${String(entityId)} ${mine.account}`);
    }
  });

  it('is shown no lead that their role in its company does not show, in list or board', async () => {
    const readsLeads = who.all.permissions.some((g) => g.key === 'crm.lead.read');
    if (!readsLeads) {
      await expect(leadsOf(who.all)).rejects.toMatchObject({ code: 'forbidden' });
      return;
    }
    const each = await union(who, leadsOf);
    const over = await leadsOf(who.all);
    expect([...over].filter((lead) => !each.has(lead))).toEqual([]);
    // Their own leads show in both.
    for (const mine of who.own.filter((o) => each.has(o))) expect(over).toContain(mine);
    const boards = await union(who, boardOf);
    expect([...(await boardOf(who.all))].filter((lead) => !boards.has(lead))).toEqual([]);
  });

  it('is shown no customer or pair their role in its company does not show', async () => {
    const each = await union(who, customersOf);
    const over = await customersOf(who.all);
    expect([...over].filter((c) => !each.has(c))).toEqual([]);
    const eachPair = await union(who, pairsOf);
    expect([...(await pairsOf(who.all))].filter((p) => !eachPair.has(p))).toEqual([]);
  });

  it('opens no page of a customer or a pair that company does not show them', async () => {
    const each = await union(who, customersOf);
    const eachPair = await union(who, pairsOf);
    for (const entityId of [ONE, TWO]) {
      const accountId = theirs[entityId]?.account ?? '';
      if (!each.has(`${String(entityId)} ${accountId}`)) {
        const input = { accountId, entityId };
        const at = <T>(fn: (ctx: RequestContext) => Promise<T>) =>
          withRequestContext(who.all, customerScope(who.all, entityId), fn);
        const parts: ((ctx: RequestContext, asked: unknown) => Promise<unknown>)[] = [
          loadCustomerHeader,
          loadCustomerOpen,
          loadCustomerSales,
          loadCustomerPeople,
        ];
        for (const read of parts) {
          await expect(at((ctx) => read(ctx, input))).rejects.toMatchObject({ code: 'not_found' });
        }
        const rows = await at((ctx) => listTimeline(ctx, input)).catch(() => ({ items: [] }));
        expect(rows.items).toEqual([]);
      }
      const candidateId = pairs[entityId] ?? '';
      if (!eachPair.has(candidateId)) {
        await expect(
          loadDuplicatePairAcross(who.all, reader(who.all), { entityId, candidateId }),
        ).rejects.toMatchObject({
          code: expect.stringMatching(/^(not_found|forbidden)$/) as unknown,
        });
      }
    }
  });
});

it('covers a pair of roles where one company shows more than the other', async () => {
  // What the cases above rest on: the General Manager's company shows a colleague's lead, and the
  // caller's does not, so a request for both has something it must not say.
  const who = await person('tele_caller_cc', 'general_manager');
  const shown = async (entityId: number, view: LeadView) =>
    (
      await listLeadRowsAcross(who.in(entityId), reader(who.in(entityId)), {
        view,
        q: tag,
        limit: 100,
      })
    ).items.map((row) => row.id);
  expect(await shown(TWO, 'open')).toContain(theirs[TWO]?.lead);
  expect(await shown(ONE, 'open')).not.toContain(theirs[ONE]?.lead);
  const over = await leadsOf(who.all);
  expect(over).not.toContain(`${String(ONE)} ${theirs[ONE]?.lead ?? ''}`);
});
