import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type RecordSizingInput,
  type STAFF_ROLE_KEYS,
  type TeamDto,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveTeam, createTeam } from '../../src/commands/admin/teams';
import { logCall } from '../../src/commands/calls/log-call';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { createLead } from '../../src/commands/crm/create-lead';
import { nurtureOpportunity } from '../../src/commands/crm/nurture-opportunity';
import { reassignAllLeads } from '../../src/commands/crm/reassign-all';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { completeTask, createTask } from '../../src/commands/crm/tasks';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// Work about a lead goes with the lead (docs/05-database.md §4.1): an open task or inbox item is on
// its lead's team whoever holds it, so whoever reads the lead for the team reads what is to be done
// on it. First the cases a review found by hand, then random changes of team, role, owner and
// archiving, with the rule asked after each. The rows are this file's own, in company 4.

vi.setConfig({ testTimeout: 120_000 });
afterAll(closeDb);

const E = 4;
const OTHER = 3;
const RUN = testTag(6);

type StaffRole = (typeof STAFF_ROLE_KEYS)[number];

let exec: Principal;
let gm: Principal;
beforeAll(async () => {
  exec = await createTestExecutive();
  gm = await createTestPrincipal('general_manager', [E]);
});

function run<T = unknown>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

/** The reason a command was refused with, or undefined when it was done. */
const refusal = (work: Promise<unknown>): Promise<string | undefined> =>
  work.then(
    () => undefined,
    (e: unknown) => {
      const reason = (e as { details?: { reason?: string } }).details?.reason;
      if (reason === undefined) throw e;
      return reason;
    },
  );

const newTeam = async (label: string) =>
  (await run<TeamDto>(exec, createTeam, { entityId: E, name: `${label} ${RUN} ${testTag(4)}` })).id;

const giveRole = (userId: string, roleKey: StaffRole, teamId?: string | null, entityId = E) =>
  run(exec, setUserRoles, {
    userId,
    entityRoles: [{ entityId, roleKey, ...(teamId === undefined ? {} : { teamId }) }],
  });

async function person(roleKey: StaffRole, teamId: string | null): Promise<string> {
  const user = await createTestUser([{ entityId: E, roleKey }]);
  await giveRole(user.id, roleKey, teamId);
  return user.id;
}

/** The person as their next sign-in in the company resolves them, from their grants. */
async function signedIn(userId: string): Promise<Principal> {
  const outcome = resolvePrincipalFromGrants(userId, await loadUserGrants(userId), E);
  if (outcome.kind !== 'principal') throw new Error(`not signed in: ${outcome.kind}`);
  return outcome.principal;
}

