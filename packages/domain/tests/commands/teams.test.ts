import { newId, STAFF_ROLE_KEYS, type Principal, type TeamDto } from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  AGENT_PRINCIPAL_SEED,
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  createTestVoicePrincipal,
  principalFor,
  testPhone,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { inviteUser } from '../../src/commands/admin/invite-user';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveTeam, createTeam, renameTeam } from '../../src/commands/admin/teams';
import { suspendUser } from '../../src/commands/admin/user-status';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { createLead } from '../../src/commands/crm/create-lead';
import { completeTask, createTask } from '../../src/commands/crm/tasks';
import { setTarget } from '../../src/commands/sales/set-target';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listInbox } from '../../src/queries/agents/inbox';
import { listTeamQueues } from '../../src/queries/calls/call-queue';
import { listLeads } from '../../src/queries/crm/list-leads';
import { searchLeads } from '../../src/queries/crm/search-leads';
import { targetsScreen } from '../../src/queries/sales/targets';

// Teams made and filled by the commands alone (docs/05-database.md §6.1, docs/07-security.md §3.2):
// admin.team.create, rename and archive; the team on a role; and a person's work following them
// into their team. The rows are this file's own, in companies 2 and 3.

vi.setConfig({ testTimeout: 60_000 });
afterAll(closeDb);

const E = 2;
const OTHER = 3;
const RUN = testTag(6);
const name = (label: string) => `${label} ${RUN} ${testTag(4)}`;

let exec: Principal;
beforeAll(async () => {
  exec = await createTestPrincipal('executive');
});

function run<T = unknown>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

const failed = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => 'allowed',
    (e: unknown) => {
      const { code, details } = e as { code?: string; details?: { reason?: string } };
      return { code, reason: details?.reason };
    },
  );

const newTeam = (entityId = E, label = 'Team') =>
  run<TeamDto>(exec, createTeam, { entityId, name: name(label) });

type StaffRole = (typeof STAFF_ROLE_KEYS)[number];

/** Gives a person one role in a company, saying the team (null for none) or nothing about it. */
const giveRole = (userId: string, roleKey: StaffRole, teamId?: string | null, entityId = E) =>
  run(exec, setUserRoles, {
    userId,
    entityRoles: [{ entityId, roleKey, ...(teamId === undefined ? {} : { teamId }) }],
  });

/** The person as their next sign-in in the company resolves them, from their grants. */
async function signedIn(userId: string, entityId = E): Promise<Principal> {
  const outcome = resolvePrincipalFromGrants(userId, await loadUserGrants(userId), entityId);
  if (outcome.kind !== 'principal') throw new Error(`not signed in: ${outcome.kind}`);
  return outcome.principal;
}

const teamOf = async (userId: string, entityId = E): Promise<string | null> => {
  const [row] = await asMigrator(
    (m) => m<{ team_id: string | null }[]>`
      select team_id from user_entity_roles where user_id = ${userId} and entity_id = ${entityId}`,
  );
  if (!row) throw new Error('no role in the company');
  return row.team_id;
};

