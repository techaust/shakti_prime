import {
  newId,
  type ExportReportInput,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestTeam,
  createTestUser,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { principalForEntity, resolvePrincipalFromGrants, type UserAccess } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The reports of a person whose roles differ by company (docs/runs/phase7/vs-insight.md), at the
// server actions themselves: a manager of one company who leads a team, or takes calls, in another,
// with both in view. A report is of one company, and shows there what their role in that company
// shows: never more, and never less without a word. The page's figures, its rows, the earlier days
// and the download alike. The people are real rows and their rights come from the database as a
// sign-in's do; only the request around the action is a stand-in.

const request = vi.hoisted(
  (): { who: { principal: Principal; access: UserAccess } | undefined } => ({
    who: undefined,
  }),
);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.who?.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.who?.principal),
  currentPrincipalIn: (entityId: number) =>
    Promise.resolve(
      request.who && principalForEntity(request.who.principal, request.who.access, entityId),
    ),
  currentSession: () => Promise.resolve(request.who),
  forgetPrincipal: () => Promise.resolve(),
}));

const {
  exportReport,
  readJobCostsAgainstBudget,
  readLeadsAndOrders,
  readLeadsAndOrdersBefore,
  readOrdersConfirmed,
  readReportBefore,
  readReportPage,
} = await import('../src/actions/reports');
const { setTarget, targetsGrid } = await import('../src/actions/targets');

/** The company they manage, the one they have a smaller role in, and one they have none in. */
const MANAGED = 2;
const LED = 3;
const NONE = 4;

// Ten days of a year no other suite uses, drawn for each run, and the ten days before them.
const YEAR = 2200 + Math.floor(Math.random() * 7000);
const FROM = `${String(YEAR)}-06-11`;
const TO = `${String(YEAR)}-06-20`;
const NOW_DAY = `${String(YEAR)}-06-15T12:00:00+05:30`;
const EARLIER_DAY = `${String(YEAR)}-06-05T12:00:00+05:30`;

/** What each sale is worth tells whose it is when they are added up. */
const WORTH = { managed: 100_000, team: 10, others: 1_000 } as const;

interface Who {
  principal: Principal;
  access: UserAccess;
}
type Held = Parameters<typeof createTestUser>[0];

const made: Record<'leads' | 'quotes' | 'orders' | 'loans', string[]> = {
  leads: [],
  quotes: [],
  orders: [],
  loans: [],
};
let team: string;
/** A caller of the company they manage, one of their team, and one of the other team. */
let callers: { managed: string; team: string; others: string };
/** People of one company alone, whose answers are what that company's role shows. */
let manager: Who;
let accountant: Who;
let leadsManager: Who;
let teamLead: Who;
/** The person asked about: a manager in one company, a team lead in the other. */
let managerAndLead: (viewing?: number) => Promise<Who>;
let managerAndCaller: (viewing?: number) => Promise<Who>;
let accountantAndLead: (viewing?: number) => Promise<Who>;

/** A person holding these roles; who they are with every company in view, or with one chosen. */
async function person(roles: Held): Promise<(viewing?: number) => Promise<Who>> {
  const { id } = await createTestUser(roles, { twoFactorEnabled: true });
  return async (viewing) => {
    const found = resolvePrincipalFromGrants(id, await loadUserGrants(id), viewing);
    if (found.kind !== 'principal') throw new Error(`no principal: ${found.kind}`);
    return { principal: found.principal, access: found.access };
  };
}
const only = async (entityId: number, roleKey: StaffRoleKey, teamId?: string): Promise<Who> =>
  (await person([{ entityId, roleKey, ...(teamId === undefined ? {} : { teamId }) }]))();