async function newLead(owner: string): Promise<{ id: string; account: string }> {
  const made = await run<{ id: string; account: { id: string } }>(
    await signedIn(owner),
    createLead,
    {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Work customer ${testTag(6)}`, phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `Village ${testTag(6)}`, pin: '303338' },
    },
  );
  return { id: made.id, account: made.account.id };
}

const newTask = async (by: Principal, lead: string, assigneeId?: string) =>
  (
    await run<{ id: string }>(by, createTask, {
      entityId: E,
      opportunityId: lead,
      kind: 'follow_up',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      ...(assigneeId === undefined ? {} : { assigneeId }),
    })
  ).id;

/** An item in the inbox of `assignee`, on their team, as every writer of one makes it. */
async function newItem(
  subject: 'opportunity' | 'account',
  subjectId: string,
  assignee: string,
): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type,
                                      subject_id, state, segment, created_by)
      select ${id}, ${E}, 'routed_work', ${assignee},
             (select team_id from user_entity_roles where user_id = ${assignee} and entity_id = ${E}),
             ${subject}, ${subjectId}, 'open', 'farmer_pumps', ${assignee}`,
  );
  return id;
}

/** Which of the leads, tasks and items the person reads, by the tables' own rules. */
async function reads(userId: string, ids: readonly string[]): Promise<string[]> {
  const list = `{${ids.join(',')}}`;
  const rows = await asPrincipal(
    await signedIn(userId),
    async ({ tx }) =>
      (await tx.execute(sql`
        select id from opportunities where id = any(${list}::uuid[])
        union all select id from tasks where id = any(${list}::uuid[])
        union all select id from inbox_items where id = any(${list}::uuid[])`)) as unknown as {
        id: string;
      }[],
  );
  return ids.filter((id) => rows.some((r) => r.id === id));
}

/** A pump sizing for a bore far deeper than any pump lifts from, so somebody must review it. */
const pastLimits = (opportunityId: string): RecordSizingInput => ({
  entityId: E,
  opportunityId,
  sizing: {
    kind: 'pump',
    inputs: {
      pumpType: 'submersible',
      drive: 'solar',
      pipeMaterial: 'hdpe',
      staticLevelM: 400,
      drawdownM: 5,
      deliveryHeightM: 2,
      pipeLengthM: 50,
      pipeInnerDiameterMm: 50,
      flowLph: 18_000,
    },
    itemId: null,
  },
});

const reviewOf = async (lead: string) => {
  const [task] = await asMigrator(
    (m) => m<{ id: string; assignee_id: string; team_id: string | null }[]>`
      select id, assignee_id, team_id from tasks
       where opportunity_id = ${lead} and kind = 'review' and state = 'open'`,
  );
  if (!task) throw new Error('no review was opened');
  return task;
};

describe('work about a lead stays with whoever reads the lead', () => {
  /** Two teams: the first with a second team lead besides the reviewer, the second with one. */
  async function twoTeams() {
    const [a, b] = [await newTeam('A'), await newTeam('B')];
    const reviewer = await person('sales_team_lead', a);
    return {
      a,
      b,
      reviewer,
      stays: await person('sales_team_lead', a),
      leadsB: await person('sales_team_lead', b),
      caller: await person('tele_caller_cc', a),
    };
  }

  it('when the reviewer of a sizing changes team, the review stays with the lead', async () => {
    const { b, reviewer, stays, leadsB, caller } = await twoTeams();
    const lead = await newLead(caller);
    await run(await signedIn(caller), recordSizing, pastLimits(lead.id));
    const review = await reviewOf(lead.id);
    expect(review.assignee_id).toBe(reviewer);
    await giveRole(reviewer, 'sales_team_lead', b);
    expect(await reads(stays, [lead.id, review.id])).toEqual([lead.id, review.id]);
    expect(await reads(leadsB, [lead.id, review.id])).toEqual([]);
  });

  it('when the caller changes team with a review open, the review comes with the lead', async () => {
    const { b, stays, leadsB, caller } = await twoTeams();
    const lead = await newLead(caller);
    await run(await signedIn(caller), recordSizing, pastLimits(lead.id));
    const review = await reviewOf(lead.id);
    await giveRole(caller, 'tele_caller_cc', b);
    expect(await reads(leadsB, [lead.id, review.id])).toEqual([lead.id, review.id]);
    expect(await reads(stays, [lead.id, review.id])).toEqual([]);
  });

  it('when all leads are moved first, a follow-up left on one stays with the lead', async () => {
    const { a, b, stays, leadsB, caller } = await twoTeams();
    const colleague = await person('tele_caller_cc', a);
    const lead = await newLead(caller);
    const followUp = await newTask(await signedIn(caller), lead.id);
    await run(await signedIn(stays), reassignAllLeads, {
      entityId: E,
      fromUserId: caller,
      toUserId: colleague,
    });
    await giveRole(caller, 'tele_caller_cc', b);
    expect(await reads(stays, [lead.id, followUp])).toEqual([lead.id, followUp]);
    expect(await reads(leadsB, [lead.id, followUp])).toEqual([]);
    // And whoever reads it can finish it.
    await run(await signedIn(stays), completeTask, { entityId: E, taskId: followUp });
  });

  it("when a team lead holds an item about a caller's lead, it stays with the lead", async () => {
    const { b, reviewer, stays, leadsB, caller } = await twoTeams();
    const lead = await newLead(caller);
    const item = await newItem('opportunity', lead.id, reviewer);
    await giveRole(reviewer, 'sales_team_lead', b);
    expect(await reads(stays, [lead.id, item])).toEqual([lead.id, item]);
    expect(await reads(leadsB, [lead.id, item])).toEqual([]);
  });

  it('when a lead is given to somebody of another team, all that is open on it goes along', async () => {
    const { b, reviewer, stays, leadsB, caller } = await twoTeams();
    const taker = await person('tele_caller_lc', b);
    const lead = await newLead(caller);
    const work = [
      await newTask(await signedIn(caller), lead.id),
      await newTask(gm, lead.id, reviewer),
      await newItem('opportunity', lead.id, caller),
    ];
    await run(gm, assignOpportunity, { entityId: E, opportunityId: lead.id, ownerId: taker });
    expect(await reads(leadsB, [lead.id, ...work])).toEqual([lead.id, ...work]);
    expect(await reads(stays, [lead.id, ...work])).toEqual([]);
  });
});

/** Waits until so many transactions are waiting on a lock, of a row or of a person's team. */
async function someoneWaits(many = 1): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from pg_locks l
         join pg_database d on d.datname = current_database()
        where not l.granted and (l.database = d.oid or l.database is null)`,
    );
    if ((row?.n ?? 0) >= many) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`fewer than ${String(many)} waited`);
}

describe('work that arrives while its person changes team ends in the new team', () => {
  const workers: Principal = {
    ...principalFor('system:workers', [E]),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
    kind: 'system',
  };

  /** Runs `arrives` while the change of the caller's team is written and not yet committed. */
  async function duringTheChange(caller: string, to: string, arrives: () => Promise<unknown>) {
    let arriving: Promise<unknown> | undefined;
    await asPrincipal(exec, async (context) => {
      await runCommand(
        setUserRoles,
        { context, audit, outbox },
        { userId: caller, entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: to }] },
      );
      arriving = arrives();
      await someoneWaits();
    });
    await arriving;
  }

  const teamsOfLeads = (owner: string) =>
    asMigrator(
      (m) => m<{ lead: string | null; customer: string | null }[]>`
        select o.team_id as lead, ae.team_id as customer from opportunities o
          join account_entities ae on ae.account_id = o.account_id and ae.entity_id = o.entity_id
         where o.owner_id = ${owner} order by o.created_at`,
    );

  it('a lead from an integration, with its item and its customer', async () => {
    const [from, to] = [await newTeam('From'), await newTeam('To')];
    const caller = await person('tele_caller_cc', from);
    const lead = {
      mode: 'create',
      channel: 'meta_ads',
      pipelineKey: 'farmer_pumps',
      ownerId: caller,
      accountType: 'farm',
      contact: { name: 'Ramesh Kumar', phone: `+91${testPhone()}` },
      routeWork: true,
    };
    await duringTheChange(caller, to, () =>
      asPrincipal(workers, ({ tx }) =>
        tx.execute(sql`select * from app.ingest_lead_write(${E}::smallint,
                                                          ${JSON.stringify(lead)}::jsonb)`),
      ),
    );
    expect([...(await teamsOfLeads(caller))]).toEqual([{ lead: to, customer: to }]);
    const items = await asMigrator(
      (m) => m`select team_id from inbox_items where assignee_id = ${caller}`,
    );
    expect([...items]).toEqual([{ team_id: to }]);
  });

  it("a missed call's callback", async () => {
    const [from, to] = [await newTeam('From'), await newTeam('To')];
    const caller = await person('tele_caller_cc', from);
    const lead = await newLead(caller);
    const due = new Date();
    due.setUTCDate(due.getUTCDate() + 1);
    due.setUTCHours(6, 0, 0, 0);
    await duringTheChange(caller, to, () =>
      asPrincipal(workers, ({ tx }) =>
        tx.execute(sql`select * from app.record_missed_call(${E}::smallint, ${newId()}::uuid,
          ${`tw${newId().replaceAll('-', '')}`}, ${lead.id}::uuid, null, now(),
          ${due.toISOString()}::timestamptz)`),
      ),
    );
    const tasks = await asMigrator(
      (m) => m`select kind, team_id from tasks where assignee_id = ${caller}`,
    );
    expect([...tasks]).toEqual([{ kind: 'callback', team_id: to }]);
  });

  it('a lead the caller was already saving, for a new customer or one another company has', async () => {
    const [from, to] = [await newTeam('From'), await newTeam('To')];
    const caller = await person('tele_caller_cc', from);
    const before = await signedIn(caller);
    const known = await run<{ account: { id: string } }>(
      await createTestPrincipal('tele_caller_cc', [OTHER]),
      createLead,
      {
        entityId: OTHER,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Known customer ${testTag(6)}`, phone: testPhone() },
        account: { type: 'farm' },
      },
    );
    await duringTheChange(caller, to, () =>
      run(before, createLead, {
        entityId: E,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Late customer ${testTag(6)}`, phone: testPhone() },
        account: { type: 'farm' },
      }),
    );
    await run(before, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      existingAccountId: known.account.id,
    });
    expect([...(await teamsOfLeads(caller))]).toEqual([
      { lead: to, customer: to },
      { lead: to, customer: to },
    ]);
  });
});

describe("work set for a lead's owner while the owner changes team", () => {
  /** A weekday inside calling hours. */
  const NOW = new Date('2026-12-21T06:30:00Z');

  /**
   * The change of team first in line for the caller's team, and the work on their lead second,
   * both held back until each has come to its first wait. Work that held the lead by then would
   * stop the change, and the change the work.
   */
  async function changeThenWork(command: AnyCommand, input: (lead: string) => Promise<object>) {
    const [from, to] = [await newTeam('From'), await newTeam('To')];
    const caller = await person('tele_caller_cc', from);
    const lead = await newLead(caller);
    const given = await input(lead.id);
    let both: Promise<PromiseSettledResult<unknown>[]> | undefined;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(
          hashtextextended(${`team-of:${String(E)}:${caller}`}, 0))`;
        const change = giveRole(caller, 'tele_caller_cc', to);
        change.catch(() => undefined);
        await someoneWaits(1);
        const work = asPrincipal(gm, (context) =>
          runCommand(command, { context, audit, outbox, now: NOW }, given),
        );
        both = Promise.allSettled([change, work]);
        await someoneWaits(2);
      }),
    );
    expect(
      (await both)?.map((r) => (r.status === 'fulfilled' ? 'done' : String(r.reason))),
    ).toEqual(['done', 'done']);
    const rows = await asMigrator(
      (m) => m<{ team: string | null; assignee: string }[]>`
        select team_id as team, assignee_id as assignee from tasks where opportunity_id = ${lead.id}`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toEqual({ team: to, assignee: caller });
  }

  it('a lead sent to nurture: both are done, and its calls are in the new team', async () => {
    await changeThenWork(nurtureOpportunity, (opportunityId) =>
      Promise.resolve({ entityId: E, opportunityId, reasonCode: 'not_reachable' }),
    );
  });

  it('an unanswered call logged for the owner: both are done, and the next call is in the new team', async () => {
    await changeThenWork(logCall, async (opportunityId) => {
      const [outcome] = await asMigrator(
        (m) => m<{ id: string }[]>`select id from call_dispositions
          where entity_id is null and segment is null and archived_at is null
            and next_action = 'retry' order by position limit 1`,
      );
      if (!outcome) throw new Error('no outcome asks for another try');
      return { entityId: E, opportunityId, dispositionId: outcome.id };
    });
  });

  it("a lead given to somebody else since it was read: the calls are the new owner's", async () => {
    const [from, to] = [await newTeam('From'), await newTeam('To')];
    const caller = await person('tele_caller_cc', from);
    const taker = await person('tele_caller_cc', to);
    const lead = await newLead(caller);
    let nurture: Promise<unknown> | undefined;
    await asPrincipal(gm, async (context) => {
      await runCommand(
        assignOpportunity,
        { context, audit, outbox },
        { entityId: E, opportunityId: lead.id, ownerId: taker },
      );
      nurture = run(gm, nurtureOpportunity, {
        entityId: E,
        opportunityId: lead.id,
        reasonCode: 'not_reachable',
      });
      await someoneWaits();
    });
    await nurture;
    const rows = await asMigrator(
      (m) => m<{ team: string | null; assignee: string }[]>`
        select team_id as team, assignee_id as assignee from tasks where opportunity_id = ${lead.id}`,
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toEqual({ team: to, assignee: taker });
  });
});