/** Waits until a transaction is waiting on a lock, of a row or of a person's team. */
async function someoneWaits(): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from pg_locks l
         join pg_database d on d.datname = current_database()
        where not l.granted and (l.database = d.oid or l.database is null)`,
    );
    if ((row?.n ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('nothing waited');
}

describe('admin.team.create, rename and archive', () => {
  it('an Executive makes, renames and archives a team, in all companies or in its own', async () => {
    for (const who of [exec, await createTestPrincipal('executive', [E])]) {
      const first = name('North');
      const team = await run<TeamDto>(who, createTeam, { entityId: E, name: `  ${first}  ` });
      expect(team).toEqual({
        id: expect.any(String) as unknown,
        entityId: E,
        name: first,
        archivedAt: null,
      });
      const second = name('South');
      expect(await run(who, renameTeam, { teamId: team.id, name: second })).toMatchObject({
        name: second,
      });
      expect(await run<TeamDto>(who, archiveTeam, { teamId: team.id })).toMatchObject({
        id: team.id,
        archivedAt: expect.any(String) as unknown,
      });
      const [stored] = await asMigrator(
        (
          m,
        ) => m`select name, lead_principal_id, created_by, updated_by, archived_at is not null as archived
                   from teams where id = ${team.id}`,
      );
      expect(stored).toEqual({
        name: second,
        lead_principal_id: null,
        created_by: who.id,
        updated_by: who.id,
        archived: true,
      });
      const rows = await asMigrator(
        (
          m,
        ) => m`select command, entity_id, before_json as before, after_json as after from audit_logs
                  where aggregate_type = 'team' and aggregate_id = ${team.id} order by created_at`,
      );
      expect(rows).toEqual([
        { command: 'admin.team.create', entity_id: E, before: null, after: { name: first } },
        {
          command: 'admin.team.rename',
          entity_id: E,
          before: { name: first },
          after: { name: second },
        },
        {
          command: 'admin.team.archive',
          entity_id: E,
          before: { name: second, archivedAt: null },
          after: { archivedAt: expect.any(String) as unknown },
        },
      ]);
      // An event says which team, never its name.
      const events = await asOutboxPublisher(
        (o) => o`select type, entity_id, payload_json as payload from outbox_events
                  where aggregate_id = ${team.id} order by created_at`,
      );
      expect(events).toEqual([
        { type: 'admin.team.created', entity_id: E, payload: { v: 1 } },
        { type: 'admin.team.renamed', entity_id: E, payload: { v: 1 } },
        { type: 'admin.team.archived', entity_id: E, payload: { v: 1 } },
      ]);
    }
  });

  it('every other role is refused, and so are an agent and a voice session', async () => {
    const team = await newTeam();
    const inputs: [AnyCommand, unknown][] = [
      [createTeam, { entityId: E, name: name('Refused') }],
      [renameTeam, { teamId: team.id, name: name('Refused') }],
      [archiveTeam, { teamId: team.id }],
    ];
    const agent = AGENT_PRINCIPAL_SEED[0];
    if (!agent) throw new Error('no seeded agent');
    const write = { permissions: [{ key: 'admin.users.write' as const, scope: 'all' as const }] };
    const others = [
      ...STAFF_ROLE_KEYS.filter((r) => r !== 'executive').map((r) => principalFor(r, [E])),
      principalFor(agent.roleKey, [E], { ...write, id: agent.id }),
      await createTestVoicePrincipal('executive', [E], write),
    ];
    for (const who of others) {
      for (const [command, input] of inputs) {
        expect({
          role: who.roleKey,
          command: command.name,
          is: await failed(run(who, command, input)),
        }).toMatchObject({ is: { code: 'forbidden' } });
      }
    }
  });

  it('refuses a team of a company outside the request, and one that is not there', async () => {
    const team = await newTeam(E);
    const narrowed = await createTestPrincipal('executive', [OTHER]);
    expect(await failed(run(narrowed, createTeam, { entityId: E, name: name('Outside') }))).toEqual(
      { code: 'forbidden', reason: 'team_outside_scope' },
    );
    const gone = { code: 'not_found', reason: 'team_gone' };
    for (const id of [team.id, newId()]) {
      expect(await failed(run(narrowed, renameTeam, { teamId: id, name: 'Outside' }))).toEqual(
        gone,
      );
      expect(await failed(run(narrowed, archiveTeam, { teamId: id }))).toEqual(gone);
    }
    // A team of the whole group was made by hand: no command writes it.
    const group = await createTestTeam(null, 'group team');
    expect(await failed(run(exec, archiveTeam, { teamId: group }))).toEqual(gone);
    // An archived team takes no new target; it is not renamed, nor archived twice.
    await run(exec, archiveTeam, { teamId: team.id });
    expect(await failed(run(exec, renameTeam, { teamId: team.id, name: 'Again' }))).toEqual(gone);
    expect(await failed(run(exec, archiveTeam, { teamId: team.id }))).toEqual(gone);
    const target = { scope: 'team', subjectId: team.id, metric: 'calls', period: 'day' };
    expect(
      await failed(
        run(exec, setTarget, { entityId: E, ...target, startsOn: '2031-05-01', value: 5 }),
      ),
    ).toMatchObject({ reason: 'target_subject_missing' });
  });

  it('refuses a name a live team of the company has, whatever its capitals or spaces', async () => {
    const taken = { code: 'conflict', reason: 'team_name_taken' };
    const team = await newTeam(E, 'Rampura');
    expect(
      await failed(run(exec, createTeam, { entityId: E, name: ` ${team.name.toUpperCase()} ` })),
    ).toEqual(taken);
    const other = await newTeam(E, 'Sikar');
    expect(await failed(run(exec, renameTeam, { teamId: other.id, name: team.name }))).toEqual(
      taken,
    );
    // Another company may use it, and so may this one once the first is archived.
    await run(exec, createTeam, { entityId: OTHER, name: team.name });
    await run(exec, archiveTeam, { teamId: team.id });
    await run(exec, createTeam, { entityId: E, name: team.name });
    // A change of capitals alone is a rename of the team itself.
    expect(
      await run(exec, renameTeam, { teamId: other.id, name: other.name.toUpperCase() }),
    ).toMatchObject({ name: other.name.toUpperCase() });
  });

  it('gives a name to one of two people who ask for it at once', async () => {
    const wanted = name('Twice');
    const second = await createTestPrincipal('executive');
    const outcomes = await Promise.all(
      [exec, second].map((who) => failed(run(who, createTeam, { entityId: E, name: wanted }))),
    );
    expect(outcomes).toHaveLength(2);
    expect(outcomes).toContainEqual('allowed');
    expect(outcomes).toContainEqual({ code: 'conflict', reason: 'team_name_taken' });
  });

  it('refuses to archive a team with somebody in it, suspended included, and says how many', async () => {
    const team = await newTeam();
    const one = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const two = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    await giveRole(one.id, 'tele_caller_cc', team.id);
    await giveRole(two.id, 'tele_caller_cc', team.id);
    await run(exec, suspendUser, { userId: two.id });
    await expect(run(exec, archiveTeam, { teamId: team.id })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'team_has_people', inTheWay: 2 },
    });
    await giveRole(one.id, 'tele_caller_cc', null);
    await expect(run(exec, archiveTeam, { teamId: team.id })).rejects.toMatchObject({
      details: { reason: 'team_has_people', inTheWay: 1 },
    });
    // Somebody who has left takes no role again, so they cannot be moved and hold no team back.
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${two.id}`);
    expect(await run(exec, archiveTeam, { teamId: team.id })).toMatchObject({ id: team.id });
    expect(await failed(giveRole(one.id, 'tele_caller_cc', team.id))).toEqual({
      code: 'validation_failed',
      reason: 'team_missing',
    });
  });

  it('never archives a team under somebody joining it, whichever comes first', async () => {
    // The person is put in first: the archive waits, then counts them.
    const first = await newTeam();
    const joiner = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    let archive: Promise<unknown> | undefined;
    await asPrincipal(exec, async (context) => {
      await runCommand(
        setUserRoles,
        { context, audit, outbox },
        {
          userId: joiner.id,
          entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: first.id }],
        },
      );
      archive = failed(run(exec, archiveTeam, { teamId: first.id }));
      await someoneWaits();
    });
    expect(await archive).toEqual({ code: 'conflict', reason: 'team_has_people' });
    expect(await teamOf(joiner.id)).toBe(first.id);

    // The archive comes first: the person waits, then finds the team gone and keeps their own.
    const second = await newTeam();
    let join: Promise<unknown> | undefined;
    await asPrincipal(exec, async (context) => {
      await runCommand(archiveTeam, { context, audit, outbox }, { teamId: second.id });
      join = failed(giveRole(joiner.id, 'tele_caller_cc', second.id));
      await someoneWaits();
    });
    expect(await join).toEqual({ code: 'validation_failed', reason: 'team_missing' });
    expect(await teamOf(joiner.id)).toBe(first.id);
  });
});

