import {
  AGENT_PRINCIPAL_IDS,
  INBOX_COUNT_LIMIT,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  type InboxDecidedItemDto,
  type InboxItemDto,
  type PermissionKey,
  type Principal,
  type RoleKey,
  type StaffRoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  grantsForRole,
  principalFor,
} from '@shakti/db/testing';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AGENT_ACTION_TYPES } from '../../src/ai/action-types';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import {
  principalForAll,
  principalForEntity,
  type EntityGrants,
  type UserAccess,
} from '../../src/auth/resolve-principal';
import { executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { completeInboxItem, rejectInboxItem } from '../../src/commands/agents/inbox';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { countInbox, listInbox } from '../../src/queries/agents/inbox';
import { listInboxDecided } from '../../src/queries/agents/inbox-decided';
import { countInboxWaiting } from '../../src/queries/agents/inbox-waiting';

// The reads of the Agent Inbox's screen (vs-assistants): what waits by kind and company, one kind,
// company or item of the list, what a suggestion would do, and what was decided in the last 30
// days. Each keeps the inbox's one rule of who is offered what (`decidable()`). The suite works in
// two archived companies of its own and removes everything it wrote.

const HERE = 48;
const THERE = 49;
const OURS = [HERE, THERE];

const TASK = 'crm.task.create';
const FACTS = 'crm.lead.qualification.set';
const ASSIGN = 'crm.opportunity.assign';
const DUPLICATE = 'crm.duplicate.suggest';
const REPLY = 'messaging.reply.send';
const { visit: VISIT, documents: DOCUMENTS, sla: LATE } = ORCHESTRATOR_ACTION_TYPES;
const KINDS = Object.values(AGENT_ACTION_TYPES)
  .filter((t) => t.command !== undefined)
  .map((t) => t.name)
  .sort();

/** Half past two in the afternoon in India on 23 December 2026. */
const NOW = new Date('2026-12-23T09:00:00.000Z');

let author: Principal;
let gm: Principal;
let team: string;
let otherTeam: string;
let stage: { id: string; name: string; pipelineId: string };

const write = (
  work: (tx: Parameters<Parameters<typeof asMigrator>[0]>[0]) => Promise<unknown>,
): Promise<unknown> =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await work(tx as unknown as typeof m);
    }),
  );

const clear = () =>
  write(async (tx) => {
    await tx`delete from inbox_items where entity_id = any(${OURS})`;
    await tx`delete from agent_actions where entity_id = any(${OURS})`;
    await tx`delete from agent_runs where entity_id = any(${OURS})`;
    await tx`delete from accounts where id in
              (select account_id from account_entities where entity_id = any(${OURS}))`;
    await tx`delete from account_entities where entity_id = any(${OURS})`;
    await tx`delete from calls where entity_id = any(${OURS})`;
    await tx`delete from opportunities where entity_id = any(${OURS})`;
    await tx`delete from projects where entity_id = any(${OURS})`;
    await tx`delete from user_entity_roles where entity_id = any(${OURS})`;
  });

async function person(roleKey: StaffRoleKey, teamId?: string, entityId = HERE): Promise<Principal> {
  const over = teamId === undefined ? {} : { teamId };
  const user = await createTestUser([{ entityId, roleKey, ...over }]);
  return principalFor(roleKey, [entityId], { id: user.id, ...over });
}

/** A person with a role of their own in each company, as the sign-in reads their grants. */
async function personOf(roles: { entityId: number; roleKey: StaffRoleKey; teamId?: string }[]) {
  const user = await createTestUser(roles);
  const entities: EntityGrants[] = roles.map((r) => ({
    entityId: r.entityId,
    entityName: String(r.entityId),
    roleKey: r.roleKey,
    teamId: r.teamId ?? null,
    grants: grantsForRole(r.roleKey),
  }));
  const access = { entities } as UserAccess;
  const all = principalForAll({ ...author, id: user.id }, access);
  if (all === undefined) throw new Error('no principal');
  const inOne = (entityId: number): Principal => {
    const one = principalForEntity(all, access, entityId);
    if (one === undefined) throw new Error('no principal there');
    return one;
  };
  return { all, inOne };
}

