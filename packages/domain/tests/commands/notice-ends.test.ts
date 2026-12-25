import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type NoticeBatchDto,
  type NoticeDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
  tierId,
  type MigratorTx,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { logCall } from '../../src/commands/calls/log-call';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { createLead } from '../../src/commands/crm/create-lead';
import { reassignAllLeads } from '../../src/commands/crm/reassign-all';
import { notifyEvent, recordPush, scanNotices } from '../../src/commands/notifications/notify';
import {
  markAllNoticesRead,
  markNoticesRead,
  setNotificationSettings,
} from '../../src/commands/notifications/own';
import { releaseCredit } from '../../src/commands/sales/release-credit';
import { databaseNoticeEnder } from '../../src/notifications/notice-ends';
import { istMinute } from '../../src/notifications/push-plan';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { countNotices, listNotices, noticePushDue } from '../../src/queries/notifications/notices';
import { heldCommand, meets } from '../held-command';
import { asShown } from '../sales-shown';

// How a notice ends when people work (docs/runs/phase7/fu-next-person.md, cut 1): the real commands, each
// in its own transaction, and the notify worker beside them. A call ends the lead's notice as it is
// logged; an event that comes after the act tells nobody; the act and the worker at the same moment
// leave nothing on the bell that is done; many leads given on at once are one notice; and the late
// first calls of a company are one that counts. Each kind's own end is in notice-kinds.test.ts.

vi.setConfig({ testTimeout: 60_000 });

const E = 2;
const RUN = testTag(6);
let team: string;
let caller: Principal;
let converter: Principal;
let teamLead: Principal;
let outcome: string;
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

const person = async (
  roleKey: 'tele_caller_cc' | 'tele_caller_lc' | 'sales_team_lead',
): Promise<Principal> => {
  const { id } = await createTestUser([{ entityId: E, roleKey, teamId: team }]);
  return principalFor(roleKey, [E], { id, teamId: team });
};

beforeAll(async () => {
  team = await createTestTeam(E, 'notice ends team');
  caller = await person('tele_caller_cc');
  converter = await person('tele_caller_lc');
  teamLead = await person('sales_team_lead');
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from call_dispositions
      where entity_id is null and archived_at is null and next_action = 'retry'
        and (segment is null or segment = 'farmer_pumps') limit 1`,
  );
  if (row === undefined) throw new Error('no outcome to log a call with');
  outcome = row.id;
});
afterAll(closeDb);

function run<T = unknown>(
  who: Principal,
  command: AnyCommand,
  input: unknown,
  entityId = E,
): Promise<T> {
  return executeCommand(who, { entityIds: [entityId] }, command, input) as Promise<T>;
}

const newLead = async (owner: Principal): Promise<string> =>
  (
    await run<{ id: string }>(owner, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Ends customer ${RUN}`, phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Ends village', pin: '422001' },
    })
  ).id;

const assign = (leadId: string, to: Principal, by = teamLead) =>
  run(by, assignOpportunity, { entityId: E, opportunityId: leadId, ownerId: to.id });
const callInput = (leadId: string) => ({
  entityId: E,
  opportunityId: leadId,
  dispositionId: outcome,
});
/** Noon in India today: a call is logged for a start in calling hours, whenever the suite runs. */
const NOON = new Date(`${istCalendarDate(new Date())}T12:00:00+05:30`);
const call = (who: Principal, leadId: string) =>
  executeCommand(who, { entityIds: [E] }, logCall, callInput(leadId), { now: NOON });