/** A lead made that day with its sent quote, confirmed order and loan. */
async function sale(
  entityId: number,
  owner: string,
  teamId: string,
  day: string,
  worth: number,
): Promise<void> {
  const [account, lead, quote, order, loan] = [newId(), newId(), newId(), newId(), newId()];
  made.leads.push(lead);
  made.quotes.push(quote);
  made.orders.push(order);
  made.loans.push(loan);
  const fy = `${String(YEAR)}-${String((YEAR + 1) % 100).padStart(2, '0')}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'Report companies customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                 team_id, created_by, created_at)
        select ${lead}, ${entityId}, ${account}, p.id, ${stageId(1, 1)}, ${owner}, ${teamId},
               ${owner}, ${day}
          from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                 accepted_via, sent_at, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                 created_by, created_at)
        values (${quote}, ${entityId}, ${`COMPANIES/${quote}`}, ${fy}, ${lead}, ${account},
                ${tierId('retail')}, ${newId()}, 'none', '08', 'intra',
                ${day}::timestamptz + interval '9 days', 'accepted', 'whatsapp_reply', ${day},
                ${worth}, 0, 0, 0, 0, 0, ${worth}, ${owner}, ${day})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at,
                 confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                 created_by, created_at)
        values (${order}, ${entityId}, ${`COMPANIES/${order}`}, ${fy}, ${quote}, ${lead}, ${account},
                'farm', ${tierId('retail')}, '08', 'intra', 'confirmed', ${day}, ${owner},
                ${worth}, 0, 0, 0, 0, 0, ${worth}, ${owner}, ${day})`;
      await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name,
                 amount, state, state_changed_at, created_at, created_by)
        values (${loan}, ${entityId}, ${account}, ${order}, 'Report Bank', ${worth}, 'applied',
                now() - interval '5 days', ${day}, ${owner})`;
    }),
  );
}

beforeAll(async () => {
  team = await createTestTeam(LED, 'report companies team');
  const otherTeam = await createTestTeam(LED, 'report companies other team');
  const managedTeam = await createTestTeam(MANAGED, 'report companies managed team');
  manager = await only(MANAGED, 'general_manager');
  accountant = await only(MANAGED, 'accounts');
  leadsManager = await only(LED, 'general_manager');
  teamLead = await only(LED, 'sales_team_lead', team);
  const lead = { entityId: LED, roleKey: 'sales_team_lead', teamId: team } as const;
  managerAndLead = await person([{ entityId: MANAGED, roleKey: 'general_manager' }, lead]);
  accountantAndLead = await person([{ entityId: MANAGED, roleKey: 'accounts' }, lead]);
  managerAndCaller = await person([
    { entityId: MANAGED, roleKey: 'general_manager' },
    { entityId: LED, roleKey: 'tele_caller_cc', teamId: team },
  ]);
  const caller = async (entityId: number, teamId: string) =>
    (await only(entityId, 'tele_caller_cc', teamId)).principal.id;
  const sellers = [
    { entityId: MANAGED, teamId: managedTeam, worth: WORTH.managed, now: 4, earlier: 3 },
    { entityId: LED, teamId: team, worth: WORTH.team, now: 2, earlier: 1 },
    { entityId: LED, teamId: otherTeam, worth: WORTH.others, now: 3, earlier: 2 },
  ];
  const owners: string[] = [];
  for (const { entityId, teamId, worth, now, earlier } of sellers) {
    const owner = await caller(entityId, teamId);
    owners.push(owner);
    for (let i = 0; i < now; i += 1) await sale(entityId, owner, teamId, NOW_DAY, worth);
    for (let i = 0; i < earlier; i += 1) await sale(entityId, owner, teamId, EARLIER_DAY, worth);
  }
  const [managed = '', ofTeam = '', others = ''] = owners;
  callers = { managed, team: ofTeam, others };
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from customer_loans where id = any(${made.loans}::uuid[])`;
      await tx`delete from sales_orders where id = any(${made.orders}::uuid[])`;
      await tx`delete from quotes where id = any(${made.quotes}::uuid[])`;
      await tx`delete from opportunities where id = any(${made.leads}::uuid[])`;
    }),
  );
  await Promise.all([closeDb(), closeAuthDb(), closeOutboxDb()]);
});

type Answer = { ok: true; data: unknown } | { ok: false; error: string };

const dates = { from: FROM, to: TO };
const page = (entityId: number, filters: object = {}) => ({
  entityId,
  period: 'dates',
  filters: { ...dates, ...filters },
});
const file = (input: ExportReportInput) => exportReport(input);