async function lead(owner: Principal, over: { entityId?: number; customer?: string } = {}) {
  const [id, accountId] = [newId(), newId()];
  const entityId = over.entityId ?? HERE;
  await write(async (tx) => {
    await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
      values (${id}, ${entityId}, ${accountId}, ${stage.pipelineId}, ${stage.id}, ${owner.id}, ${owner.teamId ?? null}, ${author.id})`;
    if (over.customer === undefined) return;
    await tx`insert into accounts (id, type, name, created_by)
      values (${accountId}, 'farm', ${over.customer}, ${author.id})`;
    await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
      values (${newId()}, ${accountId}, ${entityId}, ${owner.id}, ${owner.teamId ?? null}, ${author.id})`;
  });
  return { id, accountId };
}

async function project(ownerId: string, accountId = newId()): Promise<{ id: string; no: string }> {
  const id = newId();
  const no = `VA/${id.slice(-8)}`;
  await write(
    (
      tx,
    ) => tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, owner_id, created_by)
      values (${id}, ${HERE}, ${no}, '2098-99', ${newId()}, ${accountId}, 'farmer_pumps', 'none', 'standard', ${ownerId}, ${author.id})`,
  );
  return { id, no };
}

interface Filing {
  entityId?: number;
  subjectId?: string;
  assignee?: Principal;
  input?: object;
  /** Decided so: by whom, what became of it, and when. */
  decided?: { by: Principal; state?: 'approved' | 'rejected' | 'dismissed'; at?: string };
  edited?: boolean;
}

/** One suggestion as an agent's run leaves it, open or decided; answers its inbox item. */
async function suggestion(actionType: string, over: Filing = {}): Promise<string> {
  const known = AGENT_ACTION_TYPES[actionType];
  if (known === undefined) throw new Error(`no kind ${actionType}`);
  const entityId = over.entityId ?? HERE;
  const subjectId = over.subjectId ?? newId();
  const [run, action, item] = [newId(), newId(), newId()];
  const agent = known.agents[0] ?? 'agent:copilot';
  const agentId = AGENT_PRINCIPAL_IDS[agent];
  const input = { entityId, [known.subjectKey]: subjectId, ...over.input };
  const decided = over.decided;
  const at = decided === undefined ? null : (decided.at ?? '2026-12-23T08:00:00Z');
  await write(async (tx) => {
    await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, duration_ms, request_id)
      values (${run}, ${entityId}, ${agent}, ${agentId}, 'inbox_reads', ${actionType}, 'proposed', 1, ${newId()})`;
    await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, edited, decided_by, decided_at, created_by)
      values (${action}, ${entityId}, ${run}, ${agent}, ${actionType}, ${JSON.stringify(input)}::text::jsonb,
              ${decided?.state === 'dismissed' ? 'suggest' : 'needs_approval'},
              ${decided === undefined ? 'proposed' : (decided.state ?? 'approved')}, ${over.edited ?? false},
              ${decided?.by.id ?? null}, ${at}::text::timestamptz, ${agentId})`;
    await tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type, subject_id, agent_action_id, state, done_by, done_at, created_by)
      values (${item}, ${entityId}, 'agent_suggestion', ${over.assignee?.id ?? null}, ${over.assignee?.teamId ?? null},
              ${known.subjectType}, ${subjectId}, ${action}, ${decided === undefined ? 'open' : 'done'},
              ${decided?.by.id ?? null}, ${at}::text::timestamptz, ${agentId})`;
  });
  return item;
}

/** Work passed on to a person, waiting or marked done. */
async function routed(
  to: Principal,
  over: { doneBy?: Principal; entityId?: number; lead?: string } = {},
) {
  const item = newId();
  await write(
    (
      tx,
    ) => tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type, subject_id, segment, note, state, done_by, done_at, created_by)
      values (${item}, ${over.entityId ?? HERE}, 'routed_work', ${to.id}, ${to.teamId ?? null},
              ${over.lead === undefined ? 'account' : 'opportunity'}, ${over.lead ?? newId()}, 'farmer_pumps',
              'Asked about a pump', ${over.doneBy === undefined ? 'open' : 'done'}, ${over.doneBy?.id ?? null},
              ${over.doneBy === undefined ? null : '2026-12-23T08:00:00Z'}::text::timestamptz, ${author.id})`,
  );
  return item;
}

const without = (who: Principal, ...keys: PermissionKey[]): Principal => ({
  ...who,
  permissions: who.permissions.filter((p) => !keys.includes(p.key)),
});

const decided = async (who: Principal, now = NOW): Promise<InboxDecidedItemDto[]> =>
  (await asPrincipal(who, (ctx) => listInboxDecided(ctx, { limit: 100 }, now))).items;
const decidedIds = async (who: Principal) => (await decided(who)).map((i) => i.id).sort();

const open = async (who: Principal, filter: object = {}): Promise<InboxItemDto[]> =>
  (await asPrincipal(who, (ctx) => listInbox(ctx, { limit: 100, ...filter }))).items;
const openIds = async (who: Principal, filter: object = {}) =>
  (await open(who, filter)).map((i) => i.id).sort();

const waiting = async (who: Principal) =>
  Object.fromEntries(
    (await asPrincipal(who, (ctx) => countInboxWaiting(ctx))).groups.map((g) => [
      `${String(g.entityId)} ${g.group}`,
      g.open,
    ]),
  );

/** What the groups must be: the caller's list, counted by company and kind. */
const grouped = (items: readonly InboxItemDto[]) => {
  const out: Record<string, number> = {};
  for (const i of items) {
    const key = `${String(i.entityId)} ${i.actionType ?? 'routed_work'}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
};