/** The assignments of leads as the outbox holds them, given to the notify worker as they came. */
async function assignedEvents(leadIds: readonly string[], ownerId: string) {
  const rows = await asOutboxPublisher(
    (m) => m<{ id: string; aggregate_id: string; payload_json: Record<string, unknown> }[]>`
      select id, aggregate_id, payload_json from outbox_events
       where type = 'crm.opportunity.assigned' and aggregate_id = any (${[...leadIds]})
         and payload_json ->> 'ownerId' = ${ownerId}
       order by created_at, id`,
  );
  return rows.map((r) => ({
    event: 'crm.opportunity.assigned',
    entityId: E,
    eventId: r.id,
    opportunityId: r.aggregate_id,
    ownerId,
    assignedById: r.payload_json.assignedById,
  }));
}
const deliver = async (leadIds: readonly string[], to: Principal): Promise<NoticeBatchDto[]> => {
  const out: NoticeBatchDto[] = [];
  for (const input of await assignedEvents(leadIds, to.id)) {
    out.push(await run<NoticeBatchDto>(workers(), notifyEvent, input));
  }
  return out;
};

const list = (who: Principal): Promise<NoticeDto[]> =>
  executeQuery(who, { entityIds: [E] }, (c) => listNotices(c, { limit: 50 })).then((p) => p.items);
const count = (who: Principal): Promise<number> =>
  executeQuery(who, { entityIds: [E] }, (c) => countNotices(c)).then((r) => r.unread);

/** The ender of the real runner, for a command a test holds open. */
const live = { notices: databaseNoticeEnder, now: NOON };

class Undo extends Error {}

