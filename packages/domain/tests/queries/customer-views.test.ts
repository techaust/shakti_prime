import { AGENT_PRINCIPAL_IDS, newId, type CustomerRowDto, type Principal } from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  ROLE_SEED,
  stageId,
  testPhone,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { addNote } from '../../src/commands/crm/customer';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { customerScope, type CompanyRead } from '../../src/queries/across-companies';
import {
  countCustomerViewsAcross,
  customerViewsOf,
  listCustomersWithWorkAcross,
} from '../../src/queries/crm/customer-views';
import {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from '../../src/queries/crm/customer-page';
import {
  listCustomers,
  listCustomersAcross,
  listTimeline,
  loadAccount360,
} from '../../src/queries/crm/customers';

// The customers list by view and a customer's page by view (docs/runs/phase7/vs-customers.md, reads
// R10 to R12): what is open for each reader and in which order, that each count is what its view
// lists, and that the views of the page together say what the page as a whole said. The customers
// carry a word of this run, since other suites write in the same companies.

const DAY = 86_400_000;
const NOW = new Date();
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const tag = `Cv${testTag(9)}`;
const FY = '2095-96';

let caller: Principal;
let colleague: Principal;
let abroad: Principal;
let lead1: Principal;
let leadOfTwo: Principal;
let gm: Principal;
const account: Record<string, string> = {};
const leadId: Record<string, string> = {};
const phones: Record<string, string> = {};
const order: Record<string, string> = {};

const read =
  (who: Principal): CompanyRead =>
  (scope, fn) =>
    withRequestContext(who, scope, fn);
const withWork = (who: Principal, input: object = {}) =>
  listCustomersWithWorkAcross(who, read(who), { q: tag, ...input }, NOW);
const counts = async (who: Principal, input: object = {}) =>
  Object.fromEntries(
    (await countCustomerViewsAcross(who, read(who), { q: tag, ...input })).map((v) => [
      v.view,
      v.count,
    ]),
  );
const names = (rows: readonly CustomerRowDto[]) =>
  rows.map(
    (row) => Object.entries(account).find(([, id]) => id === row.accountId)?.[0] ?? row.name,
  );
const inCompany = <T>(
  who: Principal,
  entityId: number,
  fn: (ctx: RequestContext) => Promise<T>,
): Promise<T> => withRequestContext(who, customerScope(who, entityId), fn);

async function customer(
  key: string,
  owner: Principal,
  entityId: number,
  change: Record<string, unknown>,
): Promise<void> {
  phones[key] = testPhone();
  const lead = await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: `${key} ${tag}`, phone: phones[key] },
        account: { type: 'farm' },
        site: { type: 'borewell', village: `Village ${key}`, pin: '303604' },
      },
    ),
  );
  account[key] = lead.account.id;
  leadId[key] = lead.id;
  await asMigrator(async (m) => {
    // The last change is the state's own trigger's, so it is off for this one statement.
    await m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update opportunities set ${tx({ updated_at: ago(1), ...change })}
                where id = ${lead.id}`;
    });
  });
}

const callOn = (key: string, kind: string, dueAt: Date) =>
  asMigrator(
    (m) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                kind, due_at, created_by)
             select ${newId()}, o.entity_id, o.id, o.account_id, o.owner_id, o.team_id,
                    ${kind}, ${dueAt}, o.owner_id
               from opportunities o where o.id = ${leadId[key] ?? ''}`,
  );

// The quote of a lead's order is only its id: nothing read here opens it.
async function orderOf(
  key: string,
  over: { state: string; lead?: string; changedAt: Date; heldAt?: Date },
): Promise<void> {
  order[key] = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 account_type, tier_id, place_of_supply_state, supply_kind, state, state_changed_at,
                 credit_held_at, credit_hold_reason, credit_hold_json, confirmed_at, confirmed_by,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${order[key] ?? ''}, 1, ${`CV/${order[key] ?? ''}`}, ${FY},
                ${over.lead === undefined ? null : newId()}, ${over.lead ?? null},
                ${account[key] ?? ''}, ${over.lead === undefined ? 'dealer' : 'farm'},
                ${tierId('dealer')}, '08', 'intra', ${over.state}, ${over.changedAt},
                ${over.heldAt ?? null}, ${over.heldAt === undefined ? null : 'credit_limit_missing'},
                ${over.heldAt === undefined ? null : tx.json({})},
                ${over.state === 'draft' ? null : over.changedAt},
                ${over.state === 'draft' ? null : caller.id}, 0, 0, 0, 0, 0, 0, 0, ${caller.id})`;
    }),
  );
}

beforeAll(async () => {
  const team1 = await createTestTeam(1, 'customer views 1');
  const other1 = await createTestTeam(1, 'customer views other');
  const team2 = await createTestTeam(2, 'customer views 2');
  caller = await createTestPrincipal('tele_caller_lc', [1], { teamId: team1 });
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId: other1 });
  abroad = await createTestPrincipal('tele_caller_cc', [2], { teamId: team2 });
  lead1 = await createTestPrincipal('sales_team_lead', [1], { teamId: team1 });
  leadOfTwo = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: team1 },
      { entityId: 2, teamId: team2 },
    ],
  });
  gm = await createTestPrincipal('general_manager', [1]);

  await customer('called', caller, 1, { created_at: ago(20) });
  await callOn('called', 'callback', ago(2));
  await customer('fresh', caller, 1, { created_at: ago(1.5) });
  await customer('ordered', caller, 1, { created_at: ago(0.5) });
  await orderOf('ordered', { state: 'confirmed', lead: leadId.ordered ?? '', changedAt: ago(3) });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                                     segment, scheme, flow, owner_id, created_by, state_changed_at)
        values (${newId()}, 1, ${`CV/P/${tag}`}, ${FY}, ${order.ordered ?? ''},
                ${account.ordered ?? ''}, 'farmer_pumps', 'none', 'standard', ${gm.id}, ${gm.id},
                ${ago(5)})`;
    }),
  );
  await customer('done', caller, 1, {
    created_at: ago(9),
    state: 'won',
    stage_id: stageId(1, 5),
  });
  await customer('later', caller, 1, { created_at: ago(30), state: 'nurture' });
  await callOn('later', 'nurture', ago(-7));
  await customer('colleagues', colleague, 1, { created_at: ago(4) });
  await customer('abroad', abroad, 2, { created_at: ago(6) });

  // A dealer with an order of their own that waits for credit, and no lead.
  account.dealer = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by)
            values (${account.dealer ?? ''}, 'dealer', ${`dealer ${tag}`}, ${caller.id})`;
    await m`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
            values (${newId()}, ${account.dealer ?? ''}, 1, ${caller.id}, ${team1}, ${caller.id})`;
  });
  await orderOf('dealer', { state: 'draft', changedAt: ago(11), heldAt: ago(10) });
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from projects where fy = ${FY}`;
      await tx`delete from sales_orders where fy = ${FY}`;
    }),
  );
  await closeDb();
});