describe('the team on a role', () => {
  it('comes with an invitation, and only a live team of that company', async () => {
    const team = await newTeam(E);
    const invite = (teamId: string | null) => ({
      email: `team-${testTag(12)}@shakti.test`,
      displayName: 'Invited Caller',
      entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId }],
    });
    expect(await run(exec, inviteUser, invite(team.id))).toMatchObject({
      entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: team.id }],
    });
    expect(await run(exec, inviteUser, invite(null))).toMatchObject({
      entityRoles: [{ entityId: E, teamId: null }],
    });
    const elsewhere = await newTeam(OTHER);
    const archived = await newTeam(E);
    await run(exec, archiveTeam, { teamId: archived.id });
    for (const id of [elsewhere.id, archived.id, newId()]) {
      expect(await failed(run(exec, inviteUser, invite(id)))).toEqual({
        code: 'validation_failed',
        reason: 'team_missing',
      });
    }
  });

  it('is on the audit row by its name, with the role by its key, before and after', async () => {
    const [north, south] = [await newTeam(E, 'North'), await newTeam(E, 'South')];
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    await giveRole(user.id, 'tele_caller_cc', north.id);
    await giveRole(user.id, 'tele_caller_lc', south.id);
    const [row] = await asMigrator(
      (m) => m<{ before: unknown; after: unknown }[]>`
        select before_json -> 'entityRoles' as before, after_json -> 'entityRoles' as after
          from audit_logs where command = 'admin.user.role.set' and aggregate_id = ${user.id}
         order by created_at desc, id desc limit 1`,
    );
    expect(row).toMatchObject({
      before: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: north.id, teamName: north.name }],
      after: [{ entityId: E, roleKey: 'tele_caller_lc', teamId: south.id, teamName: south.name }],
    });
  });

  it('is given by a person alone, by the invitation as by Change roles', async () => {
    const team = await newTeam();
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const grant = { permissions: [{ key: 'admin.users.write' as const, scope: 'all' as const }] };
    const agent = AGENT_PRINCIPAL_SEED[0];
    if (!agent) throw new Error('no seeded agent');
    const entityRoles = [{ entityId: E, roleKey: 'tele_caller_cc', teamId: team.id }];
    for (const who of [
      principalFor(agent.roleKey, [E], { ...grant, id: agent.id }),
      await createTestVoicePrincipal('executive', [E], grant),
    ]) {
      const invite = { email: `${testTag(12)}@shakti.test`, displayName: 'Not by an agent' };
      expect(await failed(run(who, inviteUser, { ...invite, entityRoles }))).toEqual({
        code: 'forbidden',
        reason: 'people_only',
      });
      expect(await failed(run(who, setUserRoles, { userId: user.id, entityRoles }))).toEqual({
        code: 'forbidden',
        reason: 'people_only',
      });
    }
    expect(await teamOf(user.id)).toBeNull();
  });

  it('stays when the role changes, unless the change says otherwise', async () => {
    const team = await newTeam();
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    await giveRole(user.id, 'tele_caller_cc', team.id);
    await giveRole(user.id, 'sales_team_lead');
    expect(await teamOf(user.id)).toBe(team.id);
    await giveRole(user.id, 'sales_team_lead', null);
    expect(await teamOf(user.id)).toBeNull();
  });

  it('is kept company by company, and never carried to another', async () => {
    const [here, there] = [await newTeam(E), await newTeam(OTHER)];
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    await run(exec, setUserRoles, {
      userId: user.id,
      entityRoles: [
        { entityId: E, roleKey: 'tele_caller_cc', teamId: here.id },
        { entityId: OTHER, roleKey: 'tele_caller_lc', teamId: there.id },
      ],
    });
    await run(exec, setUserRoles, {
      userId: user.id,
      entityRoles: [
        { entityId: 1, roleKey: 'tele_caller_cc' },
        { entityId: OTHER, roleKey: 'sales_team_lead' },
      ],
    });
    expect(await teamOf(user.id, 1)).toBeNull();
    expect(await teamOf(user.id, OTHER)).toBe(there.id);
  });
});