/** As the notify worker's definers, in a transaction that leaves nothing. */
async function undone(work: (tx: MigratorTx) => Promise<void>): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${SYSTEM_WORKERS_PRINCIPAL_ID}, true),
                      set_config('app.entity_ids', ${`{${String(E)}}`}, true),
                      set_config('app.permissions', 'notifications.send:entity', true)`;
      await work(tx);
      throw new Undo();
    }),
  ).catch((e: unknown) => {
    if (!(e instanceof Undo)) throw e;
  });
}

describe('the act ends the notice', () => {
  it('a call ends the notice of a lead as it is logged, for the bell and the panel', async () => {
    const [who, other] = [await person('tele_caller_lc'), await person('tele_caller_lc')];
    const lead = await newLead(caller);
    await assign(lead, who);
    await deliver([lead], who);
    expect(await count(who)).toBe(1);
    expect((await list(who))[0]).toMatchObject({
      type: 'lead_assigned',
      count: null,
      readAt: null,
      endedAt: null,
    });

    await call(who, lead);
    expect(await count(who)).toBe(0);
    const [done] = await list(who);
    // Kept, as done; not said to be read, since nobody read it.
    expect(done).toMatchObject({ type: 'lead_assigned', opportunityId: lead, readAt: null });
    expect(done?.endedAt).not.toBeNull();
    // Given to somebody else and back again is a new notice; the old one stays done.
    await assign(lead, other);
    await assign(lead, who);
    await deliver([lead], who);
    const again = await list(who);
    expect(again.map((n) => n.endedAt === null)).toEqual([true, false]);
    expect(again[1]?.id).toBe(done?.id);
  });

  it('an event that comes after the act tells nobody, and one that comes twice tells once', async () => {
    const who = await person('tele_caller_lc');
    const [called, waiting] = [await newLead(caller), await newLead(caller)];
    await assign(called, who);
    await call(who, called);
    const [late] = await deliver([called], who);
    expect(late?.notices).toEqual([]);
    expect(await list(who)).toEqual([]);

    await assign(waiting, who);
    const [first] = await deliver([waiting], who);
    const [twice] = await deliver([waiting], who);
    expect(first?.notices).toHaveLength(1);
    expect(twice?.notices).toEqual([]);
    expect(await list(who)).toHaveLength(1);
  });

  it('an event whose id names a time far ahead is told as one that happened now', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    const event = {
      event: 'crm.opportunity.assigned',
      entityId: E,
      eventId: `ff${newId().slice(2)}`,
      opportunityId: lead,
      ownerId: who.id,
      assignedById: teamLead.id,
    };
    expect((await run<NoticeBatchDto>(workers(), notifyEvent, event)).notices).toHaveLength(1);
    await call(who, lead);
    expect(await count(who)).toBe(0);
  });

  it('a command that works through others ends what each of them settled', async () => {
    const [who, other] = [await person('tele_caller_cc'), await person('tele_caller_lc')];
    const leads = [await newLead(caller), await newLead(caller)];
    for (const lead of leads) await assign(lead, who);
    await deliver(leads, who);
    expect(await count(who)).toBe(2);
    await run(teamLead, reassignAllLeads, {
      entityId: E,
      fromUserId: who.id,
      toUserId: other.id,
    });
    expect(await count(who)).toBe(0);
    // Mark all as read says nothing of what is over: nobody read it.
    expect(await run(who, markAllNoticesRead, {})).toEqual({ read: 0 });
    expect((await list(who)).map((n) => n.readAt)).toEqual([null, null]);
  });

  it('an act that is rolled back ends nothing', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    await deliver([lead], who);
    const held = await heldCommand(who, logCall, callInput(lead), { entityIds: [E] }, live);
    // Its server process ends before it commits.
    await asMigrator((m) => m`select pg_terminate_backend(${held.pid})`);
    await expect(held.commit()).rejects.toThrow();
    expect(await count(who)).toBe(1);
    expect((await list(who))[0]?.endedAt).toBeNull();
  });

  it('reaches only the companies of the request', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    await deliver([lead], who);
    await call(who, lead);
    await asMigrator((m) => m`update notifications set ended_at = null where user_id = ${who.id}`);
    const ask = (entityIds: number[]) =>
      asPrincipal(principalFor('general_manager', entityIds), (c) =>
        databaseNoticeEnder.end(c.tx, [{ type: 'opportunity', id: lead }]),
      );
    await ask([1]);
    expect(await count(who)).toBe(1);
    // Somebody of the company who has nothing to do with the lead ends only what is over.
    await ask([E]);
    expect(await count(who)).toBe(0);
  });

  it('a hold set again is a new notice, for the Executive and for who made the order', async () => {
    const { id } = await createTestUser([{ entityId: E, roleKey: 'executive' }]);
    const executive = principalFor('executive', [E], { id });
    const [account, order] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'dealer', ${`Ends dealer ${RUN}`}, ${converter.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${E}, ${converter.id}, ${converter.id})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id,
                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                    round_off, grand_total, created_by, credit_held_at, credit_hold_reason, credit_hold_json)
          values (${order}, ${E}, ${`NE/${RUN}`}, '2098-99', ${account}, ${tierId('dealer')}, '08', 'intra',
                  'draft', 0, 0, 0, 0, 0, 0, 0, ${converter.id}, now(), 'credit_limit_missing', '{}')`;
      }),
    );
    const held = () =>
      run<NoticeBatchDto>(workers(), notifyEvent, {
        event: 'sales.order.credit_held',
        entityId: E,
        eventId: newId(),
        orderId: order,
      });
    const of = async (who: Principal) =>
      (await list(who)).filter((n) => n.subjectId === order).map((n) => n.endedAt !== null);
    await held();
    expect([await of(executive), await of(converter)]).toEqual([[false], [false]]);
    const release = { entityId: E, orderId: order, reason: 'The dealer paid today' };
    await run(
      executive,
      releaseCredit,
      await asShown(executive, { entityIds: [E] }, releaseCredit, release),
    );
    expect([await of(executive), await of(converter)]).toEqual([[true], [true]]);
    // The event of the hold comes again after its release: nothing.
    expect((await held()).notices).toEqual([]);
    await asMigrator(
      (
        m,
      ) => m`update sales_orders set credit_held_at = now(), credit_hold_reason = 'credit_overdue',
                      credit_hold_json = '{}', credit_released_at = null, credit_release_by = null,
                      credit_release_reason = null
                where id = ${order}`,
    );
    await held();
    expect([await of(executive), await of(converter)]).toEqual([
      [false, true],
      [false, true],
    ]);
  });
});