/** Everything a report of leads, quotes or loans answers: its page, the days before, its file. */
const SALES: Record<string, (entityId: number) => Promise<Answer>> = {
  'leads by source': (e) => readLeadsAndOrders(page(e)),
  'leads by campaign': (e) => readLeadsAndOrders(page(e, { groupBy: 'campaign' })),
  'leads by caller': (e) => readLeadsAndOrders(page(e, { groupBy: 'caller' })),
  'leads by business line': (e) => readLeadsAndOrders(page(e, { groupBy: 'segment' })),
  'leads, the days before': (e) => readLeadsAndOrdersBefore(page(e)),
  'leads, the orders confirmed in the days': (e) => readOrdersConfirmed(page(e)),
  'quotes by caller': (e) =>
    readReportPage({ report: 'quote_to_order', ...page(e, { groupBy: 'caller' }) }),
  'quotes, the days before': (e) => readReportBefore({ report: 'quote_to_order', ...page(e) }),
  loans: (e) => readReportPage({ report: 'loan_status', ...page(e) }),
  'the file of leads': (e) =>
    file({ report: 'funnel', entityId: e, filters: { ...dates, groupBy: 'caller' } }),
  'the file of orders by campaign': (e) => file({ report: 'ad_roi', entityId: e, filters: dates }),
  'the file of quotes': (e) =>
    file({ report: 'quote_to_order', entityId: e, filters: { ...dates, groupBy: 'caller' } }),
  'the file of loans': (e) => file({ report: 'loan_status', entityId: e, filters: dates }),
};

/** What a manager reads and a team lead does not. */
const COMPANY: Record<string, (entityId: number) => Promise<Answer>> = {
  delivery: (e) => readReportPage({ report: 'fulfilment', ...page(e) }),
  'delivery, the days before': (e) => readReportBefore({ report: 'fulfilment', ...page(e) }),
  'project steps': (e) => readReportPage({ report: 'project_cycle', ...page(e) }),
  'project steps, the days before': (e) =>
    readReportBefore({ report: 'project_cycle', ...page(e) }),
  subsidies: (e) => readReportPage({ report: 'subsidy_status', ...page(e) }),
  'the file of delivery': (e) => file({ report: 'fulfilment', entityId: e, filters: dates }),
  'the file of project steps': (e) =>
    file({ report: 'project_cycle', entityId: e, filters: dates }),
  'the file of subsidies': (e) => file({ report: 'subsidy_status', entityId: e, filters: dates }),
};

/** What only the holders of costs read. */
const COSTS: Record<string, (entityId: number) => Promise<Answer>> = {
  'job costs': (e) => readJobCostsAgainstBudget(page(e, { view: 'job' })),
  'the file of job costs': (e) =>
    file({ report: 'job_cost_variance', entityId: e, filters: { ...dates, view: 'job' } }),
};
const EVERY = { ...SALES, ...COMPANY, ...COSTS };

async function ask(who: Who, read: (entityId: number) => Promise<Answer>, entityId: number) {
  request.who = who;
  try {
    const answer = await read(entityId);
    // Which companies were in view differs between them, and what was read must not.
    return answer.ok ? { ...answer, inView: undefined } : answer;
  } finally {
    request.who = undefined;
  }
}
const REFUSED = { ok: false, error: 'forbidden' };

describe('what the people of one company read', () => {
  it('differs, so that an answer tells whose rights it was read with', async () => {
    const totals = async (who: Who, entityId: number) => {
      const now = await ask(who, (e) => readLeadsAndOrders(page(e)), entityId);
      const before = await ask(who, (e) => readLeadsAndOrdersBefore(page(e)), entityId);
      return [now, before].map((a) => {
        if (!a.ok) throw new Error(a.error);
        const { leads, ordersValue } = (
          a.data as { totals: { leads: number; ordersValue: string } }
        ).totals;
        return [leads, ordersValue];
      });
    };
    expect(await totals(manager, MANAGED)).toEqual([
      [4, '400000.00'],
      [3, '300000.00'],
    ]);
    expect(await totals(teamLead, LED)).toEqual([
      [2, '20.00'],
      [1, '10.00'],
    ]);
    expect(await totals(leadsManager, LED)).toEqual([
      [5, '3020.00'],
      [3, '2010.00'],
    ]);
  });
});

describe('a manager of one company who leads a team in another', () => {
  for (const [name, read] of Object.entries(SALES)) {
    it(`${name}: of the company of their team, their team's and no more`, async () => {
      const expected = await ask(teamLead, read, LED);
      expect(expected.ok).toBe(true);
      // The manager of that company is answered more, so the same answer is a narrower one.
      expect(await ask(leadsManager, read, LED)).not.toEqual(expected);
      expect(await ask(await managerAndLead(), read, LED)).toEqual(expected);
      expect(await ask(await managerAndLead(LED), read, LED)).toEqual(expected);
    });

    it(`${name}: of the company they manage, all of it, whichever companies are in view`, async () => {
      const expected = await ask(manager, read, MANAGED);
      expect(expected.ok).toBe(true);
      expect(await ask(await managerAndLead(MANAGED), read, MANAGED)).toEqual(expected);
      expect(await ask(await managerAndLead(), read, MANAGED)).toEqual(expected);
    });
  }

  for (const [name, read] of Object.entries(COMPANY)) {
    it(`${name}: of the company they manage, what its manager reads`, async () => {
      const expected = await ask(manager, read, MANAGED);
      expect(expected.ok).toBe(true);
      expect(await ask(await managerAndLead(), read, MANAGED)).toEqual(expected);
    });
  }

  for (const [name, read] of Object.entries({ ...COMPANY, ...COSTS })) {
    it(`${name}: refused of the company of their team, as to every team lead`, async () => {
      expect(await ask(teamLead, read, LED)).toEqual(REFUSED);
      expect(await ask(await managerAndLead(), read, LED)).toEqual(REFUSED);
      expect(await ask(await managerAndLead(LED), read, LED)).toEqual(REFUSED);
    });
  }
});