describe('admin.team.archive with work left on the team', () => {
  const archived = (teamId: string) =>
    run(exec, archiveTeam, { teamId }).then(
      () => 'archived',
      (e: unknown) => (e as { details?: unknown }).details,
    );

  it('is refused while open leads of somebody who is no longer in it are there, with their number', async () => {
    const team = await newTeam('Left');
    const leaver = await person('tele_caller_cc', team);
    await newLead(leaver);
    const won = await newLead(leaver);
    await newLead(leaver);
    await asMigrator((m) => m`update opportunities set state = 'won' where id = ${won.id}`);
    const late = await newTask(gm, won.id);
    await giveRole(leaver, 'tele_caller_cc', null, OTHER);
    expect(await archived(team)).toEqual({ reason: 'team_has_leads', inTheWay: 2 });

    // Move all leads takes them on; then the task still open on the won lead is in the way.
    const taker = await person('tele_caller_cc', await newTeam('Taker'));
    await run(gm, reassignAllLeads, { entityId: E, fromUserId: leaver, toUserId: taker });
    expect(await archived(team)).toEqual({ reason: 'team_has_work', inTheWay: 1 });
    await run(gm, completeTask, { entityId: E, taskId: late });
    expect(await archived(team)).toBe('archived');
  });
});

/** mulberry32: the same seed gives the same changes. */
function randomFrom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('random changes of team, role, owner and archiving', () => {
  const SEED = 704_660;
  const STEPS = 60;

  it(`leave no open work that a team lead of its lead cannot read (seed ${String(SEED)})`, async () => {
    const random = randomFrom(SEED);
    const pick = <T>(from: readonly T[]): T => {
      const one = from[Math.floor(random() * from.length)];
      if (one === undefined) throw new Error('nothing to pick from');
      return one;
    };
    const teams = [await newTeam('One'), await newTeam('Two'), await newTeam('Three')];
    const role = new Map<string, StaffRole>();
    for (const [roleKey, team] of [
      ['sales_team_lead', 0],
      ['sales_team_lead', 0],
      ['sales_team_lead', 1],
      ['tele_caller_cc', 0],
      ['tele_caller_cc', 1],
      ['tele_caller_lc', 2],
    ] as const) {
      role.set(await person(roleKey, teams[team] ?? null), roleKey);
    }
    const people = [...role.keys()];
    /** Who holds a role in the company now; the others work in another one meanwhile. */
    const here = new Set(people);
    const present = () => people.filter((p) => here.has(p));
    const leads: { id: string; account: string }[] = [];
    for (const p of people) leads.push(await newLead(p), await newLead(p));
    const work: string[] = [];

    const steps: Record<string, () => Promise<string | undefined>> = {
      'change of team': async () => {
        const who = pick(present());
        await giveRole(who, role.get(who) ?? 'tele_caller_cc', pick([...teams, null]));
        return undefined;
      },
      'change of role': async () => {
        const who = pick(present());
        const next = pick(['tele_caller_cc', 'tele_caller_lc', 'sales_team_lead'] as const);
        await giveRole(who, next);
        role.set(who, next);
        return undefined;
      },
      'out of the company, or back in it': async () => {
        const who = pick(people);
        if (here.has(who) && present().length > 3) {
          await giveRole(who, 'tele_caller_cc', null, OTHER);
          here.delete(who);
        } else if (!here.has(who)) {
          await giveRole(who, role.get(who) ?? 'tele_caller_cc', pick([...teams, null]));
          here.add(who);
        }
        return undefined;
      },
      'a lead given to somebody': () =>
        refusal(
          run(gm, assignOpportunity, {
            entityId: E,
            opportunityId: pick(leads).id,
            ownerId: pick(present()),
          }),
        ),
      'all leads moved': async () => {
        const from = pick(people);
        const to = pick(present().filter((p) => p !== from));
        return refusal(run(gm, reassignAllLeads, { entityId: E, fromUserId: from, toUserId: to }));
      },
      'a task for somebody': async () => {
        work.push(await newTask(gm, pick(leads).id, pick(present())));
        return undefined;
      },
      'an item for somebody': async () => {
        const lead = pick(leads);
        const about = pick(['opportunity', 'opportunity', 'account'] as const);
        work.push(
          await newItem(about, about === 'account' ? lead.account : lead.id, pick(present())),
        );
        return undefined;
      },
      'a lead won': async () => {
        await asMigrator(
          (m) => m`update opportunities set state = 'won' where id = ${pick(leads).id}`,
        );
        leads.push(await newLead(pick(present())));
        return undefined;
      },
      'a team archived': async () => {
        const team = pick(teams);
        const refused = await refusal(run(exec, archiveTeam, { teamId: team }));
        if (refused === undefined) teams.splice(teams.indexOf(team), 1, await newTeam('Next'));
        return refused;
      },
      'a team emptied, its leads moved, then archived': async () => {
        const team = pick(teams);
        const inTeam = await asMigrator(
          (m) => m<{ id: string }[]>`select user_id as id from user_entity_roles
                                      where team_id = ${team} order by user_id`,
        );
        for (const { id } of inTeam) {
          await giveRole(
            id,
            role.get(id) ?? 'tele_caller_cc',
            pick(teams.filter((t) => t !== team)),
          );
        }
        const refused = await refusal(run(exec, archiveTeam, { teamId: team }));
        if (refused === undefined) teams.splice(teams.indexOf(team), 1, await newTeam('Next'));
        return refused;
      },
    };

    const done: string[] = [];
    for (let i = 0; i < STEPS; i += 1) {
      const what = pick(Object.keys(steps));
      const refused = await steps[what]?.();
      done.push(refused === undefined ? what : `${what} (${refused})`);
      const at = `seed ${String(SEED)}, after step ${String(i + 1)}: ${done.join(' > ')}`;

      // The rule itself, asked of every row whoever may read it. A team is archived with nothing
      // open on it; what is written later on a won lead it still names is, like a lead with no
      // team, the company's managers' alone.
      const ids = leads.map((l) => l.id);
      const adrift = await asMigrator(
        (m) => m<{ what: string; id: string }[]>`
          with w as (
            select 'task' as what, t.id, t.team_id, t.opportunity_id as lead, null::uuid as holder,
                   t.created_at as made
              from tasks t where t.opportunity_id in ${m(ids)} and t.state = 'open'
            union all
            select 'item about a lead', i.id, i.team_id, i.subject_id, null, i.created_at
              from inbox_items i
             where i.subject_type = 'opportunity' and i.subject_id in ${m(ids)} and i.state = 'open'
            union all
            select 'item about a customer', i.id, i.team_id, null, i.assignee_id, i.created_at
              from inbox_items i
             where i.subject_type = 'account' and i.assignee_id in ${m(people)} and i.state = 'open'
          )
          select 'not on its lead''s team: ' || w.what as what, w.id
            from w join opportunities o on o.id = w.lead
           where w.team_id is distinct from o.team_id
          union all
          select 'not on its person''s team: ' || w.what, w.id
            from w join user_entity_roles r on r.user_id = w.holder and r.entity_id = ${E}
           where w.team_id is distinct from r.team_id
          union all
          select 'a lead not on its owner''s team', o.id
            from opportunities o
            join user_entity_roles r on r.user_id = o.owner_id and r.entity_id = ${E}
           where o.id in ${m(ids)} and o.team_id is distinct from r.team_id
          union all
          select 'left open on an archived team: ' || w.what, w.id
            from w join teams t on t.id = w.team_id where t.archived_at >= w.made
          union all
          select 'an open lead on an archived team', o.id
            from opportunities o join teams t on t.id = o.team_id
           where o.id in ${m(ids)} and o.state in ('open', 'nurture') and t.archived_at is not null`,
      );
      expect([...adrift], at).toEqual([]);

      // And what each team lead reads: a lead of the team with all that is open on it.
      if (i % 5 !== 4) continue;
      const open = await asMigrator(
        (m) => m<{ id: string; lead: string }[]>`
          select id, opportunity_id as lead from tasks
           where opportunity_id in ${m(ids)} and state = 'open'
          union all select id, subject_id from inbox_items
           where subject_type = 'opportunity' and subject_id in ${m(ids)} and state = 'open'`,
      );
      for (const who of present().filter((p) => role.get(p) === 'sales_team_lead')) {
        const seen = new Set(await reads(who, [...ids, ...open.map((w) => w.id)]));
        const unread = open.filter((w) => seen.has(w.lead) && !seen.has(w.id));
        expect(unread, `${who} reads the lead and not the work; ${at}`).toEqual([]);
      }
    }
    // The run met what it is for: each kind of change, and a team that was archived.
    for (const what of Object.keys(steps)) expect(done.some((d) => d.startsWith(what))).toBe(true);
    expect(done).toContain('a team emptied, its leads moved, then archived');
    expect(work.length).toBeGreaterThan(5);
  });
});