describe('two at the same moment', () => {
  it('the worker waits for an act that is going on, and then has nothing to tell', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    const held = await heldCommand(who, logCall, callInput(lead), { entityIds: [E] }, live);
    const met = await meets(held, () => deliver([lead], who));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(met.other?.flatMap((b) => b.notices)).toEqual([]);
    expect(await list(who)).toEqual([]);
  });

  it('the act waits for a worker that is writing, and ends what it wrote', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    const [event] = await assignedEvents([lead], who.id);
    const held = await heldCommand<NoticeBatchDto>(workers(), notifyEvent, event, {
      entityIds: [E],
    });
    const met = await meets(held, () => call(who, lead));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(met.held.notices).toHaveLength(1);
    expect((await list(who)).map((n) => n.endedAt !== null)).toEqual([true]);
    expect(await count(who)).toBe(0);
  });

  it('two people who settle the last leads of one notice at once leave none waiting', async () => {
    const [from, who] = [await person('tele_caller_cc'), await person('tele_caller_lc')];
    const leads = [await newLead(from), await newLead(from)];
    await run(teamLead, reassignAllLeads, {
      entityId: E,
      fromUserId: from.id,
      toUserId: who.id,
    });
    await deliver(leads, who);
    expect((await list(who)).map((n) => [n.count, n.endedAt])).toEqual([[2, null]]);
    const held = await heldCommand(
      who,
      logCall,
      callInput(leads[0] ?? ''),
      { entityIds: [E] },
      live,
    );
    const met = await meets(held, () => assign(leads[1] ?? '', converter));
    expect(met.refused).toBeUndefined();
    expect((await list(who)).map((n) => n.endedAt !== null)).toEqual([true]);
  });

  it('the person marks theirs read while the act ends it, and both hold', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    await deliver([lead], who);
    const held = await heldCommand(who, logCall, callInput(lead), { entityIds: [E] }, live);
    const [open] = await list(who);
    const met = await meets(held, () =>
      run<{ read: number }>(who, markNoticesRead, { ids: [open?.id] }),
    );
    expect(met).toMatchObject({ waited: true, other: { read: 1 } });
    const [after] = await list(who);
    expect(after?.readAt).not.toBeNull();
    expect(after?.endedAt).not.toBeNull();
  });
});