describe('the customers with open work', () => {
  it('come with what waits longest first, each with its most pressing thing', async () => {
    const page = await withWork(gm);
    expect(names(page.items)).toEqual([
      'dealer', // held for credit ten days ago
      'ordered', // a project that has not moved for five days
      'colleagues', // an enquiry of four days ago
      'called', // a call due two days ago
      'fresh', // an enquiry of a day and a half ago
      'later', // a call in a week
    ]);
    expect(page.items.map((row) => [row.open?.kind, row.openCount])).toEqual([
      ['order', 1],
      ['project', 3],
      ['lead', 1],
      ['lead', 1],
      ['lead', 1],
      ['lead', 1],
    ]);
    expect(page.items[0]?.open).toMatchObject({ state: 'draft', creditHeld: true });
    expect(page.items[3]?.open).toMatchObject({
      waitsFor: { kind: 'callback_due' },
      at: ago(2).toISOString(),
    });
  });

  it('are each reader’s own: no project for a caller, a team’s customers for its lead', async () => {
    const own = await withWork(caller);
    expect(names(own.items)).toEqual(['dealer', 'ordered', 'called', 'fresh', 'later']);
    expect(own.items[1]).toMatchObject({
      open: { kind: 'order', state: 'confirmed' },
      openCount: 2,
    });
    expect(names((await withWork(colleague)).items)).toEqual(['colleagues']);
    expect(names((await withWork(lead1)).items)).toEqual(names(own.items));
    // A lead of two companies reads each with the team they lead there.
    expect(names((await withWork(leadOfTwo)).items)).toEqual([
      'dealer',
      'abroad',
      'ordered',
      'called',
      'fresh',
      'later',
    ]);
  });

  it('are paged without a gap or a repeat, and narrowed by person and kind', async () => {
    const seen: CustomerRowDto[] = [];
    let cursor: string | undefined;
    do {
      const page = await withWork(leadOfTwo, { limit: 2, cursor });
      seen.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(names(seen)).toEqual(names((await withWork(leadOfTwo)).items));
    expect(names((await withWork(gm, { ownerId: colleague.id })).items)).toEqual(['colleagues']);
    expect(names((await withWork(gm, { type: 'dealer' })).items)).toEqual(['dealer']);
  });
});

describe('the front of what is open', () => {
  /** Every customer of the view without any words, a page of two at a time. */
  const paged = async (who: Principal, front: number, filter: object = {}) => {
    const seen: CustomerRowDto[] = [];
    let cursor: string | undefined;
    do {
      const page: Awaited<ReturnType<typeof listCustomersWithWorkAcross>> =
        await listCustomersWithWorkAcross(
          who,
          read(who),
          { limit: 2, cursor, ...filter },
          NOW,
          front,
        );
      seen.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return seen;
  };

  it('finds the same customers in the same order however little of it is read at first', async () => {
    // These see this run's own customers alone, so the view can be read without a search, which
    // starts from the customers it finds. One thing of each kind is never enough for a page here.
    for (const who of [caller, colleague, lead1, leadOfTwo]) {
      const all = (await withWork(who)).items;
      expect(all.length).toBeGreaterThan(0);
      for (const front of [1, 3, 120]) {
        const seen = await paged(who, front);
        expect({ front, seen: names(seen) }).toEqual({ front, seen: names(all) });
        expect(seen.map((row) => [row.open, row.openCount])).toEqual(
          all.map((row) => [row.open, row.openCount]),
        );
      }
    }
  });

  it('is narrowed by a filter as the search is', async () => {
    for (const filter of [{ type: 'dealer' }, { type: 'farm' }, { ownerId: caller.id }]) {
      expect(names(await paged(leadOfTwo, 1, filter))).toEqual(
        names((await withWork(leadOfTwo, filter)).items),
      );
    }
  });
});

describe('work with a customer the reader may not open', () => {
  it('is not counted and has no place in the list', async () => {
    // The project is this engineer's; its customer is a caller's.
    const engineer = await createTestPrincipal('field_engineer', [1]);
    const before = await asMigrator(
      (m) => m<{ owner_id: string }[]>`select owner_id from projects where fy = ${FY}`,
    );
    const given = (ownerId: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          // Who may be given a project is asked by its own trigger, and not what is tried here.
          await tx`set local session_replication_role = replica`;
          await tx`update projects set owner_id = ${ownerId} where fy = ${FY}`;
        }),
      );
    await given(engineer.id);
    const seen = await asPrincipal(engineer, async ({ tx }) => ({
      projects: (await tx.execute(sql`select 1 from projects where fy = ${FY}`)).length,
      customers: (
        await tx.execute(
          sql`select 1 from account_entities where account_id = ${account.ordered ?? ''}`,
        )
      ).length,
    }));
    expect(seen).toEqual({ projects: 1, customers: 0 });
    const read1 = read(engineer);
    const views = await countCustomerViewsAcross(engineer, read1, {});
    const page = await listCustomersWithWorkAcross(engineer, read1, {}, NOW);
    expect(views.find((v) => v.view === 'with_work')?.count).toBe(0);
    expect([page.items, page.nextCursor]).toEqual([[], null]);
    await given(before[0]?.owner_id ?? '');
  });
});

