import {
  newId,
  type Principal,
  type RoleKey,
  type SoldProjectsDto,
  type SoldWarrantyDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testTag,
  withoutContext,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeQuery } from '../../src/command/execute';
import { readSoldWarranty } from '../../src/queries/inventory/sold-warranty';
import { namedOnProject } from '../../src/queries/projects/list-projects';
import { readSoldProjects } from '../../src/queries/projects/sold';
import {
  cameBack,
  HIDDEN,
  removeSoldOrders,
  soldOrder,
  visitOf,
  type SoldOrder,
} from '../fixtures/sold-orders';

/*
 * What whoever sold an order is told of its project and its goods, and nobody else
 * (docs/runs/phase7/fu-seller-sees.md), on both pools: denied, another company, another person's
 * order, the happy path, a lead that changes hands, and the whole answer searched for what a seller
 * is never told.
 */
const E = 3;
const OTHER = 1;
const tag = testTag(6).toUpperCase();
const POOLS = ['app_user', 'reader'] as const;

let converter: Principal;
let colleague: Principal;
let lead: Principal;
let otherLead: Principal;
let store: Principal;
let manager: string;
let engineer: string;
let teamA: string;
let teamB: string;
let maker: string;

let theirs: SoldOrder;
let colleagues: SoldOrder;
let dealers: SoldOrder;
let elsewhere: SoldOrder;

const projects = (
  who: Principal,
  input: Record<string, unknown>,
  pool: (typeof POOLS)[number] = 'app_user',
): Promise<SoldProjectsDto> =>
  executeQuery(who, {}, (ctx) => readSoldProjects(ctx, { entityId: E, ...input }), { pool });
const warranty = (
  who: Principal,
  input: Record<string, unknown>,
  pool: (typeof POOLS)[number] = 'app_user',
): Promise<SoldWarrantyDto> =>
  executeQuery(who, {}, (ctx) => readSoldWarranty(ctx, { entityId: E, ...input }), { pool });

beforeAll(async () => {
  teamA = await createTestTeam(E, 'sold orders A');
  teamB = await createTestTeam(E, 'sold orders B');
  const person = async (role: RoleKey, teamId?: string, entityIds = [E]) => {
    const user = await createTestUser(
      entityIds.map((entityId) => ({
        entityId,
        roleKey: role,
        ...(teamId && entityId === E ? { teamId } : {}),
      })),
      { name: `Sold ${role} ${testTag(4)}` },
    );
    return principalFor(role, entityIds, { id: user.id, ...(teamId ? { teamId } : {}) });
  };
  converter = await person('tele_caller_lc', teamA, [OTHER, E]);
  colleague = await person('tele_caller_lc', teamA);
  lead = await person('sales_team_lead', teamA);
  otherLead = await person('sales_team_lead', teamB);
  store = await person('store_manager');
  engineer = (await person('field_engineer')).id;
  maker = (await createTestPrincipal('executive')).id;
  manager = (
    await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
      name: `Meera Manager ${tag}`,
    })
  ).id;
  const base = { entityId: E, tag, manager, createdBy: maker };
  theirs = await soldOrder({ ...base, owner: converter.id, team: teamA });
  colleagues = await soldOrder({ ...base, owner: colleague.id, team: teamA });
  dealers = await soldOrder({ ...base, dealer: true, owner: store.id, team: null });
  elsewhere = await soldOrder({ ...base, entityId: OTHER, owner: converter.id, team: null });
  await visitOf(theirs, E, engineer, new Date('2099-03-09T20:00:00Z'), 'confirmed');
  await visitOf(theirs, E, engineer, new Date('2099-03-01T05:00:00Z'), 'proposed');
});

afterAll(async () => {
  await removeSoldOrders();
  await closeDb();
});