describe('many leads given on at once (H5)', () => {
  /** Leads of a colleague who leaves, all given to `to` in one act. */
  async function givenOn(to: Principal, many: number): Promise<string[]> {
    const from = await person('tele_caller_cc');
    const leads: string[] = [];
    for (let i = 0; i < many; i += 1) leads.push(await newLead(from));
    const { moved } = await run<{ moved: number }>(teamLead, reassignAllLeads, {
      entityId: E,
      fromUserId: from.id,
      toUserId: to.id,
    });
    expect(moved).toBe(many);
    return leads;
  }

  it('are one notice that counts, whatever order and however often their events come', async () => {
    const who = await person('tele_caller_lc');
    const leads = await givenOn(who, 5);
    const events = await assignedEvents(leads, who.id);
    expect(events).toHaveLength(5);
    // All at once, as a queue delivers them, and all of them again.
    const batches = await Promise.all(
      [...events, ...events].map((e) => run<NoticeBatchDto>(workers(), notifyEvent, e)),
    );
    expect(batches.flatMap((b) => b.notices)).toEqual([
      expect.objectContaining({ userId: who.id, subjectId: who.id, payload: { count: 5 } }),
    ]);
    expect(await count(who)).toBe(1);
    const items = await list(who);
    expect(items).toHaveLength(1);
    // It names the company it counts in, and no customer.
    expect(items[0]).toMatchObject({
      type: 'lead_assigned',
      subjectType: 'user',
      count: 5,
      customerName: null,
      accountId: null,
    });
    expect(items[0]?.companyName).not.toBeNull();

    // It ends with the last of them: called, or no longer theirs.
    for (const lead of leads.slice(0, 4)) await call(who, lead);
    expect(await count(who)).toBe(1);
    await assign(leads[4] ?? '', converter);
    expect(await count(who)).toBe(0);
    expect((await list(who)).map((n) => [n.count, n.endedAt !== null])).toEqual([[5, true]]);
  });

  it('are one when two of their events meet: the second waits, and finds them told', async () => {
    const who = await person('tele_caller_lc');
    const [first, second] = await assignedEvents(await givenOn(who, 2), who.id);
    const held = await heldCommand<NoticeBatchDto>(workers(), notifyEvent, first, {
      entityIds: [E],
    });
    const met = await meets(held, () => run<NoticeBatchDto>(workers(), notifyEvent, second));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect([met.held.notices.length, met.other?.notices.length]).toEqual([1, 0]);
    expect((await list(who)).map((n) => n.count)).toEqual([2]);
  });

  it('are one when two acts are told at the same moment: the second joins the first', async () => {
    const who = await person('tele_caller_lc');
    const [a] = await assignedEvents(await givenOn(who, 3), who.id);
    const [b] = await assignedEvents(await givenOn(who, 2), who.id);
    const held = await heldCommand<NoticeBatchDto>(workers(), notifyEvent, a, { entityIds: [E] });
    const met = await meets(held, () => run<NoticeBatchDto>(workers(), notifyEvent, b));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect((await list(who)).map((n) => n.count)).toEqual([5]);
  });

  it('join the one there when they come in several steps, and it counts again', async () => {
    const who = await person('tele_caller_lc');
    await deliver(await givenOn(who, 3), who);
    const [first] = await list(who);
    await run(who, markAllNoticesRead, {});
    expect(await count(who)).toBe(0);
    const more = await givenOn(who, 1);
    const [batch] = await deliver(more, who);
    // Nothing new to push: it is the same notice, higher up and with more in it.
    expect(batch?.notices).toEqual([]);
    const now = await list(who);
    expect(now.map((n) => [n.id, n.count, n.readAt])).toEqual([[first?.id, 4, null]]);
    // The event again changes nothing: read, it stays read.
    await run(who, markAllNoticesRead, {});
    await deliver(more, who);
    // Nor does the notice count again when it is brought up to date with nothing new in it.
    await asPrincipal(workers(), ({ tx }) =>
      tx.execute(sql`select app.notice_leads_joined(${E}::smallint, ${first?.id ?? ''}::uuid)`),
    );
    expect(await count(who)).toBe(0);
    expect((await list(who)).map((n) => n.count)).toEqual([4]);

    // Long after, a new act is a new notice.
    await asMigrator(
      (m) => m`update notifications set created_at = created_at - interval '31 minutes'
                where user_id = ${who.id}`,
    );
    await deliver(await givenOn(who, 2), who);
    expect((await list(who)).map((n) => n.count)).toEqual([2, 4]);
  });

  it('are pushed once, and not at all in quiet hours', async () => {
    const browser = async (quiet: boolean) => {
      const who = await person('tele_caller_lc');
      const clock = (minute: number) => {
        const m = (minute + 1440) % 1440;
        return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      };
      const now = istMinute(new Date());
      await run(who, setNotificationSettings, {
        types: [{ type: 'lead_assigned', inApp: true, push: true }],
        quietFrom: quiet ? clock(now - 60) : null,
        quietTo: quiet ? clock(now + 60) : null,
      });
      await asMigrator(
        (m) => m`insert into push_subscriptions (id, user_id, endpoint, p256dh, auth)
          values (${newId()}, ${who.id}, ${`https://fcm.googleapis.com/fcm/send/ends-${who.id}`},
                  ${'p'.repeat(87)}, ${'a'.repeat(22)})`,
      );
      const plans: string[] = [];
      for (const many of [3, 2]) {
        for (const b of await deliver(await givenOn(who, many), who)) {
          plans.push(...b.notices.map((n) => n.push));
        }
      }
      expect(await count(who)).toBe(1);
      expect((await list(who))[0]?.count).toBe(5);
      return plans;
    };
    expect(await browser(false)).toEqual(['send']);
    expect(await browser(true)).toEqual(['held']);
  });

  it('leave a lead given on alone, and one given by the platform, with a notice of its own', async () => {
    const who = await person('tele_caller_lc');
    const [one] = await givenOn(who, 1);
    await deliver([one ?? ''], who);
    const [alone] = await list(who);
    expect(alone).toMatchObject({ opportunityId: one, count: null });
    expect(alone?.customerName).toBe(`Ends customer ${RUN}`);
    // Many given on while it stands: it stays, and they are one beside it.
    await deliver(await givenOn(who, 2), who);
    expect((await list(who)).map((n) => n.count)).toEqual([2, null]);
  });

  it('are counted for each company apart', async () => {
    const { id } = await createTestUser([
      { entityId: E, roleKey: 'tele_caller_lc', teamId: team },
      { entityId: 1, roleKey: 'tele_caller_lc' },
    ]);
    const who = principalFor('tele_caller_lc', [E], { id, teamId: team });
    await deliver(await givenOn(who, 2), who);
    const both = principalFor('tele_caller_lc', [1, E], { id });
    const inOne = await executeQuery(both, { entityIds: [1] }, (c) => countNotices(c));
    const inBoth = await executeQuery(both, { entityIds: [1, E] }, (c) => countNotices(c));
    expect([inOne.unread, inBoth.unread]).toEqual([0, 1]);
  });
});

describe('the leads past their first call (first_call_late, RPT-04 criterion 2)', () => {
  /** Company 2 with `late` leads past a limit of 30 minutes and no other, in a transaction. */
  const companyWith = async (tx: MigratorTx, late: number): Promise<string[]> => {
    await tx`set local session_replication_role = replica`;
    await tx`update opportunities set created_at = now() where entity_id = ${E}`;
    const [pipeline, stage] = [newId(), newId()];
    await tx`insert into pipelines (id, entity_id, key, name, segment, first_contact_sla_minutes)
      values (${pipeline}, ${E}, ${`ends${RUN}`}, 'Ends', 'farmer_pumps', 30)`;
    await tx`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position, kind)
      values (${stage}, ${pipeline}, ${E}, 'new', 'New', 1, 'open')`;
    const ids: string[] = [];
    for (let i = 0; i < late; i += 1) ids.push(await lateLead(tx, pipeline, stage));
    return [pipeline, stage, ...ids];
  };
  const lateLead = async (tx: MigratorTx, pipeline: string, stage: string): Promise<string> => {
    const id = newId();
    await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_at, created_by)
      values (${id}, ${E}, ${newId()}, ${pipeline}, ${stage}, ${caller.id}, now() - interval '3 days', ${caller.id})`;
    return id;
  };
  const scan = (tx: MigratorTx) =>
    tx<
      { user_id: string; late: number }[]
    >`select user_id, late from app.notice_first_calls(${E}::smallint)`;
  const tell = async (tx: MigratorTx, rows: { user_id: string; late: number }[]) => {
    for (const r of rows) {
      await tx`select * from app.write_notices(${E}::smallint, ${tx.json([
        {
          id: newId(),
          user_id: r.user_id,
          type: 'first_call_late',
          subject_type: 'user',
          subject_id: r.user_id,
          payload: { count: r.late },
          dedupe_key: `first_call_late:${String(E)}:${newId()}`,
          in_app: true,
          push: 'pending',
        },
      ])}::jsonb)`;
    }
  };
  const bell = async (tx: MigratorTx, userId: string) =>
    (
      await tx<{ n: number; unread: boolean; ended: boolean; push: string }[]>`
        select (payload_json ->> 'count')::int as n, read_at is null as unread,
               ended_at is not null as ended, channel_sent_json ->> 'push' as push
          from notifications where user_id = ${userId} and type = 'first_call_late'
         order by created_at, id`
    ).map((r) => ({ ...r }));

  it('are one notice for each General Manager, changed where it is and ended with the last', async () => {
    const { id: gm } = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
    await undone(async (tx) => {
      const [pipeline = '', stage = '', ...leads] = await companyWith(tx, 3);
      const first = await scan(tx);
      expect(first.find((r) => r.user_id === gm)).toEqual({ user_id: gm, late: 3 });
      await tell(tx, first);
      expect(await bell(tx, gm)).toEqual([{ n: 3, unread: true, ended: false, push: 'pending' }]);
      // The same number again: nobody is told twice, and nothing moves.
      expect(await scan(tx)).toEqual([]);
      await tx`update notifications set read_at = now(), channel_sent_json = channel_sent_json || '{"push": "sent"}'
                where user_id = ${gm}`;
      await scan(tx);
      expect(await bell(tx, gm)).toEqual([{ n: 3, unread: false, ended: false, push: 'sent' }]);
      // Fewer: the number follows. As many as were told before: still read.
      const calledNow = (id: string) =>
        tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id,
                              attempt_no, started_at)
           values (${newId()}, ${E}, ${id}, ${caller.id}, 'outbound', 'manual', ${outcome}, 1, now())`;
      await calledNow(leads[0] ?? '');
      await scan(tx);
      expect(await bell(tx, gm)).toEqual([{ n: 2, unread: false, ended: false, push: 'sent' }]);
      await lateLead(tx, pipeline, stage);
      await scan(tx);
      expect(await bell(tx, gm)).toEqual([{ n: 3, unread: false, ended: false, push: 'sent' }]);
      // More than ever told: it counts again, and is not pushed again.
      await lateLead(tx, pipeline, stage);
      expect(await scan(tx)).toEqual([]);
      expect(await bell(tx, gm)).toEqual([{ n: 4, unread: true, ended: false, push: 'sent' }]);
      // The last is called: over. The next late one is a new notice.
      await tx`update opportunities set state = 'lost' where pipeline_id = ${pipeline}`;
      expect(await scan(tx)).toEqual([]);
      expect(await bell(tx, gm)).toEqual([{ n: 4, unread: true, ended: true, push: 'sent' }]);
      await lateLead(tx, pipeline, stage);
      const next = await scan(tx);
      expect(next.find((r) => r.user_id === gm)).toEqual({ user_id: gm, late: 1 });
      await tell(tx, next);
      expect((await bell(tx, gm)).map((b) => [b.n, b.ended])).toEqual([
        [4, true],
        [1, false],
      ]);
      // Somebody who is General Manager no longer has it taken off.
      await tx`delete from user_entity_roles where user_id = ${gm}`;
      await scan(tx);
      expect((await bell(tx, gm)).map((b) => b.ended)).toEqual([true, true]);
    });
  });

  it('come from the scan as one, however often it runs and with two running at once', async () => {
    // The seeded pipelines have no limit, so company 4 gets one of its own and a late lead.
    const C = 4;
    const { id: gm } = await createTestUser([{ entityId: C, roleKey: 'general_manager' }]);
    const [pipeline, stage, account, lead] = [newId(), newId(), newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into pipelines (id, entity_id, key, name, segment, first_contact_sla_minutes)
          values (${pipeline}, ${C}, ${`ends${RUN}`}, 'Ends', 'farmer_pumps', 30)`;
        await tx`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position, kind)
          values (${stage}, ${pipeline}, ${C}, 'new', 'New', 1, 'open')`;
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${`Ends customer ${RUN}`}, ${caller.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${C}, ${caller.id}, ${caller.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_at, created_by)
          values (${lead}, ${C}, ${account}, ${pipeline}, ${stage}, ${caller.id}, now() - interval '2 hours', ${caller.id})`;
      }),
    );
    const scanOnce = () =>
      run<NoticeBatchDto>(workers([C]), scanNotices, { entityId: C }, C).then((b) =>
        b.notices.filter((n) => n.type === 'first_call_late' && n.userId === gm),
      );
    // No notice of an earlier run stands, whose row alone would make the second scan wait.
    await asMigrator(
      (m) => m`update notifications set ended_at = now()
                where entity_id = ${C} and type = 'first_call_late' and ended_at is null`,
    );
    try {
      const held = await heldCommand<NoticeBatchDto>(
        workers([C]),
        scanNotices,
        { entityId: C },
        { entityIds: [C] },
      );
      const met = await meets(held, scanOnce);
      expect(met).toMatchObject({ waited: true, other: [] });
      expect(met.held.notices.filter((n) => n.userId === gm)).toMatchObject([
        { type: 'first_call_late', subjectId: gm, push: 'off' },
      ]);
      expect(await scanOnce()).toEqual([]);
      const items = await executeQuery(
        principalFor('general_manager', [C], { id: gm }),
        { entityIds: [C] },
        (c) => listNotices(c, { limit: 10 }),
      );
      expect(items.items).toHaveLength(1);
      expect(items.items[0]?.count).toBeGreaterThanOrEqual(1);
      expect(items.items[0]?.companyName).not.toBeNull();
    } finally {
      await asMigrator(async (m) => {
        await m`update opportunities set state = 'lost' where id = ${lead}`;
        await m`update pipelines set first_contact_sla_minutes = null, is_active = false where id = ${pipeline}`;
      });
    }
  });
});

describe('a push that has not left', () => {
  it('is not sent once the thing is done or read, and is recorded so', async () => {
    const who = await person('tele_caller_lc');
    const [done, read] = [await newLead(caller), await newLead(caller)];
    await assign(done, who);
    await assign(read, who);
    await deliver([done, read], who);
    await asMigrator(
      (m) => m`update notifications set channel_sent_json = '{"inApp": true, "push": "pending"}'
                where user_id = ${who.id}`,
    );
    const mine = await list(who);
    const idOf = (lead: string) => mine.find((n) => n.opportunityId === lead)?.id ?? '';
    const due = (id: string) =>
      executeQuery(workers(), { entityIds: [E] }, (c) => noticePushDue(c, { entityId: E, id }));
    expect([await due(idOf(done)), await due(idOf(read))]).toEqual([true, true]);
    await call(who, done);
    await run(who, markNoticesRead, { ids: [idOf(read)] });
    expect([await due(idOf(done)), await due(idOf(read))]).toEqual([false, false]);
    await run(workers(), recordPush, {
      entityId: E,
      outcomes: [{ noticeId: idOf(read), push: 'over' }],
      gone: [],
      delivered: [],
    });
    const pushes = await asMigrator(
      (m) => m<{ push: string }[]>`select channel_sent_json ->> 'push' as push from notifications
                                    where user_id = ${who.id}`,
    );
    expect(pushes.map((p) => p.push)).toEqual(['over', 'over']);
    // For the worker alone.
    await expect(
      executeQuery(who, { entityIds: [E] }, (c) =>
        noticePushDue(c, { entityId: E, id: idOf(done) }),
      ),
    ).rejects.toThrow();
  });

  it('is not sent to somebody who has left meanwhile', async () => {
    const who = await person('tele_caller_lc');
    const lead = await newLead(caller);
    await assign(lead, who);
    await deliver([lead], who);
    await asMigrator(async (m) => {
      await m`update notifications set channel_sent_json = '{"inApp": true, "push": "pending"}'
               where user_id = ${who.id}`;
      await m`update users set status = 'suspended' where id = ${who.id}`;
    });
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from notifications where user_id = ${who.id}`,
    );
    expect(
      await executeQuery(workers(), { entityIds: [E] }, (c) =>
        noticePushDue(c, { entityId: E, id: row?.id ?? '' }),
      ),
    ).toBe(false);
  });
});