describe('the views’ counts', () => {
  it('are what each view lists, for each reader and under each filter', async () => {
    for (const who of [caller, colleague, lead1, leadOfTwo, abroad, gm]) {
      for (const filter of [{}, { ownerId: caller.id }, { type: 'farm' }, { type: 'dealer' }]) {
        const shown = await counts(who, filter);
        const listed = async (input: object) => {
          const page = await listCustomersAcross(
            who,
            read(who),
            { q: tag, limit: 100, ...filter, ...input },
            NOW,
          );
          return page.items.length;
        };
        expect({ filter, all: shown.all, work: shown.with_work }).toEqual({
          filter,
          all: await listed({}),
          work: (await withWork(who, { limit: 100, ...filter })).items.length,
        });
        const type = 'type' in filter ? filter.type : 'dealer';
        expect(shown.dealers).toBe(type === 'dealer' ? await listed({ type: 'dealer' }) : 0);
      }
    }
  });

  it('stop at a number and say that there are more, in one company and over two', async () => {
    const upTo = async (who: Principal, most: number) =>
      Object.fromEntries(
        (await countCustomerViewsAcross(who, read(who), {}, most)).map((v) => [
          v.view,
          [v.count, v.more],
        ]),
      );
    const whole = await upTo(caller, 1000);
    expect(whole).toMatchObject({ with_work: [5, false], dealers: [1, false] });
    expect(whole.all?.[1]).toBe(false);
    expect(whole.all?.[0]).toBeGreaterThan(5);
    // One customer holds three of the open things, and still counts once.
    expect(await upTo(caller, 5)).toEqual({ ...whole, all: [5, true] });
    expect(await upTo(caller, 1)).toEqual({
      with_work: [1, true],
      dealers: [1, false],
      all: [1, true],
    });
    const two = await upTo(leadOfTwo, 5);
    expect(two).toMatchObject({ with_work: [5, true], all: [5, true] });
  });

  it('come with the views each role is offered', () => {
    const views = Object.fromEntries(
      ROLE_SEED.filter(({ key }) => !/^(agent|system):/.test(key)).map(({ key }) => [
        key,
        customerViewsOf(principalFor(key, [1])).join(' '),
      ]),
    );
    expect(views).toMatchInlineSnapshot(`
      {
        "accounts": "with_work dealers all",
        "executive": "with_work dealers all may_be_same",
        "field_engineer": "with_work dealers all",
        "general_manager": "with_work dealers all may_be_same",
        "hr_admin": "dealers all",
        "inventory_manager": "dealers all",
        "project_manager": "with_work dealers all",
        "sales_team_lead": "with_work dealers all may_be_same",
        "store_manager": "with_work dealers all",
        "tele_caller_cc": "with_work dealers all",
        "tele_caller_lc": "with_work dealers all",
      }
    `);
  });
});