describe.each(POOLS)('the projects of the orders a person sold, on %s', (pool) => {
  it('tells the seller four things of theirs: the step, what it waits for, the day and who runs it', async () => {
    for (const input of [{ orderId: theirs.orderId }, { accountId: theirs.accountId }]) {
      expect(await projects(converter, input, pool)).toEqual({
        projects: [
          {
            orderId: theirs.orderId,
            soNo: theirs.soNo,
            projectId: null,
            flow: 'standard',
            state: 'active',
            step: { key: 'install', title: 'Sold install', number: 2, total: 3 },
            // A visit is kept and not confirmed, so one is still to be arranged.
            waitsFor: 'visit_to_arrange',
            // The confirmed one, by its day in India: 20:00 UTC is 01:30 the next morning.
            nextVisitOn: '2099-03-10',
            manager: `Meera Manager ${tag}`,
          },
        ],
      });
    }
  });

  it('answers their team lead, and nobody of another team, no colleague and no other seller', async () => {
    const input = { orderId: theirs.orderId };
    expect((await projects(lead, input, pool)).projects).toHaveLength(1);
    for (const who of [colleague, otherLead, store]) {
      expect(await projects(who, input, pool)).toEqual({ projects: [] });
      expect(await projects(who, { accountId: theirs.accountId }, pool)).toEqual({ projects: [] });
      expect(await warranty(who, input, pool)).toEqual({ goods: [], claims: [] });
    }
    // The same answer as for an order that does not exist: "none" and "not yours" are one.
    expect(await projects(converter, { orderId: colleagues.orderId }, pool)).toEqual(
      await projects(converter, { orderId: newId() }, pool),
    );
    expect(await warranty(converter, { orderId: colleagues.orderId }, pool)).toEqual(
      await warranty(converter, { orderId: newId() }, pool),
    );
  });

  it("answers a dealer's own order to the dealer's owner alone", async () => {
    const input = { orderId: dealers.orderId };
    expect((await projects(store, input, pool)).projects.map((p) => p.soNo)).toEqual([
      dealers.soNo,
    ]);
    expect((await warranty(store, input, pool)).goods.map((g) => g.itemId)).toEqual([
      dealers.itemId,
    ]);
    for (const who of [converter, lead, otherLead]) {
      expect(await projects(who, input, pool)).toEqual({ projects: [] });
      expect(await warranty(who, input, pool)).toEqual({ goods: [], claims: [] });
    }
  });

  it('tells each seller of one customer of their own order alone, and says nothing of the other', async () => {
    const base = { entityId: E, tag, manager, createdBy: maker, accountId: theirs.accountId };
    const second = await soldOrder({ ...base, owner: colleague.id, team: teamA });
    const customer = { accountId: theirs.accountId };
    const mine = await projects(converter, customer, pool);
    expect(mine.projects.map((p) => p.soNo)).toEqual([theirs.soNo]);
    const goods = await warranty(converter, customer, pool);
    expect(goods.goods.map((g) => g.soNo)).toEqual([theirs.soNo]);
    expect(JSON.stringify([mine, goods])).not.toContain(second.soNo);
    expect((await projects(colleague, customer, pool)).projects.map((p) => p.soNo)).toContain(
      second.soNo,
    );
    // A lead with no owner sells for nobody but its team's lead.
    await asMigrator(
      (m) => m`update opportunities set owner_id = null where id = ${second.leadId}`,
    );
    expect((await projects(colleague, customer, pool)).projects.map((p) => p.soNo)).not.toContain(
      second.soNo,
    );
  });

  it("tells whoever opens a dealer's order through a lead of that dealer nothing: they did not sell it", async () => {
    const base = { entityId: E, tag, manager, createdBy: maker };
    const own = await soldOrder({ ...base, dealer: true, owner: store.id, team: null });
    const sold = await soldOrder({ ...base, accountId: own.accountId, owner: converter.id });
    const [opens] = await asPrincipal(converter, (ctx) =>
      ctx.tx.execute(sql`select id::text from sales_orders where id = ${own.orderId}::uuid`),
    );
    expect(opens).toEqual({ id: own.orderId });
    expect(await projects(converter, { orderId: own.orderId }, pool)).toEqual({ projects: [] });
    expect(await warranty(converter, { orderId: own.orderId }, pool)).toEqual({
      goods: [],
      claims: [],
    });
    const all = await projects(converter, { accountId: own.accountId }, pool);
    expect(all.projects.map((p) => p.soNo)).toEqual([sold.soNo]);
  });

  it('refuses every role without the right, and every agent', async () => {
    const denied: RoleKey[] = [
      'general_manager',
      'project_manager',
      'accounts',
      'inventory_manager',
      'hr_admin',
      'field_engineer',
      'tele_caller_cc',
      'agent:copilot',
      'agent:chief',
      'system:workers',
    ];
    for (const role of denied) {
      // Even as the owner of the lead by id: the right is asked first.
      const who = principalFor(role, [E], { id: converter.id });
      await expect(projects(who, { orderId: theirs.orderId }, pool), role).rejects.toMatchObject({
        code: 'forbidden',
      });
      await expect(warranty(who, { orderId: theirs.orderId }, pool), role).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('refuses another company, and shows nothing of it in one that is asked for', async () => {
    const here = principalFor('tele_caller_lc', [E], { id: converter.id, teamId: teamA });
    for (const read of [projects, warranty]) {
      await expect(
        read(here, { entityId: OTHER, orderId: elsewhere.orderId }, pool),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Their own order of the other company, asked for in this one.
    expect(await projects(converter, { orderId: elsewhere.orderId }, pool)).toEqual({
      projects: [],
    });
    expect(
      (await projects(converter, { entityId: OTHER, orderId: elsewhere.orderId }, pool)).projects,
    ).toHaveLength(1);
  });

  it('says nothing else: no cost, number of a paper, project or visit, name or reason', async () => {
    const answers = [
      await projects(converter, { accountId: theirs.accountId }, pool),
      await warranty(converter, { accountId: theirs.accountId }, pool),
      await projects(store, { orderId: dealers.orderId }, pool),
      await warranty(store, { orderId: dealers.orderId }, pool),
    ];
    const text = JSON.stringify(answers);
    // Every hidden text and amount of the fixture; the ids of what a seller has no page for.
    expect(text).not.toContain(HIDDEN);
    for (const hidden of [
      '987654',
      '456789',
      '34567',
      'RJ14HD0001',
      theirs.projectId,
      theirs.dispatchId,
      dealers.projectId,
      colleagues.soNo,
      engineer,
      manager,
    ]) {
      expect(text, hidden).not.toContain(hidden);
    }
    expect(text).not.toMatch(/880\d{3}/);
  });
});

describe('the definers themselves, for a caller that goes past the queries', () => {
  const call = (who: Principal, statement: ReturnType<typeof sql>) =>
    asPrincipal(who, (ctx) => ctx.tx.execute(statement));

  it('ask for the right, the company and a person in their own body', async () => {
    const asks = [
      sql`select * from app.sold_projects(${E}::smallint, null, ${theirs.orderId}::uuid)`,
      sql`select * from app.sold_warranty_goods(${E}::smallint, null, ${theirs.orderId}::uuid)`,
      sql`select * from app.sold_warranty_claims(${E}::smallint, null, ${theirs.orderId}::uuid)`,
    ];
    const agent = {
      ...principalFor('agent:copilot', [E]),
      id: converter.id,
      permissions: converter.permissions,
    };
    for (const ask of asks) {
      expect(await call(converter, ask)).not.toBeUndefined();
      for (const who of [
        principalFor('general_manager', [E], { id: converter.id }),
        principalFor('tele_caller_lc', [OTHER], { id: converter.id }),
        // An agent, even one handed the person's own rights.
        agent,
      ]) {
        await expect(call(who, ask)).rejects.toMatchObject({ cause: { code: '42501' } });
      }
    }
  });

  it('refuse a connection with no request on it', async () => {
    for (const name of ['sold_projects', 'sold_warranty_goods', 'sold_warranty_claims']) {
      await expect(
        withoutContext(
          sql`select * from ${sql.raw(`app.${name}`)}(${E}::smallint, null, ${theirs.orderId}::uuid)`,
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
    expect(
      await withoutContext(
        sql`select app.may_claim_sold_goods(${E}::smallint, ${theirs.orderId}::uuid,
              ${theirs.accountId}::uuid, ${theirs.itemId}::uuid) as may`,
      ),
    ).toEqual([{ may: false }]);
  });

  it('never answer every order: one that names neither a customer nor an order gets none', async () => {
    const none = await call(
      converter,
      sql`select * from app.sold_projects(${E}::smallint, null, null)`,
    );
    expect([...none]).toEqual([]);
  });

  it('keep what they are made of from every request role', async () => {
    for (const statement of [
      sql`select * from app.sold_order_ids('projects.sold.read', ${E}::smallint, null, ${theirs.orderId}::uuid)`,
      sql`select * from app.papers_missing_of(array[${theirs.projectId}]::uuid[])`,
      sql`select * from app.goods_of_projects(array[${theirs.projectId}]::uuid[])`,
      sql`select * from app.goods_with_customer(array[${theirs.orderId}]::uuid[])`,
      sql`select app.order_person_reads(${theirs.orderId}::uuid)`,
    ]) {
      await expect(call(converter, statement)).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });
});

describe('a lead that changes hands', () => {
  const hand = (order: SoldOrder, owner: string | null, team: string | null) =>
    asMigrator(
      (m) =>
        m`update opportunities set owner_id = ${owner}, team_id = ${team} where id = ${order.leadId}`,
    );

  it('is told to its new owner at once, and no longer to the one before', async () => {
    const order = await soldOrder({
      entityId: E,
      tag,
      manager,
      createdBy: maker,
      owner: converter.id,
      team: teamA,
    });
    const input = { orderId: order.orderId };
    const seen = async (who: Principal) => [
      (await projects(who, input)).projects.length,
      (await warranty(who, input)).goods.length,
    ];
    expect(await seen(converter)).toEqual([1, 1]);
    await hand(order, colleague.id, teamA);
    expect(await seen(converter)).toEqual([0, 0]);
    expect(await seen(colleague)).toEqual([1, 1]);
    expect(await seen(lead)).toEqual([1, 1]);
    // To a person of another team: the team lead changes with it.
    await hand(order, null, teamB);
    expect(await seen(colleague)).toEqual([0, 0]);
    expect(await seen(lead)).toEqual([0, 0]);
    expect(await seen(otherLead)).toEqual([1, 1]);
  });

  it('is told to nobody who holds no role any more', async () => {
    const left = { ...converter, permissions: [], entityIds: [] };
    await expect(projects(left, { orderId: theirs.orderId })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(warranty(left, { orderId: theirs.orderId })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('what stands in the answer', () => {
  it('names the project on hold, finished and cancelled, with no reason, step or day where it ended', async () => {
    const of = async (project: 'on_hold' | 'completed' | 'cancelled') => {
      const order = await soldOrder({
        entityId: E,
        tag,
        createdBy: maker,
        owner: converter.id,
        team: teamA,
        project,
      });
      const [row] = (await projects(converter, { orderId: order.orderId })).projects;
      return [row?.state, row?.waitsFor, row?.step?.number ?? null, row?.manager ?? null];
    };
    expect(await of('on_hold')).toEqual(['on_hold', 'held', 2, null]);
    expect(await of('completed')).toEqual(['completed', null, null, null]);
    expect(await of('cancelled')).toEqual(['cancelled', null, null, null]);
  });

  it("carries the project's page only for a seller who is on it", async () => {
    const order = await soldOrder({
      entityId: E,
      tag,
      createdBy: maker,
      owner: converter.id,
      team: teamA,
      manager: converter.id,
    });
    const [row] = (await projects(converter, { orderId: order.orderId })).projects;
    expect(row?.projectId).toBe(order.projectId);
    const [seenByLead] = (await projects(lead, { orderId: order.orderId })).projects;
    expect(seenByLead).toMatchObject({ projectId: null, waitsFor: row?.waitsFor });
  });

  it('counts goods as delivered only once they arrived, and until all of them came back', async () => {
    const base = { entityId: E, tag, createdBy: maker, owner: converter.id, team: teamA };
    const onTheRoad = await soldOrder({ ...base, dispatch: 'in_transit' });
    expect((await warranty(converter, { orderId: onTheRoad.orderId })).goods).toEqual([]);
    const order = await soldOrder(base);
    const goods = async () => (await warranty(converter, { orderId: order.orderId })).goods;
    expect(await goods()).toEqual([
      {
        orderId: order.orderId,
        soNo: order.soNo,
        itemId: order.itemId,
        name: order.itemName,
        deliveredOn: '2026-12-20',
        claimWaits: false,
      },
    ]);
    await cameBack(order, E, 1, maker);
    expect(await goods()).toHaveLength(1);
    await cameBack(order, E, 1, maker);
    expect(await goods()).toEqual([]);
  });
});

describe('Projects in the menu of a person who reads their own only', () => {
  it('is there once they run a project or are on one', async () => {
    const named = (who: Principal) => executeQuery(who, {}, (ctx) => namedOnProject(ctx));
    const base = { entityId: E, tag, createdBy: maker, owner: colleague.id, team: teamA };
    expect(await named(colleague)).toBe(false);
    const order = await soldOrder(base);
    expect(await named(colleague)).toBe(false);
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${order.projectId}, ${colleague.id}, ${maker})`,
    );
    expect(await named(colleague)).toBe(true);
    await asMigrator(
      (m) => m`delete from project_assignments where project_id = ${order.projectId}`,
    );
    // Named in a company outside the request: not there.
    expect(await named(principalFor('tele_caller_lc', [OTHER], { id: colleague.id }))).toBe(false);
  });
});
