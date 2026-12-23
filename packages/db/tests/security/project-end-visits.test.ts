// The end of a project and its visits (docs/runs/phase7/fu-visits-end.md point 1): the definer that
// cancels an ended project's visits still to come, for whoever may end the project and nobody else,
// and the one that holds a project while a visit is saved; and the three behind the assistant's
// replies about a visit (the pick bound to its thanks, the project held while a reply is sent, and
// which replies can no longer be sent). Each role is a real person of company 1,
// since `app.request_is_person()` reads their row. The projects are this suite's own, written with
// the migrator connection; every call is rolled back.
import {
  AGENT_PRINCIPAL_IDS,
  AGENT_ROLE_KEYS,
  hasGrant,
  newId,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestUser,
  principalFor,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  withoutContext,
  type WhatsAppCustomerFixture,
} from '../../src/testing/index';

const E = 1;
const OTHER = 2;

let manager: Principal;
let engineer: Principal;
const workers = (entityId = E): Principal =>
  principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

interface Project {
  id: string;
  /** Proposed, tomorrow. */
  proposed: string;
  /** Confirmed, tomorrow. */
  confirmed: string;
  /** Confirmed, an hour ago. */
  past: string;
  step: string;
  customer: WhatsAppCustomerFixture;
}

/** The assistant's two replies about a visit of a project, and the chat they are on. */
interface Replies {
  threadId: string;
  offer: string;
  thanks: string;
}