beforeAll(async () => {
  await asMigrator(async (m) => {
    await m`insert into entities (id, code, legal_name, brand_name, state_code, archived_at)
      values (${HERE}, 'INBOX48', 'Inbox Reads Private Limited', 'Inbox Reads', '08', now()),
             (${THERE}, 'INBOX49', 'Inbox Reads Other Private Limited', 'Inbox Reads Other', '08', now())
      on conflict (id) do nothing`;
    const [row] = await m<{ id: string; name: string; pipeline_id: string }[]>`
      select id, name, pipeline_id from pipeline_stages
       where entity_id is null and archived_at is null order by position, id limit 1`;
    if (row === undefined) throw new Error('no stage is seeded');
    stage = { id: row.id, name: row.name, pipelineId: row.pipeline_id };
  });
  await clear();
  author = await createTestPrincipal('general_manager', OURS);
  team = await createTestTeam(null, 'inbox reads team');
  otherTeam = await createTestTeam(null, 'inbox reads other team');
});

beforeEach(async () => {
  await clear();
  // Somebody who could decide every kind, so nothing falls to the Executive for want of one.
  gm = await person('general_manager');
});

afterAll(async () => {
  await clear();
  await write((tx) => tx`delete from entities where id = any(${OURS})`);
  await closeDb();
});

const ROLES: [StaffRoleKey, string[]][] = [
  ['accounts', []],
  ['inventory_manager', []],
  ['project_manager', [VISIT, DOCUMENTS, LATE].sort()],
  ['general_manager', KINDS],
  ['executive', KINDS],
];