describe('a row of the list', () => {
  it('says the last contact, and the lead a call is logged on where one may be made', async () => {
    const at = ago(0.25);
    await asMigrator(
      (
        m,
      ) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                 disposition_id, attempt_no, started_at)
        select ${newId()}, 1, ${leadId.fresh ?? ''}, ${caller.id}, 'outbound', 'manual', d.id, 1, ${at}
          from call_dispositions d
         where d.entity_id is null and d.segment is null and d.archived_at is null
         order by d.position limit 1`,
    );
    const row = async (who: Principal, key: string) => {
      const page = await asPrincipal(who, (ctx) => listCustomers(ctx, { q: tag }, NOW));
      return page.items.find((r) => r.accountId === account[key]);
    };
    expect(await row(caller, 'fresh')).toMatchObject({
      lastContact: { kind: 'call', at: at.toISOString() },
      callBlock: null,
      callLeadId: leadId.fresh,
      village: 'Village fresh',
    });
    // A closed lead takes no call, a dealer without a number has none, and Accounts log none.
    expect(await row(caller, 'done')).toMatchObject({ callLeadId: null, open: null, openCount: 0 });
    expect(await row(caller, 'dealer')).toMatchObject({ callBlock: 'no_number', callLeadId: null });
    const accounts = await createTestPrincipal('accounts', [1]);
    expect(await row(accounts, 'fresh')).toMatchObject({ callLeadId: null, callBlock: null });
    await asMigrator(
      (m) => m`update contact_phones set is_dnd = true where e164 = ${`+91${phones.later ?? ''}`}`,
    );
    expect(await row(caller, 'later')).toMatchObject({ callBlock: 'on_dnd' });
    expect(JSON.stringify(await row(caller, 'later'))).not.toContain(phones.later);
  });

  it('is not there for a customer who was joined with another', async () => {
    await customer('twice', caller, 1, { created_at: ago(2) });
    // Without words, since a search looks at no closed record in the first place.
    const listed = async () =>
      names((await asPrincipal(caller, (ctx) => listCustomers(ctx, { limit: 200 }, NOW))).items);
    const every = async () =>
      (await countCustomerViewsAcross(caller, read(caller), {})).find((v) => v.view === 'all')
        ?.count ?? 0;
    const before = await every();
    expect(await listed()).toContain('twice');
    await asPrincipal(gm, (context) =>
      runCommand(
        mergeCustomers,
        { context, audit, outbox },
        { entityId: 1, keptAccountId: account.done, mergedAccountId: account.twice },
      ),
    );
    expect(await listed()).not.toContain('twice');
    expect(await every()).toBe(before - 1);
    await asPrincipal(gm, async (context) => {
      const [merge] = (await context.tx.execute(
        sql`select id from customer_merges where merged_account_id = ${account.twice}`,
      )) as unknown as { id: string }[];
      return runCommand(
        unmergeCustomers,
        { context, audit, outbox },
        { entityId: 1, mergeId: merge?.id },
      );
    });
    // Out of the views the other cases count.
    await asMigrator(
      (m) => m`update opportunities set state = 'lost' where id = ${leadId.twice ?? ''}`,
    );
  });

  it('carries the main number’s last four digits, and no field the screen does not show', async () => {
    const page = await asPrincipal(caller, (ctx) => listCustomers(ctx, { q: tag }, NOW));
    const fresh = page.items.find((r) => r.accountId === account.fresh);
    expect(fresh?.phoneLast4).toBe(phones.fresh?.slice(-4));
    expect(page.items.find((r) => r.accountId === account.dealer)?.phoneLast4).toBeNull();
    expect(fresh).not.toHaveProperty('contactName');
    expect(fresh).not.toHaveProperty('openLeads');
  });

  it('offers no call to a number that is on the list by a colleague’s record, and marks it on the page', async () => {
    const e164 = `+91${testPhone()}`;
    const number = (key: string, onDnd: boolean) =>
      asMigrator(
        (m) => m`update contact_phones p set e164 = ${e164}, is_dnd = ${onDnd}
                   from account_contacts ac
                  where ac.contact_id = p.contact_id and ac.account_id = ${account[key] ?? ''}`,
      );
    await number('called', false);
    await number('colleagues', true);
    const input = { accountId: account.called, entityId: 1 };
    const page = await asPrincipal(caller, (ctx) => listCustomers(ctx, { q: tag }, NOW));
    expect(page.items.find((r) => r.accountId === account.called)?.callBlock).toBe('on_dnd');
    const { header, people } = await inCompany(caller, 1, async (ctx) => ({
      header: await loadCustomerHeader(ctx, input, NOW),
      people: await loadCustomerPeople(ctx, input),
    }));
    expect(header.callBlock).toBe('on_dnd');
    expect(people.contacts.flatMap((c) => c.phones.map((p) => p.isDnd))).toEqual([true]);
    await number('colleagues', false);
  });

  it('shows a dispatcher the orders without their prices, and no lead', async () => {
    const store = await createTestPrincipal('inventory_manager', [1]);
    const page = await asPrincipal(store, (ctx) => listCustomers(ctx, { q: tag }, NOW));
    const open: Record<string, string | null> = Object.fromEntries(
      page.items.map((row): [string, string | null] => [
        names([row])[0] ?? '',
        row.open?.kind ?? null,
      ]),
    );
    expect(open).toMatchObject({ ordered: 'order', dealer: 'order', called: null });
  });
});

describe('a customer’s page by view', () => {
  const parts = async (who: Principal, key: string, entityId = 1) => {
    const input = { accountId: account[key], entityId };
    return inCompany(who, entityId, async (ctx) => ({
      whole: await loadAccount360(ctx, input),
      header: await loadCustomerHeader(ctx, input, NOW),
      open: await loadCustomerOpen(ctx, input, NOW),
      sales: await loadCustomerSales(ctx, input),
      people: await loadCustomerPeople(ctx, input),
    }));
  };

  it('says together what the page as a whole said, for each who opens it', async () => {
    const accounts = await createTestPrincipal('accounts', [1]);
    const store = await createTestPrincipal('inventory_manager', [1]);
    const executive = await createTestPrincipal('executive', [1, 2, 3, 4]);
    for (const who of [caller, lead1, leadOfTwo, gm, accounts, store, executive]) {
      for (const key of ['ordered', 'dealer', 'done']) {
        const { whole, header, open, sales, people } = await parts(who, key);
        expect(header).toMatchObject({
          accountId: whole.account.id,
          entityId: whole.entityId,
          otherEntityIds: whole.otherEntityIds,
          name: whole.account.name,
          type: whole.account.type,
          village: whole.sites[0]?.village ?? null,
          canEdit: whole.canEdit,
          canWorkLeads: whole.canWorkLeads,
          canSetTier: whole.canSetTier,
          canChangeDealer: whole.canChangeDealer,
          canQuote: whole.canQuote,
          canOrder: whole.canOrder,
          readsLeads: whole.readsLeads,
        });
        expect(header.owner?.name ?? null).toBe(whole.ownerName);
        expect(sales).toEqual({
          quotes: whole.quotes,
          orders: whole.orders,
          ordersWithoutPrices: whole.ordersWithoutPrices,
        });
        expect(people).toMatchObject({
          contacts: whole.contacts,
          sites: whole.sites,
          consents: whole.consents,
          tags: whole.tags,
          callOptOut: whole.callOptOut,
        });
        expect(open.tasks).toEqual(whole.tasks);
        expect(open.leads).toEqual(whole.leads);
        // Every lead that is not closed is among the open work.
        expect(open.work.flatMap((w) => (w.kind === 'lead' ? [w.id] : [])).sort()).toEqual(
          whole.leads
            .filter((l) => l.state === 'open' || l.state === 'nurture')
            .map((l) => l.id)
            .sort(),
        );
      }
    }
  });

  it('offers a change of the price list to whoever may set it alone', async () => {
    const roles = ['executive', 'general_manager', 'sales_team_lead', 'accounts'] as const;
    const may = await Promise.all(
      roles.map(async (role) => {
        const who = await createTestPrincipal(role, role === 'executive' ? [1, 2, 3, 4] : [1], {
          ...(role === 'sales_team_lead' ? { teamId: lead1.teamId } : {}),
        });
        return (await parts(who, 'called')).header.canSetTier;
      }),
    );
    expect(may).toEqual([true, false, false, false]);
  });

  it('lists what is open as the list’s row has it, the most pressing first', async () => {
    for (const who of [gm, caller]) {
      const row = (await withWork(who)).items.find((r) => r.accountId === account.ordered);
      const { open, header } = await parts(who, 'ordered');
      expect(header).toMatchObject({ open: row?.open, openCount: row?.openCount });
      expect(open.work[0]).toEqual(row?.open);
      expect(open.work).toHaveLength(row?.openCount ?? -1);
    }
    const { open } = await parts(gm, 'ordered');
    expect(open.work.map((w) => w.kind)).toEqual(['project', 'order', 'lead']);
    expect(open.contact).toMatchObject({ phoneLast4: phones.ordered?.slice(-4) });
    expect(open.site).toMatchObject({ village: 'Village ordered' });
  });

  it('is missing for who cannot read the customer, and refused to agents and other companies', async () => {
    const input = { accountId: account.called, entityId: 1 };
    const agent = principalFor('agent:copilot', [1], { id: AGENT_PRINCIPAL_IDS['agent:copilot'] });
    const gm2 = await createTestPrincipal('general_manager', [2]);
    const everyPart: ((ctx: RequestContext, input: unknown) => Promise<unknown>)[] = [
      loadCustomerHeader,
      loadCustomerOpen,
      loadCustomerSales,
      loadCustomerPeople,
    ];
    for (const part of everyPart) {
      for (const who of [colleague, gm2]) {
        await expect(asPrincipal(who, (ctx) => part(ctx, input))).rejects.toMatchObject({
          code: 'not_found',
          details: { reason: 'account_missing' },
        });
      }
      await expect(asPrincipal(agent, (ctx) => part(ctx, input))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(withWork(agent)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(counts(agent)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the history', () => {
  const history = (who: Principal, input: object) =>
    asPrincipal(who, (ctx) =>
      listTimeline(ctx, { entityId: 1, accountId: account.called, limit: 100, ...input }),
    );

  it('is filtered by kind, and by the words of a note, a person or an outcome', async () => {
    await asPrincipal(caller, (context) =>
      runCommand(
        addNote,
        { context, audit, outbox },
        {
          entityId: 1,
          accountId: account.called,
          opportunityId: leadId.called,
          body: 'Wants the pump before the 100% rains',
        },
      ),
    );
    const all = await history(caller, {});
    const notes = await history(caller, { kind: 'notes' });
    expect(notes.items.map((row) => row.body)).toEqual(['Wants the pump before the 100% rains']);
    expect((await history(caller, { kind: 'leads' })).items.map((row) => row.type)).toContain(
      'lead_created',
    );
    expect((await history(caller, { kind: 'calls' })).items).toEqual([]);
    for (const q of ['PUMP before', '100%']) {
      expect((await history(caller, { q })).items.map((row) => row.type)).toEqual(['note']);
    }
    // A person's name finds what they did, and a wildcard is only itself.
    const [name] = all.items.map((row) => row.actorName ?? '');
    expect((await history(caller, { q: name })).items).toHaveLength(all.items.length);
    expect((await history(caller, { q: '%_' })).items).toEqual([]);
    expect((await history(caller, { q: 'pump', kind: 'leads' })).items).toEqual([]);
  });

  it('finds nothing in a customer the reader cannot open', async () => {
    expect((await history(colleague, { q: 'pump' })).items).toEqual([]);
  });
});