/** A project in `state` with its order in `order`, and three visits of the suite's engineer. */
async function makeProject(
  state: 'active' | 'on_hold' | 'completed' | 'cancelled',
  order: 'confirmed' | 'cancelled' = 'confirmed',
): Promise<Project> {
  const c = await whatsappCustomer(E);
  const orderId = newId();
  const id = newId();
  const step = newId();
  const made = { id, proposed: newId(), confirmed: newId(), past: newId(), step, customer: c };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, cancel_reason, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${orderId}, ${E}, ${`PV/SO/2098-99/${orderId.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', ${order},
                ${order === 'cancelled' ? 'project end suite' : null}, 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, hold_reason, cancel_reason, state_changed_at, created_by)
        values (${id}, ${E}, ${`PV/PRJ/2098-99/${id.slice(-8)}`}, '2098-99', ${orderId}, ${c.accountId},
                'farmer_pumps', 'none', 'standard', ${state},
                ${state === 'on_hold' ? 'project end suite' : null},
                ${state === 'cancelled' ? 'project end suite' : null}, now() - interval '1 minute',
                ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${step}, ${E}, ${id}, 1, 'survey')`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                 ends_at, state, travel_min, override_reason, proposed_by, confirmed_at, confirmed_by, created_by)
        values
        (${made.proposed}, ${E}, ${id}, ${step}, ${engineer.id}, now() + interval '24 hours',
         now() + interval '25 hours', 'proposed', 20, null, ${manager.id}, null, null, ${manager.id}),
        (${made.confirmed}, ${E}, ${id}, ${step}, ${engineer.id}, now() + interval '26 hours',
         now() + interval '27 hours', 'confirmed', 35, 'both are close by', ${manager.id}, now(),
         ${manager.id}, ${manager.id}),
        (${made.past}, ${E}, ${id}, ${step}, ${engineer.id}, now() - interval '1 hour', now(),
         'confirmed', 10, null, ${manager.id}, now(), ${manager.id}, ${manager.id})`;
    }),
  );
  return made;
}

/**
 * A chat of the project's customer with an offer of two times, the first picked as the project's
 * proposed visit; the reply that carries the times, and the thanks, bound when `bound`.
 */
async function makeReplies(project: Project, bound = true): Promise<Replies> {
  const { channelId } = await whatsappChannel(E);
  const c = project.customer;
  const made = { threadId: newId(), offer: newId(), thanks: newId() };
  const runId = newId();
  const batch = newId();
  const agent = AGENT_PRINCIPAL_IDS['agent:concierge'];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                 contact_phone_id, opportunity_id, created_by)
        values (${made.threadId}, ${E}, ${channelId}, ${c.waId}, ${c.accountId}, ${c.phoneId},
                ${c.opportunityId}, ${manager.id})`;
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome,
                 request_id)
        values (${runId}, ${E}, 'agent:concierge', ${agent}, 'project end suite',
                'messaging.reply.send', 'proposed', 'project end suite')`;
      for (const id of [made.offer, made.thanks]) {
        await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json,
                   autonomy, state, created_by)
          values (${id}, ${E}, ${runId}, 'agent:concierge', 'messaging.reply.send',
                  ${tx.json({ threadId: made.threadId })}, 'needs_approval', 'proposed', ${agent})`;
      }
      for (const position of [1, 2]) {
        const first = position === 1;
        await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id,
                   position, engineer_id, starts_at, ends_at, expires_at, chosen_at, slot_id,
                   action_id, thanks_action_id, created_by)
          values (${newId()}, ${E}, ${made.threadId}, ${project.id}, ${project.step}, ${batch},
                  ${position}, ${engineer.id}, now() + interval '24 hours', now() + interval '25 hours',
                  now() + interval '20 hours', ${first ? tx`now()` : null},
                  ${first ? project.proposed : null}, ${made.offer},
                  ${first && bound ? made.thanks : null}, ${agent})`;
      }
    }),
  );
  return made;
}

class RolledBack extends Error {
  constructor(readonly rows: Record<string, unknown>[]) {
    super('rolled back');
  }
}

interface Outcome {
  rows?: Record<string, unknown>[];
  code?: string | undefined;
  constraint?: string | undefined;
}

/** Runs the statements as `who` in one transaction and rolls it back: the last one's rows. */
async function trial(who: Principal, statements: SQL[]): Promise<Outcome> {
  try {
    return await withRequestContext(who, {}, async ({ tx }) => {
      let rows: Record<string, unknown>[] = [];
      for (const statement of statements) {
        rows = await tx.execute(statement);
      }
      throw new RolledBack([...rows]);
    });
  } catch (error) {
    const cause = (error as Error).cause ?? error;
    if (cause instanceof RolledBack) return { rows: cause.rows };
    const e = cause as { code?: string; constraint_name?: string };
    return { code: e.code, constraint: e.constraint_name };
  }
}

const cancelVisits = (projectId: string, entityId = E) => sql`
  select slot_id::text as slot_id, state_before, confirmed_by::text as confirmed_by
    from app.cancel_visits_of_ended_project(${entityId}::smallint, ${projectId}::uuid)`;
const hold = (projectId: string, entityId = E) =>
  sql`select app.hold_visit_project(${entityId}::smallint, ${projectId}::uuid)`;
const REFUSED = { code: '42501' };
const NOT_ENDED = { code: '23514', constraint: 'project_not_ended' };

let ended: Project;
let completed: Project;
let active: Project;
let onHold: Project;
/** Cancelled with its order, as the platform leaves it. */
let withOrder: Project;

beforeAll(async () => {
  const person = async (role: 'project_manager' | 'field_engineer') => {
    const user = await createTestUser([{ entityId: E, roleKey: role }], {
      name: `project end suite ${role}`,
    });
    return principalFor(role, [E], { id: user.id });
  };
  manager = await person('project_manager');
  engineer = await person('field_engineer');
  ended = await makeProject('cancelled');
  completed = await makeProject('completed');
  active = await makeProject('active');
  onHold = await makeProject('on_hold');
  withOrder = await makeProject('cancelled', 'cancelled');
});

afterAll(async () => {
  await closeDb();
});

const cancelledOf = (project: Project) => [
  { slot_id: project.proposed, state_before: 'proposed', confirmed_by: null },
  { slot_id: project.confirmed, state_before: 'confirmed', confirmed_by: manager.id },
];

describe('app.cancel_visits_of_ended_project()', () => {
  it('answers each person’s role as it may end the project, and refuses every other', async () => {
    const allowed: string[] = [];
    for (const role of STAFF_ROLE_KEYS) {
      const user = await createTestUser([{ entityId: E, roleKey: role }], {
        name: `project end suite ${role}`,
      });
      const who = principalFor(role, [E], { id: user.id });
      const outcome = await trial(who, [cancelVisits(ended.id)]);
      const may = hasGrant(who.permissions, 'projects.write', 'entity');
      if (may) allowed.push(role);
      expect({ role, outcome }).toMatchObject({
        role,
        outcome: may ? { rows: cancelledOf(ended) } : REFUSED,
      });
    }
    expect(allowed.sort()).toEqual(['executive', 'general_manager', 'project_manager']);
  });

  it('refuses every agent, a voice session of a person who may, and a person who does not exist', async () => {
    for (const role of AGENT_ROLE_KEYS) {
      const who = principalFor(role, [E], { id: AGENT_PRINCIPAL_IDS[role] });
      expect({ role, ...(await trial(who, [cancelVisits(ended.id)])) }).toMatchObject({
        role,
        ...REFUSED,
      });
    }
    const voice: Principal = { ...manager, kind: 'voice_session', voiceSessionId: newId() };
    expect(await trial(voice, [cancelVisits(ended.id)])).toMatchObject(REFUSED);
    expect(
      await trial(principalFor('project_manager', [E]), [cancelVisits(ended.id)]),
    ).toMatchObject(REFUSED);
  });

  it('gives the workers only a project cancelled with its order', async () => {
    expect((await trial(workers(), [cancelVisits(withOrder.id)])).rows).toEqual(
      cancelledOf(withOrder),
    );
    for (const project of [ended, completed, active, onHold]) {
      expect(await trial(workers(), [cancelVisits(project.id)])).toEqual(NOT_ENDED);
    }
    // And no visit by any other statement.
    for (const statement of [
      sql`update schedule_slots set state = 'cancelled', cancel_reason = 'project_cancelled',
                 confirmed_at = null, confirmed_by = null
           where id = ${withOrder.confirmed} returning id`,
      sql`select id from schedule_slots where project_id = ${withOrder.id}`,
    ]) {
      const outcome = await trial(workers(), [statement]);
      expect(outcome.code === '42501' || outcome.rows?.length === 0).toBe(true);
    }
  });

  it('refuses a project still going on or on hold, another company’s, and one there is not', async () => {
    for (const project of [active, onHold]) {
      expect(await trial(manager, [cancelVisits(project.id)])).toEqual(NOT_ENDED);
    }
    const other = await createTestUser([{ entityId: OTHER, roleKey: 'project_manager' }]);
    const theirs = principalFor('project_manager', [OTHER], { id: other.id });
    for (const [who, project, entityId] of [
      // Their own company named with this one's project, then this company outside their request.
      [theirs, ended.id, OTHER],
      [theirs, ended.id, E],
      [manager, ended.id, OTHER],
      [manager, newId(), E],
      [workers(OTHER), withOrder.id, OTHER],
      [workers(OTHER), withOrder.id, E],
    ] as const) {
      expect(await trial(who, [cancelVisits(project, entityId)])).toMatchObject(REFUSED);
    }
  });

  it('refuses a call with no context', async () => {
    for (const statement of [cancelVisits(ended.id), hold(active.id)]) {
      const code = await withoutContext(statement).then(
        () => 'answered',
        (e: unknown) => (((e as Error).cause ?? e) as { code?: string }).code,
      );
      expect(code).toBe('42501');
    }
  });

  it('changes only the state, its time and reason, the confirmation and who wrote it, once', async () => {
    const visits = sql`select to_jsonb(s) as visit from schedule_slots s
                        where project_id = ${completed.id} order by id`;
    const rows = async (statements: SQL[]) => {
      const outcome = await trial(manager, statements);
      return new Map(
        (outcome.rows ?? []).map((r) => {
          const visit = r.visit as Record<string, unknown>;
          return [visit.id as string, visit];
        }),
      );
    };
    const before = await rows([visits]);
    const after = await rows([cancelVisits(completed.id), visits]);
    expect(after.get(completed.past)).toEqual(before.get(completed.past));
    for (const id of [completed.proposed, completed.confirmed]) {
      expect(after.get(id)).toEqual({
        ...before.get(id),
        state: 'cancelled',
        state_changed_at: expect.any(String) as unknown,
        cancel_reason: 'project_completed',
        confirmed_at: null,
        confirmed_by: null,
        updated_by: manager.id,
        updated_at: expect.any(String) as unknown,
      });
    }
    // Asked again in the same change, it finds nothing left to cancel.
    expect(
      (await trial(manager, [cancelVisits(completed.id), cancelVisits(completed.id)])).rows,
    ).toEqual([]);
  });
});

describe('the visits’ guard after the end of a project', () => {
  it('lets no agent cancel a visit for its project’s end, nor an engineer', async () => {
    const statement = sql`update schedule_slots
      set state = 'cancelled', cancel_reason = 'project_cancelled', confirmed_at = null,
          confirmed_by = null
      where id = ${ended.confirmed} returning id`;
    for (const who of [
      principalFor('agent:orchestrator', [E], { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] }),
      engineer,
    ]) {
      expect(await trial(who, [statement])).toMatchObject(REFUSED);
    }
  });
});

describe('app.hold_visit_project()', () => {
  it('is for whoever schedules visits in the company, and answers whether it has the project', async () => {
    for (const role of [...STAFF_ROLE_KEYS, ...AGENT_ROLE_KEYS]) {
      const who = principalFor(role, [E]);
      const may = hasGrant(who.permissions, 'projects.schedule.write', 'entity');
      const outcome = await trial(who, [hold(active.id)]);
      expect({ role, outcome }).toMatchObject({
        role,
        outcome: may ? { rows: [{ hold_visit_project: true }] } : REFUSED,
      });
    }
    expect(await trial(manager, [hold(newId())])).toEqual({
      rows: [{ hold_visit_project: false }],
    });
    expect(await trial(workers(), [hold(active.id)])).toMatchObject(REFUSED);
    expect(await trial(manager, [hold(active.id, OTHER)])).toMatchObject(REFUSED);
  });
});

describe('the assistant’s replies about a visit', () => {
  let ofEnded: Replies;
  let ofCompleted: Replies;
  let ofActive: Replies;
  let ofOnHold: Replies;
  let unbound: Replies;
  let sender: Principal;
  beforeAll(async () => {
    ofEnded = await makeReplies(ended);
    ofCompleted = await makeReplies(completed);
    ofActive = await makeReplies(active);
    ofOnHold = await makeReplies(onHold);
    unbound = await makeReplies(await makeProject('active'), false);
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }], {
      name: 'project end suite caller',
    });
    sender = principalFor('tele_caller_lc', [E], { id: user.id });
  });

  const holdReply = (action: string) =>
    sql`select app.hold_visit_reply_project(${action}::uuid) as ended`;
  const which = (actions: readonly string[]) => sql`
    select action_id::text as id
      from app.visit_replies_of_ended_projects(${`{${actions.join(',')}}`}::uuid[]) order by 1`;
  const bindPick = (slot: string, action: string) =>
    sql`select app.visit_pick_bind(${slot}::uuid, ${action}::uuid) as bound`;

  it('says whether the project of a reply has ended, to a person who sends messages in the company', async () => {
    for (const [replies, answer] of [
      [ofEnded, true],
      [ofCompleted, true],
      [ofActive, false],
      [ofOnHold, false],
    ] as const) {
      for (const action of [replies.offer, replies.thanks]) {
        expect(await trial(sender, [holdReply(action)])).toEqual({ rows: [{ ended: answer }] });
      }
    }
    expect(await trial(sender, [holdReply(newId())])).toEqual({ rows: [{ ended: false }] });
    const all = [ofEnded, ofCompleted, ofActive, ofOnHold].flatMap((r) => [r.offer, r.thanks]);
    expect(await trial(sender, [which(all)])).toEqual({
      rows: [ofEnded.offer, ofEnded.thanks, ofCompleted.offer, ofCompleted.thanks]
        .sort()
        .map((id) => ({ id })),
    });
  });

  it('tells another company nothing', async () => {
    const user = await createTestUser([{ entityId: OTHER, roleKey: 'general_manager' }]);
    const theirs = principalFor('general_manager', [OTHER], { id: user.id });
    expect(await trial(theirs, [holdReply(ofEnded.offer)])).toEqual({ rows: [{ ended: false }] });
    expect(await trial(theirs, [which([ofEnded.offer])])).toEqual({ rows: [] });
  });

  it('refuses every agent, the workers and a person without the grant', async () => {
    for (const role of AGENT_ROLE_KEYS) {
      const who = principalFor(role, [E], { id: AGENT_PRINCIPAL_IDS[role] });
      for (const statement of [holdReply(ofEnded.offer), which([ofEnded.offer])]) {
        expect({ role, ...(await trial(who, [statement])) }).toMatchObject({ role, ...REFUSED });
      }
    }
    for (const role of STAFF_ROLE_KEYS) {
      const user = await createTestUser([{ entityId: E, roleKey: role }]);
      const who = principalFor(role, [E], { id: user.id });
      const may = (key: 'messaging.send' | 'agents.inbox.act') =>
        hasGrant(who.permissions, key, 'own');
      expect({ role, ...(await trial(who, [holdReply(ofEnded.offer)])) }).toMatchObject({
        role,
        ...(may('messaging.send') ? { rows: [{ ended: true }] } : REFUSED),
      });
      expect({ role, ...(await trial(who, [which([ofEnded.offer])])) }).toMatchObject({
        role,
        ...(may('agents.inbox.act') ? { rows: [{ id: ofEnded.offer }] } : REFUSED),
      });
    }
    expect(await trial(workers(), [holdReply(ofEnded.offer)])).toMatchObject(REFUSED);
    expect(await trial(workers(), [which([ofEnded.offer])])).toMatchObject(REFUSED);
  });

  it('binds a pick to its thanks once, on the assistant’s own chat', async () => {
    const [offer] = await asMigrator(
      (m) => m<{ slot: string }[]>`select slot_id::text as slot from visit_offers
        where thread_id = ${unbound.threadId} and slot_id is not null`,
    );
    const slot = offer?.slot ?? '';
    const concierge = principalFor('agent:concierge', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
    });
    const onChat = async (threadId: string, statements: SQL[]) => {
      try {
        return await withRequestContext(concierge, { agentThreadId: threadId }, async ({ tx }) => {
          let rows: Record<string, unknown>[] = [];
          for (const statement of statements) rows = await tx.execute(statement);
          throw new RolledBack([...rows]);
        });
      } catch (error) {
        const cause = (error as Error).cause ?? error;
        if (cause instanceof RolledBack) return cause.rows;
        return (cause as { constraint_name?: string }).constraint_name;
      }
    };
    const bind = bindPick(slot, unbound.thanks);
    expect(await onChat(unbound.threadId, [bind])).toEqual([{ bound: 1 }]);
    expect(await onChat(unbound.threadId, [bind, bind])).toEqual([{ bound: 0 }]);
    // Another chat's reply, or its visit.
    expect(await onChat(ofActive.threadId, [bind])).toBe('visit_offer_missing');
    expect(await onChat(ofActive.threadId, [bindPick(slot, ofActive.thanks)])).toEqual([
      { bound: 0 },
    ]);
    for (const who of [manager, sender, workers()]) {
      expect(await trial(who, [bind])).toMatchObject(REFUSED);
    }
  });
});