describe('the targets of a manager of one company who leads a team in another (review F5)', () => {
  const grid = (entityId: number) => targetsGrid({ entityId });
  /** Whom the grid lists, by who they are. */
  const listed = async (who: Who, entityId: number): Promise<string[]> => {
    const answer = await ask(who, grid, entityId);
    if (!answer.ok) throw new Error(answer.error);
    return (answer.data as { rows: { id: string }[] }).rows.map((row) => row.id);
  };
  const set = (who: Who, subjectId: string, entityId: number) =>
    ask(
      who,
      (e) =>
        setTarget({
          entityId: e,
          scope: 'caller',
          subjectId,
          metric: 'calls',
          period: 'month',
          startsOn: '2026-01-01',
          value: 600,
        }),
      entityId,
    );

  it('are of everybody in the company they manage, whichever companies are in view', async () => {
    const everybody = await listed(manager, MANAGED);
    expect(everybody).toContain(callers.managed);
    expect(await listed(await managerAndLead(MANAGED), MANAGED)).toEqual(everybody);
    expect(await listed(await managerAndLead(), MANAGED)).toEqual(everybody);
  });

  it('are of their team alone where they lead one', async () => {
    const theirs = await listed(teamLead, LED);
    expect(theirs).toContain(callers.team);
    expect(theirs).not.toContain(callers.others);
    expect(await listed(await managerAndLead(), LED)).toEqual(theirs);
    expect(await listed(await managerAndLead(LED), LED)).toEqual(theirs);
  });

  it('are set for whom their role in that company sets them, and for nobody else', async () => {
    const both = await managerAndLead();
    expect(await set(both, callers.managed, MANAGED)).toMatchObject({ ok: true });
    expect(await set(both, callers.team, LED)).toMatchObject({ ok: true });
    const refused = await set(teamLead, callers.others, LED);
    expect(refused.ok).toBe(false);
    expect(await set(both, callers.others, LED)).toEqual(refused);
  });
});

describe('a manager of one company who takes calls in another', () => {
  for (const [name, read] of Object.entries(EVERY)) {
    it(`${name}: refused of the company they take calls in`, async () => {
      expect(await ask(await managerAndCaller(), read, LED)).toEqual(REFUSED);
      expect(await ask(await managerAndCaller(LED), read, LED)).toEqual(REFUSED);
    });
  }
});

describe('the Accounts of one company who leads a team in another', () => {
  for (const [name, read] of Object.entries(COSTS)) {
    it(`${name}: of the company whose costs they read, and refused of the other`, async () => {
      const expected = await ask(accountant, read, MANAGED);
      expect(expected.ok).toBe(true);
      expect(await ask(await accountantAndLead(MANAGED), read, MANAGED)).toEqual(expected);
      expect(await ask(await accountantAndLead(), read, MANAGED)).toEqual(expected);
      expect(await ask(await accountantAndLead(), read, LED)).toEqual(REFUSED);
      expect(await ask(await accountantAndLead(LED), read, LED)).toEqual(REFUSED);
    });
  }
});

describe('a company the request does not cover', () => {
  for (const [name, read] of Object.entries(EVERY)) {
    it(`${name}: refused where they have no role`, async () => {
      for (const who of [managerAndLead, accountantAndLead]) {
        expect(await ask(await who(), read, NONE)).toEqual(REFUSED);
      }
    });

    it(`${name}: refused of a company they have a role in, while the other alone is in view`, async () => {
      for (const who of [managerAndLead, accountantAndLead]) {
        expect(await ask(await who(LED), read, MANAGED)).toEqual(REFUSED);
        expect(await ask(await who(MANAGED), read, LED)).toEqual(REFUSED);
      }
    });
  }
});