/** Everything a person holds in a company, by its id, each on `team` with an old last change. */
interface Work {
  phone: string;
  customer: string;
  open: string;
  won: string;
  lost: string;
  archived: string;
  erased: string;
  openTask: string;
  doneTask: string;
  openItem: string;
  doneItem: string;
  quote: string;
  order: string;
}

const OLD = '2026-01-05T06:30:00.000Z';

/** Leads in every state, their customers, tasks, inbox items, a quote and an order of `owner`. */
async function workOf(owner: Principal, entityId = E): Promise<Work> {
  const phone = testPhone();
  const lead = async (mobile = testPhone()) => {
    const made = await run<{ id: string; account: { id: string } }>(owner, createLead, {
      entityId,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Team customer ${testTag(6)}`, phone: mobile },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `Village ${testTag(6)}`, pin: '303338' },
    });
    return { id: made.id, account: made.account.id };
  };
  const open = await lead(phone);
  const [won, lost, archived, erased] = [await lead(), await lead(), await lead(), await lead()];
  const task = async () =>
    (
      await run<{ id: string }>(owner, createTask, {
        entityId,
        opportunityId: open.id,
        kind: 'follow_up',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      })
    ).id;
  const [openTask, doneTask] = [await task(), await task()];
  await run(owner, completeTask, { entityId, taskId: doneTask });
  const [openItem, doneItem, quote, order] = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The triggers off, so each row can carry an old last change and stand without its papers.
      await tx`set local session_replication_role = replica`;
      await tx`update opportunities set state = 'won' where id = ${won.id}`;
      await tx`update opportunities set state = 'lost' where id = ${lost.id}`;
      await tx`update opportunities set archived_at = now() where id = ${archived.id}`;
      await tx`update opportunities set archived_at = now(), anonymised_at = now() where id = ${erased.id}`;
      for (const [id, state] of [
        [openItem, 'open'],
        [doneItem, 'done'],
      ] as const) {
        await tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type,
                                          subject_id, state, segment, done_by, done_at, created_by)
          values (${id}, ${entityId}, 'routed_work', ${owner.id}, ${owner.teamId ?? null},
                  'opportunity', ${open.id}, ${state}, 'farmer_pumps',
                  ${state === 'done' ? owner.id : null}, ${state === 'done' ? new Date() : null},
                  ${owner.id})`;
      }
      const no = testTag(10);
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
          price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst, sgst,
          igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${entityId}, ${`TQ/${no}`}, '2098-99', ${open.id}, ${open.account},
          ${tierId('dealer')}, ${newId()}, 'none', '08', 'intra', now(), 100, 0, 0, 0, 0, 0, 100,
          ${owner.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
          account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
          subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${order}, ${entityId}, ${`TO/${no}`}, '2098-99', ${quote}, ${won.id}, ${won.account},
          'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', now(), ${owner.id}, 100, 0, 0, 0,
          0, 0, 100, ${owner.id})`;
      await tx`update opportunities set updated_at = ${OLD} where owner_id = ${owner.id}`;
      await tx`update account_entities set updated_at = ${OLD} where owner_id = ${owner.id}`;
      await tx`update tasks set updated_at = ${OLD} where assignee_id = ${owner.id}`;
      await tx`update inbox_items set updated_at = ${OLD} where assignee_id = ${owner.id}`;
    }),
  );
  return {
    phone,
    customer: open.account,
    open: open.id,
    won: won.id,
    lost: lost.id,
    archived: archived.id,
    erased: erased.id,
    openTask,
    doneTask,
    openItem,
    doneItem,
    quote,
    order,
  };
}

interface Standing {
  team: string | null;
  updated: string;
  by: string | null;
}

/** The team, last change and changer of each piece of the work that carries a team. */
async function standing(w: Work, entityId = E): Promise<Record<string, Standing>> {
  const rows = await asMigrator(
    (m) => m<{ id: string; team: string | null; updated: Date; by: string | null }[]>`
      select id, team_id as team, updated_at as updated, updated_by as by from opportunities
       where id in ${m([w.open, w.won, w.lost, w.archived, w.erased])}
      union all select id, team_id, updated_at, updated_by from tasks
       where id in ${m([w.openTask, w.doneTask])}
      union all select id, team_id, updated_at, updated_by from inbox_items
       where id in ${m([w.openItem, w.doneItem])}
      union all select account_id, team_id, updated_at, updated_by from account_entities
       where account_id = ${w.customer} and entity_id = ${entityId}`,
  );
  const names = Object.entries(w) as [string, string][];
  return Object.fromEntries(
    rows.map((r) => [
      names.find(([, id]) => id === r.id)?.[0] ?? r.id,
      { team: r.team, updated: r.updated.toISOString(), by: r.by },
    ]),
  );
}

const teamsOf = (s: Record<string, Standing>) =>
  Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.team]));

const MOVES = ['open', 'won', 'lost', 'archived', 'openTask', 'openItem', 'customer'];
const STAYS = ['erased', 'doneTask', 'doneItem'];
const standsOn = (moved: string | null, stayed: string | null) =>
  Object.fromEntries([
    ...MOVES.map((k) => [k, moved] as const),
    ...STAYS.map((k) => [k, stayed] as const),
  ]);

const lastAudit = async (userId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ after: Record<string, unknown> }[]>`select after_json as after from audit_logs
       where command = 'admin.user.role.set' and aggregate_id = ${userId}
       order by created_at desc, id desc limit 1`,
  );
  return row?.after ?? {};
};

describe("a person's work follows them into their team", () => {
  it('from no team to one, to another and to none, with its last change as it was', async () => {
    const [north, south] = [await newTeam(E, 'North'), await newTeam(E, 'South')];
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const work = await workOf(await signedIn(user.id));
    expect(teamsOf(await standing(work))).toEqual(standsOn(null, null));

    await giveRole(user.id, 'tele_caller_cc', north.id);
    const inNorth = await standing(work);
    expect(teamsOf(inNorth)).toEqual(standsOn(north.id, null));
    for (const s of Object.values(inNorth)) expect(s.updated).toBe(OLD);
    expect(await lastAudit(user.id)).toMatchObject({
      movedLeads: 4,
      // Every lead made here brought a customer of its own.
      movedCustomers: 5,
      movedTasks: 1,
      movedInboxItems: 1,
    });

    // Saved again, nothing differs and nothing is written.
    await giveRole(user.id, 'tele_caller_cc', north.id);
    expect(await standing(work)).toEqual(inNorth);
    expect(Object.keys(await lastAudit(user.id)).sort()).toEqual([
      'entityRoles',
      'revokedSessions',
    ]);

    await giveRole(user.id, 'tele_caller_lc', south.id);
    expect(teamsOf(await standing(work))).toEqual(standsOn(south.id, null));
    await giveRole(user.id, 'tele_caller_lc', null);
    const none = await standing(work);
    expect(teamsOf(none)).toEqual(standsOn(null, null));
    for (const s of Object.values(none)) expect(s).toMatchObject({ updated: OLD });

    // No line on a lead's timeline, and nobody is told.
    const [lines] = await asMigrator(
      (m) => m`select count(*)::int as n from activities where opportunity_id = ${work.open}
                 and actor_principal_id = ${exec.id}`,
    );
    expect(lines).toEqual({ n: 0 });
  });

  it('is written on the new team by a request that began before the change', async () => {
    const team = await newTeam();
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const before = await signedIn(user.id);
    await giveRole(user.id, 'tele_caller_cc', team.id);
    const work = await workOf(before);
    const { doneItem, openItem, ...made } = teamsOf(await standing(work));
    expect(new Set(Object.values(made))).toEqual(new Set([team.id]));
    // The two items are written past the triggers, with the team the request carried.
    expect([doneItem, openItem]).toEqual([null, null]);
  });

  it('is mended by saving the roles again when some stands on another team', async () => {
    const team = await newTeam();
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const work = await workOf(await signedIn(user.id));
    await giveRole(user.id, 'tele_caller_cc', team.id);
    await asMigrator(async (m) => {
      await m`update opportunities set team_id = null where owner_id = ${user.id}`;
      await m`update account_entities set team_id = null where owner_id = ${user.id}`;
    });
    expect(teamsOf(await standing(work))).toEqual(standsOn(null, null));
    await giveRole(user.id, 'tele_caller_cc');
    expect(teamsOf(await standing(work))).toEqual(standsOn(team.id, null));
  });

  it('in the company whose team changed, and not in one whose role is taken away', async () => {
    const [here, there] = [await newTeam(E), await newTeam(OTHER)];
    const user = await createTestUser([
      { entityId: E, roleKey: 'tele_caller_cc' },
      { entityId: OTHER, roleKey: 'tele_caller_cc' },
    ]);
    const mine = await workOf(await signedIn(user.id, E));
    const theirs = await workOf(await signedIn(user.id, OTHER), OTHER);
    const roles = (a: string | null | undefined, b: string | null | undefined) =>
      run(exec, setUserRoles, {
        userId: user.id,
        entityRoles: [
          ...(a === undefined ? [] : [{ entityId: E, roleKey: 'tele_caller_cc', teamId: a }]),
          ...(b === undefined ? [] : [{ entityId: OTHER, roleKey: 'tele_caller_cc', teamId: b }]),
        ],
      });
    await roles(here.id, null);
    expect(teamsOf(await standing(mine))).toEqual(standsOn(here.id, null));
    expect(teamsOf(await standing(theirs, OTHER))).toEqual(standsOn(null, null));
    await roles(here.id, there.id);
    expect(teamsOf(await standing(theirs, OTHER))).toEqual(standsOn(there.id, null));
    // The role in the first company goes: its work stays with that team, to be given on.
    await roles(undefined, there.id);
    expect(teamsOf(await standing(mine))).toEqual(standsOn(here.id, null));
  });

  it("another person's work on the same customer or team is left alone", async () => {
    const [from, to] = [await newTeam(), await newTeam()];
    const mover = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const stayer = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    await giveRole(mover.id, 'tele_caller_cc', from.id);
    await giveRole(stayer.id, 'tele_caller_cc', from.id);
    const work = await workOf(await signedIn(stayer.id));
    const before = await standing(work);
    await giveRole(mover.id, 'tele_caller_cc', to.id);
    expect(await standing(work)).toEqual(before);
  });

  it('a lead given to them at the same moment ends in the new team, whichever comes first', async () => {
    const [from, to] = [await newTeam(), await newTeam()];
    const giver = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const taker = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const gm = await createTestPrincipal('general_manager', [E]);
    await giveRole(taker.id, 'tele_caller_cc', from.id);
    const work = await workOf(await signedIn(giver.id));
    const assign = (opportunityId: string) => ({ entityId: E, opportunityId, ownerId: taker.id });

    // The lead is given first: the change of team waits for it and takes it along.
    let change: Promise<unknown> | undefined;
    await asPrincipal(gm, async (context) => {
      await runCommand(assignOpportunity, { context, audit, outbox }, assign(work.open));
      change = failed(giveRole(taker.id, 'tele_caller_cc', to.id));
      await someoneWaits();
    });
    expect(await change).toBe('allowed');
    expect((await standing(work)).open?.team).toBe(to.id);
    expect((await standing(work)).customer?.team).toBe(to.id);

    // The change of team is first: the lead waits, then reads the new team.
    const second = await workOf(await signedIn(giver.id));
    let given: Promise<unknown> | undefined;
    await asPrincipal(exec, async (context) => {
      await runCommand(
        setUserRoles,
        { context, audit, outbox },
        {
          userId: taker.id,
          entityRoles: [{ entityId: E, roleKey: 'tele_caller_cc', teamId: from.id }],
        },
      );
      given = failed(run(gm, assignOpportunity, assign(second.open)));
      await someoneWaits();
    });
    expect(await given).toBe('allowed');
    expect((await standing(second)).open?.team).toBe(from.id);
  });
});

/** Which pieces of the work a person reads, through the tables' own rules and the lists. */
async function reads(who: Principal, w: Work): Promise<string[]> {
  return asPrincipal(who, async (context) => {
    const ids = `{${Object.values(w)
      .filter((v) => v !== w.phone)
      .join(',')}}`;
    const rows = (await context.tx.execute(sql`
      select id from opportunities where id = any(${ids}::uuid[])
      union all select id from tasks where id = any(${ids}::uuid[])
      union all select id from inbox_items where id = any(${ids}::uuid[])
      union all select id from quotes where id = any(${ids}::uuid[])
      union all select id from sales_orders where id = any(${ids}::uuid[])
      union all select id from accounts where id = any(${ids}::uuid[])`)) as unknown as {
      id: string;
    }[];
    const names = Object.entries(w) as [string, string][];
    const found = rows.map((r) => names.find(([, id]) => id === r.id)?.[0] ?? r.id);
    const leads = await listLeads(context, { limit: 50 });
    if (leads.items.some((l) => l.id === w.open)) found.push('in the list of leads');
    const inbox = await listInbox(context, { limit: 50 });
    if (inbox.items.some((i) => i.id === w.openItem)) found.push('in the inbox');
    const hits = await searchLeads(context, { q: w.phone.slice(3) });
    if (hits.some((h) => h.id === w.open)) found.push('found by its number');
    return found.sort();
  });
}

const SCREENS = ['found by its number', 'in the inbox', 'in the list of leads'];
const TEAM_READS = [
  ...['open', 'won', 'lost', 'archived', 'customer', 'openTask', 'openItem', 'quote', 'order'],
  ...SCREENS,
].sort();

describe('what a team lead reads', () => {
  it("is the team's whole work once the caller joins, and none of it once they leave", async () => {
    const [north, south] = [await newTeam(E, 'North'), await newTeam(E, 'South')];
    const caller = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }], {
      name: `Caller ${RUN}`,
    });
    const lead = async (teamId: string, entityId = E) => {
      const user = await createTestUser([{ entityId, roleKey: 'sales_team_lead' }]);
      await giveRole(user.id, 'sales_team_lead', teamId, entityId);
      return user.id;
    };
    const [northLead, southLead] = [await lead(north.id), await lead(south.id)];
    const elsewhere = await lead((await newTeam(OTHER)).id, OTHER);
    const work = await workOf(await signedIn(caller.id));
    // The finished task and item keep the team they were done under (none here).
    expect(await reads(await signedIn(northLead), work)).toEqual([]);

    await giveRole(caller.id, 'tele_caller_cc', north.id);
    expect(await reads(await signedIn(northLead), work)).toEqual(TEAM_READS);
    expect(await reads(await signedIn(southLead), work)).toEqual([]);
    expect(await reads(await signedIn(elsewhere, OTHER), work)).toEqual([]);
    const queues = async (id: string) =>
      (await asPrincipal(await signedIn(id), (ctx) => listTeamQueues(ctx, { entityId: E }))).map(
        (q) => q.callerId,
      );
    expect(await queues(northLead)).toContain(caller.id);

    await giveRole(caller.id, 'tele_caller_cc', south.id);
    expect(await reads(await signedIn(northLead), work)).toEqual([]);
    expect(await reads(await signedIn(southLead), work)).toEqual(TEAM_READS);
    expect(await queues(northLead)).not.toContain(caller.id);
    expect(await queues(southLead)).toContain(caller.id);
    // The caller reads the same as ever: their finished work, and the erased lead with no details.
    expect(await reads(await signedIn(caller.id), work)).toEqual(
      [...TEAM_READS, 'doneTask', 'doneItem', 'erased'].sort(),
    );
  });

  it('includes a target set for a caller, which the new team lead reads after a move', async () => {
    const [north, south] = [await newTeam(E, 'North'), await newTeam(E, 'South')];
    const people = async (role: StaffRole, teamId: string) => {
      const user = await createTestUser([{ entityId: E, roleKey: role }]);
      await giveRole(user.id, role, teamId);
      return user.id;
    };
    const caller = await people('tele_caller_cc', north.id);
    const northLead = await people('sales_team_lead', north.id);
    const southLead = await people('sales_team_lead', south.id);
    const target = await run<{ id: string }>(await signedIn(northLead), setTarget, {
      entityId: E,
      scope: 'caller',
      subjectId: caller,
      metric: 'calls',
      period: 'day',
      startsOn: '2031-04-01',
      value: 20,
    });
    const sees = async (id: string) =>
      (
        (await asPrincipal(await signedIn(id), (ctx) =>
          ctx.tx.execute(sql`select id from targets where id = ${target.id}`),
        )) as unknown as unknown[]
      ).length;
    expect([await sees(northLead), await sees(southLead)]).toEqual([1, 0]);
    // The screen offers the caller to the team lead and to the Executive.
    for (const who of [
      await signedIn(northLead),
      principalFor('executive', [E], { id: exec.id }),
    ]) {
      const screen = await asPrincipal(who, (ctx) => targetsScreen(ctx, { entityId: E }));
      expect(JSON.stringify(screen)).toContain(caller);
    }
    await giveRole(caller, 'tele_caller_cc', south.id);
    expect([await sees(northLead), await sees(southLead)]).toEqual([0, 1]);
    // It names the team it was set for still.
    const [stored] = await asMigrator(
      (m) => m`select team_id from targets where id = ${target.id}`,
    );
    expect(stored).toEqual({ team_id: north.id });
  });
});