describe('what was decided', () => {
  it.each(ROLES)('shows %s only the kinds the role could decide', async (role, kinds) => {
    const who = await person(role);
    const filed = new Map<string, string>();
    for (const kind of KINDS) {
      filed.set(await suggestion(kind, { decided: { by: gm } }), kind);
      // The same kind in a company the person does not work in, and one still waiting.
      await suggestion(kind, { entityId: THERE, decided: { by: gm } });
      await suggestion(kind);
    }
    const shown = await decided(who);
    expect(shown.map((i) => filed.get(i.id) ?? i.id).sort()).toEqual(kinds);
    expect(shown.every((i) => i.entityId === HERE && i.decidedBy === gm.id)).toBe(true);
  });

  it('leaves out an item closed with its suggestion undecided, and shows the others', async () => {
    const shown = await suggestion(TASK, { decided: { by: gm } });
    const closed = await suggestion(TASK);
    await write(
      (tx) => tx`update inbox_items set state = 'done', done_by = ${gm.id},
                        done_at = ${'2026-12-23T08:00:00Z'}::text::timestamptz where id = ${closed}`,
    );
    expect(await decidedIds(gm)).toEqual([shown]);
  });

  it('shows a caller their own, a team lead their team’s, and neither another team’s', async () => {
    const caller = await person('tele_caller_cc', team);
    const mate = await person('tele_caller_cc', team);
    const stranger = await person('tele_caller_cc', otherTeam);
    const teamLead = await person('sales_team_lead', team);
    const mine = await suggestion(TASK, {
      subjectId: (await lead(caller)).id,
      assignee: caller,
      decided: { by: caller },
    });
    const mates = await suggestion(TASK, {
      subjectId: (await lead(mate)).id,
      assignee: mate,
      decided: { by: teamLead },
    });
    const theirs = await suggestion(TASK, {
      subjectId: (await lead(stranger)).id,
      assignee: stranger,
      decided: { by: gm },
    });
    expect(await decidedIds(caller)).toEqual([mine]);
    expect(await decidedIds(mate)).toEqual([mates]);
    expect(await decidedIds(teamLead)).toEqual([mine, mates].sort());
    expect(await decidedIds(stranger)).toEqual([theirs]);
    expect(await decidedIds(gm)).toEqual([mine, mates, theirs].sort());
  });

  it('keeps what a person decided themselves once the lead has gone to another team', async () => {
    const teamLead = await person('sales_team_lead', team);
    const mate = await person('sales_team_lead', team);
    const next = await person('tele_caller_cc', otherTeam);
    const moved = await suggestion(TASK, {
      subjectId: (await lead(next)).id,
      assignee: teamLead,
      decided: { by: teamLead },
    });
    expect(await decidedIds(teamLead)).toEqual([moved]);
    // A colleague of the same team could not decide it now, and did not then.
    expect(await decidedIds(mate)).toEqual([]);
  });

  it('answers a person with a role in each company by both under all of them, by its own in one', async () => {
    const both = await personOf([
      { entityId: HERE, roleKey: 'general_manager' },
      { entityId: THERE, roleKey: 'project_manager' },
    ]);
    const here = await suggestion(FACTS, { decided: { by: gm } });
    const lateHere = await suggestion(LATE, { decided: { by: gm } });
    const lateThere = await suggestion(LATE, { entityId: THERE, decided: { by: gm } });
    const factsThere = await suggestion(FACTS, { entityId: THERE, decided: { by: gm } });
    expect(await decidedIds(both.inOne(HERE))).toEqual([here, lateHere].sort());
    expect(await decidedIds(both.inOne(THERE))).toEqual([lateThere]);
    // Over both, only what every one of their roles allows.
    expect(await decidedIds(both.all)).toEqual([lateHere, lateThere].sort());
    expect(await decidedIds(both.all)).not.toContain(factsThere);
  });

  it('is refused to a role without the inbox, to an agent and with no grant', async () => {
    for (const role of ['field_engineer', 'agent:copilot'] as RoleKey[]) {
      await expect(decided(principalFor(role, [HERE]))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(decided(without(gm, 'agents.inbox.act'))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('goes back thirty days in India, from midnight there', async () => {
    // Today is 23 December in India; the thirtieth day back begins at midnight on 24 November.
    const first = await suggestion(FACTS, {
      decided: { by: gm, at: '2026-11-24T00:00:00+05:30' },
    });
    await suggestion(FACTS, { decided: { by: gm, at: '2026-11-23T23:59:59.999999+05:30' } });
    expect(await decidedIds(gm)).toEqual([first]);
    // A minute after midnight in India it is another day there, and still 23 December in London.
    const later = new Date('2026-12-23T18:31:00.000Z');
    expect(await decided(gm, later)).toEqual([]);
    expect(await decided(gm, new Date('2026-12-23T18:29:00.000Z'))).toHaveLength(1);
  });

  it('pages the latest first, none lost or shown twice when two were decided at one moment', async () => {
    const same = '2026-12-22T10:00:00.123456Z';
    const made = [
      await suggestion(FACTS, { decided: { by: gm, at: '2026-12-22T10:00:00.123457Z' } }),
      await suggestion(FACTS, { decided: { by: gm, at: same } }),
      await suggestion(FACTS, { decided: { by: gm, at: same } }),
      await suggestion(FACTS, { decided: { by: gm, at: same } }),
      await suggestion(FACTS, { decided: { by: gm, at: '2026-12-22T10:00:00.123455Z' } }),
    ];
    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const page = await asPrincipal(gm, (ctx) =>
        listInboxDecided(ctx, { limit: 2, ...(typeof cursor === 'string' ? { cursor } : {}) }, NOW),
      );
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor !== null && seen.length < 10);
    expect(seen).toHaveLength(5);
    expect(seen[0]).toBe(made[0]);
    expect(seen[4]).toBe(made[4]);
    expect([...seen].sort()).toEqual([...made].sort());
    const bad = Buffer.from(JSON.stringify({ t: 'yesterday', id: newId() })).toString('base64url');
    await expect(
      asPrincipal(gm, (ctx) => listInboxDecided(ctx, { limit: 2, cursor: bad }, NOW)),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('says what was done, by whom and about whom, and none of the words', async () => {
    const caller = await person('tele_caller_cc', team);
    const { id, accountId } = await lead(caller, { customer: 'Decided Farm' });
    const works = await project(caller.id);
    const sent = await suggestion(REPLY, {
      subjectId: accountId,
      decided: { by: gm },
      edited: true,
      input: { threadId: newId(), body: 'Rs 100 off for you' },
    });
    const not = await suggestion(TASK, {
      subjectId: id,
      assignee: caller,
      decided: { by: caller, state: 'rejected' },
    });
    const put = await suggestion(ASSIGN, {
      subjectId: id,
      decided: { by: gm, state: 'dismissed' },
    });
    const late = await suggestion(LATE, { subjectId: works.id, decided: { by: gm } });
    const passed = await routed(caller, { doneBy: caller });
    const shown = new Map((await decided(gm)).map((i) => [i.id, i]));
    expect(shown.get(sent)).toEqual({
      id: sent,
      entityId: HERE,
      group: REPLY,
      agent: 'agent:concierge',
      outcome: 'approved',
      edited: true,
      subjectType: 'account',
      subjectId: accountId,
      subjectName: 'Decided Farm',
      accountId,
      projectNo: null,
      decidedBy: gm.id,
      decidedByName: 'test user',
      decidedAt: '2026-12-23T08:00:00.000Z',
    });
    expect(shown.get(not)).toMatchObject({ outcome: 'rejected', edited: false, accountId });
    expect(shown.get(put)).toMatchObject({ outcome: 'dismissed', group: ASSIGN });
    expect(shown.get(late)).toMatchObject({ projectNo: works.no, subjectName: null });
    expect(shown.get(passed)).toMatchObject({
      group: 'routed_work',
      agent: null,
      outcome: 'completed',
      decidedBy: caller.id,
    });
    expect(JSON.stringify([...shown.values()])).not.toMatch(/Rs 100|Asked about a pump/);
    // The project manager reads no lead or customer the item is about.
    const reader = without(gm, 'crm.lead.read', 'crm.account.read', 'projects.read');
    for (const item of await decided(reader)) {
      expect(item).toMatchObject({ subjectName: null, accountId: null, projectNo: null });
    }
  });

  it('shows a decision the moment the command that exists has taken it', async () => {
    const item = await suggestion(FACTS);
    expect(await decided(gm, new Date())).toEqual([]);
    await asPrincipal(gm, (context) =>
      runCommand(rejectInboxItem, { context, audit, outbox }, { entityId: HERE, itemId: item }),
    );
    expect(await decided(gm, new Date())).toMatchObject([{ id: item, outcome: 'rejected' }]);
  });
});

describe('what waits, by company and kind', () => {
  it.each(ROLES)('counts for %s what the list offers', async (role, kinds) => {
    const who = await person(role);
    for (const kind of KINDS) {
      await suggestion(kind);
      await suggestion(kind, { decided: { by: gm } });
      await suggestion(kind, { entityId: THERE });
    }
    await suggestion(LATE);
    await routed(who);
    const counts = await waiting(who);
    expect(counts).toEqual(grouped(await open(who)));
    expect(Object.keys(counts).sort()).toEqual(
      [...kinds, 'routed_work'].map((k) => `${String(HERE)} ${k}`).sort(),
    );
    if (kinds.includes(LATE)) expect(counts[`${String(HERE)} ${LATE}`]).toBe(2);
  });

  it('counts for a caller and a team lead what each is offered', async () => {
    const caller = await person('tele_caller_cc', team);
    const stranger = await person('tele_caller_cc', otherTeam);
    const teamLead = await person('sales_team_lead', team);
    for (const who of [caller, stranger, stranger]) {
      await suggestion(TASK, { subjectId: (await lead(who)).id, assignee: who });
    }
    const key = `${String(HERE)} ${TASK}`;
    expect(await waiting(caller)).toEqual({ [key]: 1 });
    expect(await waiting(teamLead)).toEqual({ [key]: 1 });
    expect(await waiting(stranger)).toEqual({ [key]: 2 });
    expect(await waiting(gm)).toEqual({ [key]: 3 });
  });

  it('keeps the companies apart, and answers a person of several by their roles', async () => {
    const both = await personOf([
      { entityId: HERE, roleKey: 'general_manager' },
      { entityId: THERE, roleKey: 'project_manager' },
    ]);
    for (const entityId of OURS) {
      await suggestion(FACTS, { entityId });
      await suggestion(LATE, { entityId });
    }
    const [here, there] = OURS.map(String) as [string, string];
    expect(await waiting(both.all)).toEqual({ [`${here} ${LATE}`]: 1, [`${there} ${LATE}`]: 1 });
    expect(await waiting(both.inOne(HERE))).toEqual({
      [`${here} ${LATE}`]: 1,
      [`${here} ${FACTS}`]: 1,
    });
    expect(await waiting(both.inOne(THERE))).toEqual({ [`${there} ${LATE}`]: 1 });
  });

  it('counts past what the top bar stops at', async () => {
    const one = await suggestion(FACTS);
    await write(
      (tx) => tx`
        with a as (
          insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
          select app.uuid_v7(), x.entity_id, x.run_id, x.agent, x.action_type, x.input_json, x.autonomy, x.state, x.created_by
            from agent_actions x join inbox_items i on i.agent_action_id = x.id, generate_series(1, ${INBOX_COUNT_LIMIT})
           where i.id = ${one} returning id)
        insert into inbox_items (id, entity_id, kind, subject_type, subject_id, agent_action_id, created_by)
        select app.uuid_v7(), ${HERE}, 'agent_suggestion', 'opportunity', app.uuid_v7(), a.id, ${author.id} from a`,
    );
    expect(await waiting(gm)).toEqual({ [`${String(HERE)} ${FACTS}`]: INBOX_COUNT_LIMIT + 1 });
  });

  it('is refused to a role without the inbox and to an agent', async () => {
    for (const role of ['field_engineer', 'agent:copilot'] as RoleKey[]) {
      await expect(waiting(principalFor(role, [HERE]))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });
});

describe('work handed to a person', () => {
  const OTHERS: StaffRoleKey[] = ['inventory_manager', 'project_manager', 'accounts'];
  const complete = (who: Principal, itemId: string, entityId = HERE) =>
    asPrincipal(who, (context) =>
      runCommand(completeInboxItem, { context, audit, outbox }, { entityId, itemId }),
    );
  const stateOf = async (itemId: string) =>
    (
      await asMigrator(
        (m) => m<{ state: string }[]>`select state from inbox_items where id = ${itemId}`,
      )
    )[0]?.state;
  /** Everything a person is told of an item, on either pool. */
  const sees = async (who: Principal, item: string) => {
    const [listed, found, counted, top, onReader] = [
      await openIds(who),
      await openIds(who, { itemId: item }),
      await waiting(who),
      (await asPrincipal(who, (ctx) => countInbox(ctx))).open,
      (await executeQuery(who, {}, (ctx) => listInbox(ctx, { limit: 100 }))).items.map((i) => i.id),
    ];
    const all = [
      listed.includes(item),
      found.includes(item),
      counted[`${String(HERE)} routed_work`] !== undefined,
      top > 0,
      onReader.includes(item),
    ];
    expect(new Set(all).size, JSON.stringify(all)).toBe(1);
    return all[0];
  };

  it('is seen and counted by them and by who may give the lead, and by nobody else', async () => {
    const teamLead = await person('sales_team_lead', team);
    const mate = await person('sales_team_lead', team);
    const item = await routed(teamLead, { lead: (await lead(teamLead)).id });
    for (const who of [teamLead, mate, gm, await person('executive')]) {
      expect(await sees(who, item), who.roleKey).toBe(true);
    }
    const strangers = [
      await person('sales_team_lead', otherTeam),
      await person('tele_caller_cc', team),
      await person('store_manager'),
    ];
    for (const role of OTHERS) strangers.push(await person(role));
    for (const who of strangers) expect(await sees(who, item), who.roleKey).toBe(false);
  });

  it('is done by nobody else: refused by the command and by the table itself', async () => {
    const teamLead = await person('sales_team_lead', team);
    const item = await routed(teamLead, { lead: (await lead(teamLead)).id });
    for (const role of OTHERS) {
      const who = await person(role);
      await expect(complete(who, item), role).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'inbox_item_missing' },
      });
      const touched = await asPrincipal(who, (ctx) =>
        ctx.tx
          .update(schema.inboxItems)
          .set({ state: 'done', doneBy: who.id, doneAt: NOW, updatedBy: who.id })
          .where(eq(schema.inboxItems.id, item)),
      );
      expect(touched.count, role).toBe(0);
    }
    expect(await stateOf(item)).toBe('open');
    // From another company, and with a company the person does not work in.
    const elsewhere = await person('general_manager', undefined, THERE);
    await expect(complete(elsewhere, item, THERE)).rejects.toMatchObject({ code: 'not_found' });
    await expect(complete(elsewhere, item)).rejects.toMatchObject({ code: 'forbidden' });

    await expect(complete(teamLead, item)).resolves.toMatchObject({ state: 'done' });
    // The second press finds it done, whoever makes it.
    await expect(complete(gm, item)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('stands among what was decided for the same people, and for whoever closed it', async () => {
    const teamLead = await person('sales_team_lead', team);
    const item = await routed(teamLead, { lead: (await lead(teamLead)).id, doneBy: teamLead });
    expect(await decidedIds(teamLead)).toEqual([item]);
    expect(await decidedIds(gm)).toEqual([item]);
    for (const role of OTHERS) expect(await decidedIds(await person(role)), role).toEqual([]);
  });

  it('stays with whoever it was handed to, whatever their role', async () => {
    const accounts = await person('accounts');
    const item = await routed(accounts);
    expect(await openIds(accounts)).toEqual([item]);
    expect(await openIds(await person('accounts'))).toEqual([]);
    await expect(complete(accounts, item)).resolves.toMatchObject({ state: 'done' });
  });

  it('goes with its lead to another team, and is left to the company when its person is gone', async () => {
    const teamLead = await person('sales_team_lead', team);
    const other = await person('sales_team_lead', otherTeam);
    const { id } = await lead(teamLead);
    const item = await routed(teamLead, { lead: id });
    await write((tx) => tx`update inbox_items set team_id = ${otherTeam} where id = ${item}`);
    expect(await openIds(other)).toEqual([item]);
    await write((tx) => tx`delete from user_entity_roles where user_id = ${teamLead.id}`);
    expect(await openIds(gm)).toEqual([item]);
  });

  it('answers a person of two companies by what each of their roles allows', async () => {
    const both = await personOf([
      { entityId: HERE, roleKey: 'general_manager' },
      { entityId: THERE, roleKey: 'accounts' },
    ]);
    const teamLead = await person('sales_team_lead', team);
    const here = await routed(teamLead, { lead: (await lead(teamLead)).id });
    const there = await routed(teamLead, { entityId: THERE });
    const own = await routed({ ...teamLead, id: both.all.id }, { entityId: THERE });
    expect(await openIds(both.inOne(HERE))).toEqual([here]);
    expect(await openIds(both.inOne(THERE))).toEqual([own]);
    // Over both only what every one of their roles allows, and what was handed to them.
    expect(await openIds(both.all)).toEqual([own]);
    await expect(complete(both.all, there, THERE)).rejects.toMatchObject({ code: 'not_found' });
    expect(await stateOf(there)).toBe('open');
  });

  it('says how far the lead has come, and whom it was handed to', async () => {
    const teamLead = await person('sales_team_lead', team);
    const [fresh, called, qualified] = [
      await lead(teamLead, { customer: 'New Farm' }),
      await lead(teamLead, { customer: 'Called Farm' }),
      await lead(teamLead, { customer: 'Qualified Farm' }),
    ];
    await write(async (tx) => {
      await tx`insert into calls (id, entity_id, opportunity_id, caller_id, disposition_id, direction, number_series, attempt_no, started_at)
        values (${newId()}, ${HERE}, ${called.id}, ${teamLead.id}, ${newId()}, 'outbound', 'manual', 1, now())`;
      await tx`update opportunities set qualified_at = now() where id = ${qualified.id}`;
    });
    for (const { id } of [fresh, called, qualified]) await routed(teamLead, { lead: id });
    const asked = await routed(teamLead);
    const stands = new Map((await open(gm)).map((i) => [i.subjectName ?? i.id, i]));
    expect(stands.get('New Farm')?.details).toEqual({ kind: 'handed_lead', stands: 'not_called' });
    expect(stands.get('Called Farm')?.details).toEqual({ kind: 'handed_lead', stands: 'called' });
    expect(stands.get('Qualified Farm')?.details).toEqual({
      kind: 'handed_lead',
      stands: 'qualified',
    });
    expect(stands.get(asked)?.details).toBeUndefined();
    expect(stands.get(asked)?.summary).toEqual([
      { name: 'assigneeId', kind: 'person', value: teamLead.id, label: 'test user' },
    ]);
  });
});

describe('one kind, one company or one item of the list', () => {
  it('narrows the list and widens it to nobody', async () => {
    const who = principalFor('general_manager', OURS, { id: gm.id });
    const facts = await suggestion(FACTS);
    const factsThere = await suggestion(FACTS, { entityId: THERE });
    const late = await suggestion(LATE);
    const passed = await routed(gm);
    expect(await openIds(who, { group: FACTS })).toEqual([facts, factsThere].sort());
    expect(await openIds(who, { group: FACTS, entityId: HERE })).toEqual([facts]);
    expect(await openIds(who, { group: 'routed_work' })).toEqual([passed]);
    expect(await openIds(who, { entityId: THERE })).toEqual([factsThere]);
    expect(await openIds(who, { itemId: late })).toEqual([late]);
    // A company outside the request has nothing, whoever asks.
    expect(await openIds(gm, { entityId: THERE })).toEqual([]);
    expect(await openIds(gm, { itemId: factsThere })).toEqual([]);
  });

  it('finds the item an address names past the first page, and only while it is theirs', async () => {
    const caller = await person('tele_caller_cc', team);
    const mate = await person('tele_caller_cc', team);
    const oldest = await suggestion(TASK, {
      subjectId: (await lead(caller)).id,
      assignee: caller,
    });
    await suggestion(TASK, { subjectId: (await lead(caller)).id, assignee: caller });
    const first = await asPrincipal(caller, (ctx) => listInbox(ctx, { limit: 1 }));
    expect(first.items.map((i) => i.id)).not.toContain(oldest);
    expect(await openIds(caller, { itemId: oldest })).toEqual([oldest]);
    expect(await openIds(mate, { itemId: oldest })).toEqual([]);
    expect(await openIds(await person('accounts'), { itemId: oldest })).toEqual([]);
    const done = await suggestion(FACTS, { decided: { by: gm } });
    expect(await openIds(gm, { itemId: done })).toEqual([]);
  });
});

describe('what a suggestion would do', () => {
  const facts = { pumpDepthFt: 220, requiredHp: 7.5, discomConsumerNo: 'AB-1234' };

  it('shows the details to be saved to who reads the lead, and to nobody else', async () => {
    const caller = await person('tele_caller_cc', team);
    const { id } = await lead(caller, { customer: 'Details Farm' });
    const item = await suggestion(FACTS, { subjectId: id, input: { facts } });
    expect((await open(gm)).find((i) => i.id === item)?.details).toEqual({
      kind: 'qualification',
      facts,
    });
    const blind = without(gm, 'crm.lead.read');
    const [shown] = await open(blind);
    expect(shown).toMatchObject({ id: item, subjectName: null });
    expect(shown?.details).toBeUndefined();
  });

  it('shows the two leads that may be one, each only to who reads it', async () => {
    const caller = await person('tele_caller_cc', team);
    const first = await lead(caller, { customer: 'Twice Farm' });
    const second = await lead(caller);
    await suggestion(DUPLICATE, {
      subjectId: first.id,
      input: { otherOpportunityId: second.id },
    });
    const [shown] = await open(gm);
    expect(shown?.details).toMatchObject({
      kind: 'same_enquiry',
      leads: [
        { opportunityId: first.id, stageName: stage.name, ownerName: 'test user' },
        { opportunityId: second.id, stageName: stage.name, ownerName: 'test user' },
      ],
    });
    // The other lead in another company is out of the request's reach.
    await write((tx) => tx`update opportunities set entity_id = ${THERE} where id = ${second.id}`);
    const [narrowed] = await open(gm);
    expect(narrowed?.details).toMatchObject({ leads: [{ opportunityId: first.id }] });
    expect(JSON.stringify(narrowed)).not.toContain(second.id);
  });

  it('names the customer of a project to who reads the project, waiting and decided', async () => {
    const caller = await person('tele_caller_cc', team);
    const { accountId } = await lead(caller, { customer: 'Project Farm' });
    const works = await project(caller.id, accountId);
    const waits = await suggestion(LATE, { subjectId: works.id });
    const done = await suggestion(LATE, { subjectId: works.id, decided: { by: gm } });
    // The Project Manager reads the project, and no lead or customer.
    for (const who of [gm, await person('project_manager')]) {
      const [item] = await open(who, { itemId: waits });
      expect(item?.project, who.roleKey).toMatchObject({
        projectNo: works.no,
        customerName: 'Project Farm',
      });
      expect(await decided(who)).toMatchObject([
        { id: done, projectNo: works.no, subjectName: 'Project Farm' },
      ]);
    }
    const blind = without(gm, 'projects.read');
    expect((await open(blind, { itemId: waits }))[0]?.project).toBeNull();
    expect(JSON.stringify(await decided(blind))).not.toContain('Project Farm');
  });

  it('says nothing more of a kind whose card says it all, nor of details it cannot read', async () => {
    const caller = await person('tele_caller_cc', team);
    const { id } = await lead(caller, { customer: 'Plain Farm' });
    await suggestion(TASK, { subjectId: id, assignee: caller });
    await suggestion(FACTS, { subjectId: id, input: { facts: { pumpDepthFt: 'deep' } } });
    await suggestion(DUPLICATE, { subjectId: id, input: { otherOpportunityId: 'x' } });
    const shown = await open(gm);
    expect(shown).toHaveLength(3);
    for (const item of shown) {
      if (item.actionType !== DUPLICATE) expect(item.details).toBeUndefined();
    }
  });
});
