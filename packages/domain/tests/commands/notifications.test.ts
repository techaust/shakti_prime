import {
  ALERTED_AT_FIRST,
  newId,
  NOTICE_TYPES,
  RETIRED_NOTICE_TYPES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type NoticeBatchDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  testPhone,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { completeInboxItem } from '../../src/commands/agents/inbox';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { createLead } from '../../src/commands/crm/create-lead';
import { routeEnquiry } from '../../src/commands/crm/route-enquiry';
import { takeEnquiry } from '../../src/commands/crm/take-enquiry';
import { notifyEvent, recordPush, scanNotices } from '../../src/commands/notifications/notify';
import {
  markAllNoticesRead,
  markNoticesRead,
  setNotificationSettings,
  subscribePush,
  unsubscribePush,
} from '../../src/commands/notifications/own';
import { istMinute } from '../../src/notifications/push-plan';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import { listInbox } from '../../src/queries/agents/inbox';
import { homeLateFirstCalls } from '../../src/queries/home/calls';
import { countNotices, listNotices } from '../../src/queries/notifications/notices';
import {
  loadNotificationSettings,
  loadPushBrowser,
} from '../../src/queries/notifications/settings';

// Notifications (PRD RPT-04, docs/03-roadmap-appendix/phase1.md §8.1): each kind of notice reaches the person
// who acts on it and only them, once however often its event or the scan runs; quiet hours hold a
// push; a person reads, marks and sets only their own; an enquiry for a colleague's customer
// becomes routed work in that colleague's inbox. The suites never clean the CRM tables, so every
// customer here has a number of this run only.

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const RUN = testTag(6);
function phone(): string {
  return testPhone();
}

let team: string;
let callerA: Principal;
let callerB: Principal;
let gm: Principal;
let gm2: Principal;
let teamLead: Principal;
const workers = (entityIds: number[] = [1]) =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

beforeAll(async () => {
  team = await createTestTeam(1, 'notifications team');
  const a = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team }], {
    name: 'Asha Caller',
  });
  const b = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_lc', teamId: team }], {
    name: 'Bilal Converter',
  });
  const g = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }]);
  const g2 = await createTestUser([{ entityId: 2, roleKey: 'general_manager' }]);
  const t = await createTestUser([{ entityId: 1, roleKey: 'sales_team_lead', teamId: team }]);
  callerA = principalFor('tele_caller_cc', [1], { id: a.id, teamId: team });
  callerB = principalFor('tele_caller_lc', [1], { id: b.id, teamId: team });
  gm = principalFor('general_manager', [1], { id: g.id });
  gm2 = principalFor('general_manager', [2], { id: g2.id });
  teamLead = principalFor('sales_team_lead', [1], { id: t.id, teamId: team });
});

function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  sinks: { outbox?: typeof outbox } = {},
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox: sinks.outbox ?? outbox }, input),
  ) as Promise<T>;
}

function refusal(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    () => undefined,
    (e: unknown) => e,
  );
}

interface Lead {
  id: string;
  account: { id: string };
}

function newLead(owner: Principal, pipelineKey = 'farmer_pumps', number = phone()): Promise<Lead> {
  return run<Lead>(owner, createLead, {
    entityId: 1,
    pipelineKey,
    contact: { name: `Notice customer ${RUN}`, phone: number },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'Notice village', pin: '422001' },
  });
}

interface NoticeRow {
  user_id: string;
  type: string;
  read_at: Date | null;
  payload_json: Record<string, unknown>;
  channel_sent_json: Record<string, unknown>;
}

/** Every notice about a record, whoever it is for (as the table owner). */
function noticesAbout(subjectId: string): Promise<NoticeRow[]> {
  return asMigrator(
    (m) => m<NoticeRow[]>`select user_id, type, read_at, payload_json, channel_sent_json
                            from notifications where subject_id = ${subjectId} order by user_id`,
  );
}

const notify = (input: Record<string, unknown>, principal: Principal = workers()) =>
  run<NoticeBatchDto>(principal, notifyEvent, input);

/** Scans company 1 until it has nothing left, so earlier suites' rows never hide this run's. */
async function scanAll(): Promise<NoticeBatchDto['notices']> {
  const written: NoticeBatchDto['notices'] = [];
  for (let i = 0; i < 20; i += 1) {
    const batch = await run<NoticeBatchDto>(workers(), scanNotices, { entityId: 1 });
    written.push(...batch.notices);
    if (!batch.more) break;
  }
  return written;
}

describe('the notify and scan commands are the worker’s alone', () => {
  it('refuses a person, and a company outside the request', async () => {
    const input = {
      event: 'crm.duplicate.found',
      entityId: 1,
      eventId: newId(),
      candidateId: newId(),
    };
    for (const [command, payload] of [
      [notifyEvent, input],
      [scanNotices, { entityId: 1 }],
      [recordPush, { entityId: 1, outcomes: [], gone: [], delivered: [] }],
    ] as const) {
      await expect(run(gm, command, payload)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(run(workers([2]), command, payload)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });
});

describe('a lead given to someone (lead_assigned)', () => {
  it('tells the new owner once, and nobody else', async () => {
    const lead = await newLead(callerA);
    const events = memoryOutboxSink();
    await run(
      teamLead,
      assignOpportunity,
      { entityId: 1, opportunityId: lead.id, ownerId: callerB.id },
      { outbox: events },
    );
    const assigned = events.records.find((r) => r.type === 'crm.opportunity.assigned');
    expect(assigned?.payload).toMatchObject({ ownerId: callerB.id, assignedById: teamLead.id });
    const input = {
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: lead.id,
      ownerId: callerB.id,
      assignedById: teamLead.id,
    };
    const first = await notify(input);
    expect(first.notices).toEqual([
      expect.objectContaining({ userId: callerB.id, type: 'lead_assigned', push: 'off' }),
    ]);
    // A repeated delivery of the same event writes nothing.
    expect((await notify(input)).notices).toEqual([]);
    const rows = await noticesAbout(lead.id);
    expect(rows.map((r) => [r.user_id, r.type])).toEqual([[callerB.id, 'lead_assigned']]);
    expect(rows[0]?.payload_json).toEqual({ accountId: lead.account.id, opportunityId: lead.id });
    // The owner it left since is not told about an older assignment.
    expect((await notify({ ...input, eventId: newId(), ownerId: callerA.id })).notices).toEqual([]);
  });

  it('tells nobody when a person took the lead themselves', async () => {
    const lead = await newLead(callerA);
    const batch = await notify({
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: lead.id,
      ownerId: callerA.id,
      assignedById: callerA.id,
    });
    expect(batch.notices).toEqual([]);
  });
});

describe('an enquiry that joined a lead in nurture (enquiry_attached, I1 re-check N2)', () => {
  /** A lead of callerA in nurture, and an enquiry for its number added by `by`: the event's input. */
  async function attachedTo(by: Principal, nurtured = true) {
    const number = phone();
    const lead = await newLead(callerA, 'farmer_pumps', number);
    if (nurtured) {
      await asMigrator(
        (
          m,
        ) => m`update opportunities set state = 'nurture', state_changed_at = now() - interval '40 days'
                  where id = ${lead.id}`,
      );
    }
    const events = memoryOutboxSink();
    const again = await run<{ id: string; outcome: string }>(
      by,
      createLead,
      {
        entityId: 1,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Notice customer ${RUN}`, phone: number },
        account: { type: 'farm' },
      },
      { outbox: events },
    );
    expect(again).toMatchObject({ id: lead.id, outcome: 'attached' });
    const attached = events.records.find((r) => r.type === 'crm.lead.attached');
    expect(attached?.payload).toMatchObject({ nurtured, attachedBy: by.id });
    return {
      lead,
      input: {
        event: 'crm.lead.attached',
        entityId: 1,
        eventId: newId(),
        opportunityId: lead.id,
        nurtured,
        attachedBy: by.id,
      },
    };
  }

  it('tells the lead’s owner once when a colleague’s enquiry joins it', async () => {
    const { lead, input } = await attachedTo(teamLead);
    const first = await notify(input);
    expect(first.notices).toEqual([
      expect.objectContaining({ userId: callerA.id, type: 'enquiry_attached' }),
    ]);
    expect((await notify(input)).notices).toEqual([]);
    const rows = await noticesAbout(lead.id);
    expect(rows.filter((r) => r.type === 'enquiry_attached').map((r) => r.user_id)).toEqual([
      callerA.id,
    ]);
    expect(rows.find((r) => r.type === 'enquiry_attached')?.payload_json).toEqual({
      accountId: lead.account.id,
      opportunityId: lead.id,
    });
  });

  it('tells nobody when the owner added it, or the lead was not in nurture', async () => {
    const own = await attachedTo(callerA);
    expect((await notify(own.input)).notices).toEqual([]);
    const open = await attachedTo(teamLead, false);
    expect((await notify(open.input)).notices).toEqual([]);
  });
});

describe('a loan the lender turned down (loan_rejected, J2 notify_owner)', () => {
  const ORDER = newId();
  const LOAN = newId();

  afterAll(async () => {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from customer_loans where id = ${LOAN}`;
        await tx`delete from sales_orders where id = ${ORDER}`;
      }),
    );
  });

  /** A dealer-style order of callerA's customer with a loan the lender turned down. */
  async function rejectedLoan(): Promise<Lead> {
    const lead = await newLead(callerA);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id,
                   place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, created_by)
          values (${ORDER}, 1, ${`NT/SO/2098-99/${RUN}`}, '2098-99', ${lead.account.id},
                  ${tierId('dealer')}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0, ${callerA.id})`;
        await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name,
                   amount, state, rejected_reason, created_by)
          values (${LOAN}, 1, ${lead.account.id}, ${ORDER}, 'Notice suite bank', 50000.00,
                  'rejected', 'Papers not accepted', ${callerA.id})`;
      }),
    );
    return lead;
  }

  it('tells the owner of the customer once, unless they recorded it themselves', async () => {
    const lead = await rejectedLoan();
    const input = { event: 'crm.loan.rejected', entityId: 1, loanId: LOAN };
    expect((await notify({ ...input, eventId: newId(), rejectedBy: callerA.id })).notices).toEqual(
      [],
    );
    const told = await notify({ ...input, eventId: newId(), rejectedBy: gm.id });
    expect(told.notices).toEqual([
      expect.objectContaining({ userId: callerA.id, type: 'loan_rejected' }),
    ]);
    expect((await notify({ ...input, eventId: newId(), rejectedBy: gm.id })).notices).toEqual([]);
    const rows = await noticesAbout(ORDER);
    expect(rows.map((r) => [r.user_id, r.type, r.payload_json])).toEqual([
      [callerA.id, 'loan_rejected', { accountId: lead.account.id }],
    ]);
  });

  it('is refused to a person, and to the worker acting for another company', async () => {
    const input = {
      event: 'crm.loan.rejected',
      entityId: 1,
      eventId: newId(),
      loanId: LOAN,
      rejectedBy: gm.id,
    };
    expect(await refusal(notify(input, gm))).toMatchObject({ code: 'forbidden' });
    expect(await refusal(notify(input, workers([2])))).toMatchObject({ code: 'forbidden' });
  });
});

describe('a possible duplicate (duplicate_found)', () => {
  it('tells the owners of both leads in the card’s company, once', async () => {
    const first = await newLead(callerA);
    const second = await newLead(callerB);
    const [low, high] = [first.id, second.id].sort();
    const candidate = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into duplicate_candidates (id, entity_id, kind, opportunity_id, other_opportunity_id, reason, confidence, created_by)
               values (${candidate}, 1, 'lead', ${low ?? ''}, ${high ?? ''}, 'phone', 90, ${callerA.id})`,
    );
    const input = {
      event: 'crm.duplicate.found',
      entityId: 1,
      eventId: newId(),
      candidateId: candidate,
    };
    const batch = await notify(input);
    expect(batch.notices.map((n) => n.userId).sort()).toEqual([callerA.id, callerB.id].sort());
    expect((await notify({ ...input, eventId: newId() })).notices).toEqual([]);
    const rows = await noticesAbout(candidate);
    expect(rows.every((r) => r.type === 'duplicate_found')).toBe(true);
    expect(rows.map((r) => r.user_id)).not.toContain(gm.id);
  });
});

describe('the scan (call_due, quote_expiring, first_call_late)', () => {
  it('tells a person once of their call falling due, and nothing of one due days ago', async () => {
    const lead = await newLead(callerA);
    const due = newId();
    const old = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind, due_at, created_by) values
        (${due}, 1, ${lead.id}, ${lead.account.id}, ${callerA.id}, ${team}, 'callback', now() - interval '5 minutes', ${callerA.id}),
        (${old}, 1, ${lead.id}, ${lead.account.id}, ${callerA.id}, ${team}, 'callback', now() - interval '3 days', ${callerA.id})`,
    );
    const written = await scanAll();
    expect(written.filter((n) => n.subjectId === due).map((n) => [n.userId, n.type])).toEqual([
      [callerA.id, 'call_due'],
    ]);
    expect(await noticesAbout(old)).toEqual([]);
    const again = await scanAll();
    expect(again.filter((n) => n.subjectId === due)).toEqual([]);
    expect(await noticesAbout(due)).toHaveLength(1);
  });

  it('tells the lead’s owner once of a quote lapsing within a day', async () => {
    const lead = await newLead(callerA);
    const list = newId();
    const quote = newId();
    const later = newId();
    await asMigrator(async (m) => {
      const [site] = await m<
        { site_id: string }[]
      >`select site_id from opportunities where id = ${lead.id}`;
      await m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
              values (${list}, ${tierId('dealer')}, 1, ${10_000 + Math.floor(Math.random() * 80_000)}, '2090-01-01', now())`;
      for (const [id, valid, no] of [
        [quote, "now() + interval '6 hours'", 'A'],
        [later, "now() + interval '5 days'", 'B'],
      ] as const) {
        await m.unsafe(
          `insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
             price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
             sgst, igst, tax_total, round_off, grand_total, created_by)
           values ($1, 1, $2, '2098-99', $3, $4, $5, $6, $7, 'none', '08', 'intra', ${valid},
                   0, 0, 0, 0, 0, 0, 0, $8)`,
          [
            id,
            `N1${RUN}/${no}`,
            lead.id,
            lead.account.id,
            site?.site_id ?? null,
            tierId('dealer'),
            list,
            callerA.id,
          ],
        );
      }
    });
    await scanAll();
    const rows = await noticesAbout(quote);
    expect(rows.map((r) => [r.user_id, r.type])).toEqual([[callerA.id, 'quote_expiring']]);
    expect(rows[0]?.payload_json).toMatchObject({ quoteId: quote, opportunityId: lead.id });
    expect(await noticesAbout(later)).toEqual([]);
    await scanAll();
    expect(await noticesAbout(quote)).toHaveLength(1);
  });

  it('tells the company’s General Manager once of a new lead past its first-contact limit', async () => {
    const pipeline = newId();
    const key = `n1-sla-${RUN}`;
    await asMigrator(async (m) => {
      await m`insert into pipelines (id, entity_id, key, name, segment, first_contact_sla_minutes)
              values (${pipeline}, 1, ${key}, ${`Notice SLA ${RUN}`}, 'farmer_pumps', 5)`;
      await m`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position, kind) values
        (${newId()}, ${pipeline}, 1, 'new', 'New', 1, 'open'),
        (${newId()}, ${pipeline}, 1, 'qualified', 'Qualified', 2, 'open')`;
    });
    const late = await newLead(callerA, key);
    const called = await newLead(callerA, key);
    const fresh = await newLead(callerA, key);
    await asMigrator(async (m) => {
      await m`update opportunities set created_at = now() - interval '20 minutes'
               where id in (${late.id}, ${called.id})`;
      await m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                 disposition_id, attempt_no, started_at)
               select ${newId()}, 1, ${called.id}, ${callerA.id}, 'outbound', 'manual', d.id, 1, now()
                 from call_dispositions d
                where d.entity_id is null and d.segment is null and d.archived_at is null
                order by d.position limit 1`;
    });
    const mine = async (who: Principal) =>
      (await asPrincipal(who, (context) => listNotices(context, { limit: 50 }))).items.filter(
        (n) => n.type === 'first_call_late',
      );
    await scanAll();
    // One notice, about no lead by name: it counts the leads the list on Home counts.
    const [told, ...more] = await mine(gm);
    expect(more).toEqual([]);
    const home = await asPrincipal(gm, (context) => homeLateFirstCalls(context));
    expect(home.count).toBeGreaterThanOrEqual(1);
    expect(told).toMatchObject({
      subjectType: 'user',
      subjectId: gm.id,
      count: home.count,
      customerName: null,
      endedAt: null,
    });
    expect(home.rows.map((r) => r.id)).not.toContain(called.id);
    expect(home.rows.map((r) => r.id)).not.toContain(fresh.id);
    for (const nobody of [gm2, callerA]) expect(await mine(nobody)).toEqual([]);
    await scanAll();
    expect((await mine(gm)).map((n) => [n.id, n.count])).toEqual([[told?.id, told?.count]]);
    expect(await noticesAbout(late.id)).toEqual([]);
  });

  it('tells the new owner of a call that moved to them, and not the old one twice', async () => {
    const lead = await newLead(callerA);
    const task = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind, due_at, created_by)
        values (${task}, 1, ${lead.id}, ${lead.account.id}, ${callerA.id}, ${team}, 'callback', now() - interval '5 minutes', ${callerA.id})`,
    );
    await scanAll();
    await asMigrator((m) => m`update tasks set assignee_id = ${callerB.id} where id = ${task}`);
    await scanAll();
    await scanAll();
    expect((await noticesAbout(task)).map((n) => [n.user_id, n.type]).sort()).toEqual(
      [
        [callerA.id, 'call_due'],
        [callerB.id, 'call_due'],
      ].sort(),
    );
  });
});

describe('a dealer order held for credit (order_credit_held, SAL-07)', () => {
  /** A draft order of a new dealer in company 1, held for credit by `maker`'s confirmation. */
  async function heldOrder(maker: Principal, held = true) {
    const account = newId();
    const order = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'dealer', ${`Held dealer ${RUN}`}, ${maker.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, 1, ${maker.id}, ${maker.id})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id,
                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                    round_off, grand_total, created_by, credit_held_at, credit_hold_reason, credit_hold_json)
          values (${order}, 1, ${`NTC/${RUN}/${inLetters(order.slice(-6))}`}, '2098-99', ${account}, ${tierId('dealer')},
                  '08', 'intra', 'draft', 0, 0, 0, 0, 0, 0, 0, ${maker.id},
                  ${held ? tx`now()` : null}, ${held ? 'credit_limit_missing' : null},
                  ${held ? tx.json({}) : null})`;
      }),
    );
    return { account, order };
  }

  const heldEvent = (orderId: string, entityId = 1) => ({
    event: 'sales.order.credit_held',
    entityId,
    eventId: newId(),
    orderId,
  });

  it('tells the Executives who may release it and the person who made it, once each', async () => {
    const exec = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    const otherCompanyExec = await createTestUser([{ entityId: 2, roleKey: 'executive' }]);
    const { account, order } = await heldOrder(callerA);
    try {
      const input = heldEvent(order);
      const first = await notify(input);
      const told = first.notices.map((n) => n.userId);
      expect(told).toEqual(expect.arrayContaining([exec.id, callerA.id]));
      expect(told).not.toContain(callerB.id);
      expect(told).not.toContain(gm.id);
      expect(told).not.toContain(otherCompanyExec.id);
      expect(new Set(told).size).toBe(told.length);
      for (const n of first.notices) {
        expect(n).toMatchObject({
          type: 'order_credit_held',
          entityId: 1,
          subjectId: order,
          payload: { accountId: account },
          // Not one of the kinds that come as an alert to a person who chose nothing.
          push: 'off',
        });
      }
      // The same delivery again writes nothing; a hold for another rule is a new event and tells again.
      expect((await notify(input)).notices).toEqual([]);
      expect((await notify(heldEvent(order))).notices.map((n) => n.userId)).toEqual(
        expect.arrayContaining([exec.id, callerA.id]),
      );
      // The Executive finds it in the centre with the order's number and the dealer's name.
      const execPrincipal = principalFor('executive', [1], { id: exec.id });
      const page = await asPrincipal(execPrincipal, (context) =>
        listNotices(context, { limit: 5 }),
      );
      expect(page.items.find((n) => n.subjectId === order)).toMatchObject({
        type: 'order_credit_held',
        subjectType: 'sales_order',
        accountId: account,
        orderNo: expect.stringContaining(`NTC/${RUN}/`) as string,
        customerName: `Held dealer ${RUN}`,
      });
    } finally {
      await asMigrator(async (m) => {
        await m`delete from sales_orders where id = ${order}`;
        await m`delete from account_entities where account_id = ${account}`;
        await m`delete from accounts where id = ${account}`;
      });
    }
  });

  it('tells nobody of an order that is no longer held, or of one outside the request', async () => {
    const { account, order } = await heldOrder(callerA, false);
    try {
      expect((await notify(heldEvent(order))).notices).toEqual([]);
      await expect(notify(heldEvent(order), workers([2]))).rejects.toMatchObject({
        code: 'forbidden',
      });
      expect((await notify(heldEvent(newId()))).notices).toEqual([]);
    } finally {
      await asMigrator(async (m) => {
        await m`delete from sales_orders where id = ${order}`;
        await m`delete from account_entities where account_id = ${account}`;
        await m`delete from accounts where id = ${account}`;
      });
    }
  });
});

describe('a person’s choices: quiet hours and the centre', () => {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
  const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };

  it('holds the push of a notice in the person’s quiet hours, and sends it otherwise', async () => {
    await run(callerB, subscribePush, { endpoint, keys });
    // Quiet hours around now, in IST.
    const minute = istMinute(new Date());
    const at = (m: number) => {
      const v = (m + 1440) % 1440;
      return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
    };
    // Alerts for a lead given to them are theirs to ask for.
    const types = [{ type: 'lead_assigned', inApp: true, push: true }];
    const settings = { types, quietFrom: at(minute - 60), quietTo: at(minute + 60) };
    await run(callerB, setNotificationSettings, settings);
    await run(callerA, setNotificationSettings, { types, quietFrom: null, quietTo: null });
    const lead = await newLead(callerA);
    const held = await notify({
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: lead.id,
      ownerId: callerA.id,
      assignedById: callerB.id,
    });
    expect(held.notices[0]).toMatchObject({ userId: callerA.id, push: 'none' });

    const second = await newLead(callerA);
    await run(teamLead, assignOpportunity, {
      entityId: 1,
      opportunityId: second.id,
      ownerId: callerB.id,
    });
    const batch = await notify({
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: second.id,
      ownerId: callerB.id,
      assignedById: teamLead.id,
    });
    expect(batch.notices[0]).toMatchObject({ userId: callerB.id, push: 'held', targets: [] });
    expect((await noticesAbout(second.id))[0]?.channel_sent_json).toEqual({
      inApp: true,
      push: 'held',
    });

    await run(callerB, setNotificationSettings, { types: [], quietFrom: null, quietTo: null });
    const third = await newLead(callerA);
    await run(teamLead, assignOpportunity, {
      entityId: 1,
      opportunityId: third.id,
      ownerId: callerB.id,
    });
    const sent = await notify({
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: third.id,
      ownerId: callerB.id,
      assignedById: teamLead.id,
    });
    expect(sent.notices[0]).toMatchObject({
      push: 'send',
      targets: [{ endpoint, ...keys }],
    });
  });

  it('keeps a choice, and lets what nobody chose follow the default', async () => {
    const { id } = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team }]);
    const who = principalFor('tele_caller_cc', [1], { id, teamId: team });
    const load = () => asPrincipal(who, (context) => loadNotificationSettings(context));
    const stored = () =>
      asMigrator(
        (m) => m<{ type: string | null; push: boolean }[]>`
          select type, push from notification_preferences where user_id = ${id} order by type nulls first`,
      ).then((rows) => rows.map((r) => ({ ...r })));
    const first = await load();
    // What cannot wait an hour is on; the retired kinds are nowhere; everything shows.
    expect(first.types.filter((t) => t.push).map((t) => t.type)).toEqual(
      NOTICE_TYPES.filter((t) => ALERTED_AT_FIRST.includes(t)),
    );
    expect(first.types.every((t) => t.inApp)).toBe(true);
    for (const retired of RETIRED_NOTICE_TYPES) {
      expect(first.types.map((t) => t.type)).not.toContain(retired);
    }
    // The page sends every kind it shows. Only what differs is a choice.
    const chosen = first.types.map((t) => (t.type === 'quote_accepted' ? { ...t, push: true } : t));
    await run(who, setNotificationSettings, { types: chosen, quietFrom: null, quietTo: null });
    expect(await stored()).toEqual([
      // The quiet hours' own row, which names no kind.
      { type: null, push: true },
      { type: 'quote_accepted', push: true },
    ]);
    // Somebody who chose before the defaults changed keeps it, though it is what the default was.
    await asMigrator(
      (m) => m`insert into notification_preferences (id, user_id, type, in_app, push)
                values (${newId()}, ${id}, 'lead_assigned', true, true)`,
    );
    expect((await load()).types.find((t) => t.type === 'lead_assigned')?.push).toBe(true);
    await run(who, setNotificationSettings, {
      types: [{ type: 'lead_assigned', inApp: true, push: false }],
      quietFrom: null,
      quietTo: null,
    });
    expect((await load()).types.find((t) => t.type === 'lead_assigned')?.push).toBe(false);
  });

  it('records what became of a push and removes a browser the push service says is gone', async () => {
    const result = await run<{ recorded: number; removed: number }>(workers(), recordPush, {
      entityId: 1,
      outcomes: [],
      gone: [endpoint],
      delivered: [],
    });
    expect(result.removed).toBe(1);
    const left = await asMigrator(
      (m) => m`select 1 from push_subscriptions where endpoint = ${endpoint}`,
    );
    expect(left).toHaveLength(0);
  });

  it('keeps a kind the person turned off out of the centre and the count, and still stops a repeat', async () => {
    await run(callerA, setNotificationSettings, {
      types: [{ type: 'duplicate_found', inApp: false, push: false }],
      quietFrom: null,
      quietTo: null,
    });
    const settings = await asPrincipal(callerA, (context) => loadNotificationSettings(context));
    expect(settings.types.find((t) => t.type === 'duplicate_found')).toEqual({
      type: 'duplicate_found',
      inApp: false,
      push: false,
    });
    expect(settings.types.find((t) => t.type === 'call_due')).toEqual({
      type: 'call_due',
      inApp: true,
      push: true,
    });
    const first = await newLead(callerA);
    const second = await newLead(callerA);
    const [low, high] = [first.id, second.id].sort();
    const candidate = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into duplicate_candidates (id, entity_id, kind, opportunity_id, other_opportunity_id, reason, confidence, created_by)
               values (${candidate}, 1, 'lead', ${low ?? ''}, ${high ?? ''}, 'phone', 90, ${callerA.id})`,
    );
    const batch = await notify({
      event: 'crm.duplicate.found',
      entityId: 1,
      eventId: newId(),
      candidateId: candidate,
    });
    expect(batch.notices).toEqual([expect.objectContaining({ userId: callerA.id, push: 'off' })]);
    const [row] = await noticesAbout(candidate);
    expect(row?.read_at).not.toBeNull();
    const page = await asPrincipal(callerA, (context) => listNotices(context, { limit: 50 }));
    expect(page.items.map((n) => n.subjectId)).not.toContain(candidate);
    await run(callerA, setNotificationSettings, {
      types: [{ type: 'duplicate_found', inApp: true, push: true }],
      quietFrom: null,
      quietTo: null,
    });
  });
});

describe('a person’s own notices', () => {
  it('lists them newest first with the customer, and marks only their own read', async () => {
    const lead = await newLead(callerA);
    await run(teamLead, assignOpportunity, {
      entityId: 1,
      opportunityId: lead.id,
      ownerId: callerB.id,
    });
    await notify({
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: lead.id,
      ownerId: callerB.id,
      assignedById: teamLead.id,
    });
    const page = await asPrincipal(callerB, (context) => listNotices(context, { limit: 5 }));
    const notice = page.items.find((n) => n.subjectId === lead.id);
    expect(notice).toMatchObject({
      type: 'lead_assigned',
      accountId: lead.account.id,
      customerName: `Notice customer ${RUN}`,
      readAt: null,
    });
    const before = await asPrincipal(callerB, (context) => countNotices(context));
    expect(before.unread).toBeGreaterThan(0);
    // Someone else's notice is as if it did not exist.
    expect(
      await run<{ read: number }>(callerA, markNoticesRead, { ids: [notice?.id ?? newId()] }),
    ).toEqual({ read: 0 });
    expect(
      await run<{ read: number }>(callerB, markNoticesRead, { ids: [notice?.id ?? newId()] }),
    ).toEqual({ read: 1 });
    await run(callerB, markAllNoticesRead, {});
    expect(await asPrincipal(callerB, (context) => countNotices(context))).toEqual({ unread: 0 });
    // A page further on starts after the last one.
    if (page.nextCursor !== null) {
      const next = await asPrincipal(callerB, (context) =>
        listNotices(context, { limit: 5, cursor: page.nextCursor ?? undefined }),
      );
      expect(next.items.map((n) => n.id)).not.toContain(page.items[0]?.id);
    }
  });

  it('leaves unread what came after the panel was opened (AGENTS.md §5)', async () => {
    const tell = async () => {
      const lead = await newLead(callerA);
      await run(teamLead, assignOpportunity, {
        entityId: 1,
        opportunityId: lead.id,
        ownerId: callerB.id,
      });
      await notify({
        event: 'crm.opportunity.assigned',
        entityId: 1,
        eventId: newId(),
        opportunityId: lead.id,
        ownerId: callerB.id,
        assignedById: teamLead.id,
      });
      return lead.id;
    };
    await run(callerB, markAllNoticesRead, {});
    const [older, newer] = [await tell(), await tell()];
    const panel = await asPrincipal(callerB, (context) => listNotices(context, { limit: 5 }));
    expect(panel.items.slice(0, 2).map((n) => n.subjectId)).toEqual([newer, older]);
    const since = await tell();
    const press = (ids: string[], more = false, who = callerB) =>
      run<{ read: number }>(who, markAllNoticesRead, { seenNotices: { ids, more } });
    const shown = panel.items.slice(0, 2).map((n) => n.id);
    // Another person's notice, or one that is not there, marks nothing.
    expect(await press(shown, true, callerA)).toEqual({ read: 0 });
    expect(await press([newId()], true)).toEqual({ read: 0 });
    // One whose work began before the newest shown, and was done after the panel was read.
    const late = await tell();
    const date = (subject: string, before: string) =>
      asMigrator(
        (m) => m`update notifications n
                    set created_at = (select x.created_at - interval '1 millisecond'
                                        from notifications x where x.id = ${before})
                  where n.user_id = ${callerB.id} and n.subject_id = ${subject}`,
      );
    await date(late, shown[0] ?? '');
    expect(await press(shown)).toEqual({ read: 2 });
    const unread = async () => {
      const page = await asPrincipal(callerB, (context) => listNotices(context, { limit: 9 }));
      return page.items.filter((n) => n.readAt === null).map((n) => n.subjectId);
    };
    expect(await unread()).toEqual([since, late]);

    // Of a panel that says more follow, those older than all it drew are marked too.
    const [first, second] = [await tell(), await tell()];
    const next = await asPrincipal(callerB, (context) => listNotices(context, { limit: 2 }));
    expect(next.items.map((n) => n.subjectId)).toEqual([second, first]);
    const between = await tell();
    await date(between, next.items[0]?.id ?? '');
    const drawn = next.items.map((n) => n.id);
    expect(await press(drawn, next.nextCursor !== null)).toEqual({ read: 4 });
    expect(await unread()).toEqual([between]);
  });

  it('keeps the people-only commands from agents, and the person’s commands from a company outside', async () => {
    const agent = principalFor('agent:copilot', [1], { id: callerA.id });
    for (const [command, input] of [
      [markNoticesRead, { ids: [newId()] }],
      [markAllNoticesRead, {}],
      [setNotificationSettings, { types: [], quietFrom: null, quietTo: null }],
      [
        subscribePush,
        {
          endpoint: `https://fcm.googleapis.com/fcm/send/${newId()}`,
          keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
        },
      ],
      [unsubscribePush, { endpoint: `https://fcm.googleapis.com/fcm/send/${newId()}` }],
    ] as const) {
      await expect(run(agent, command, input)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('refuses a browser on a service the app does not send to', async () => {
    await expect(
      run(callerA, subscribePush, {
        endpoint: 'https://push.example.org/send/1',
        keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('refuses a browser another person receives alerts on, and renews the caller’s own', async () => {
    const shared = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };
    await run(callerA, subscribePush, { endpoint: shared, keys });
    expect(
      await refusal(
        run(callerB, subscribePush, {
          endpoint: shared,
          keys: { p256dh: 'C'.repeat(87), auth: 'D'.repeat(22) },
        }),
      ),
    ).toMatchObject({ code: 'conflict', details: { reason: 'push_browser_taken' } });
    await expect(run(callerA, subscribePush, { endpoint: shared, keys })).resolves.toEqual({
      subscribed: true,
    });
    const [row] = await asMigrator(
      (m) => m<{ user_id: string; auth: string }[]>`
        select user_id, auth from push_subscriptions where endpoint = ${shared}`,
    );
    expect(row).toEqual({ user_id: callerA.id, auth: keys.auth });
    // Settings says alerts are on only to the person whose browser it is (#168 review L4).
    const mine = (p: Principal) =>
      asPrincipal(p, (context) => loadPushBrowser(context, { endpoint: shared }));
    expect(await mine(callerA)).toEqual({ subscribed: true });
    expect(await mine(callerB)).toEqual({ subscribed: false });
    await run(callerA, unsubscribePush, { endpoint: shared });
    expect(await mine(callerA)).toEqual({ subscribed: false });
    await expect(
      asPrincipal(callerA, (context) =>
        loadPushBrowser(context, { endpoint: 'https://push.example.org/send/1' }),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('an enquiry for a colleague’s customer (crm.enquiry.route, RPT-04 criterion 2)', () => {
  it('is refused to a role without lead rights, outside the request, and for one’s own customer', async () => {
    const hr = await createTestPrincipal('hr_admin', [1]);
    const input = { entityId: 1, pipelineKey: 'farmer_pumps', phone: phone() };
    await expect(run(hr, routeEnquiry, input)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(callerB, routeEnquiry, { ...input, entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const mine = await newLead(callerA);
    expect(
      await refusal(
        run(callerA, routeEnquiry, {
          entityId: 1,
          pipelineKey: 'farmer_pumps',
          existingAccountId: mine.account.id,
        }),
      ),
    ).toMatchObject({ code: 'not_found', details: { reason: 'enquiry_holder_missing' } });
  });

  it('goes to the colleague’s Agent Inbox with its interest, tells them, and they mark it done', async () => {
    const number = phone();
    const lead = await newLead(callerA, 'farmer_pumps', number);
    // The second caller's lead for the same number is refused as the colleague's customer.
    expect(await refusal(newLead(callerB, 'farmer_pumps', number))).toMatchObject({
      code: 'conflict',
      details: { reason: 'customer_held_by_colleague' },
    });
    const events = memoryOutboxSink();
    const routed = await run<{ itemId: string; colleagueName: string; segment: string }>(
      callerB,
      routeEnquiry,
      { entityId: 1, pipelineKey: 'farmer_pumps', phone: number, note: 'Asked about a 5 HP pump' },
      { outbox: events },
    );
    expect(routed).toMatchObject({ colleagueName: 'Asha Caller', segment: 'farmer_pumps' });
    const event = events.records.find((r) => r.type === 'crm.enquiry.routed');
    expect(event?.payload).toMatchObject({ assigneeId: callerA.id, accountId: lead.account.id });

    const inbox = (p: Principal) => asPrincipal(p, (context) => listInbox(context, { limit: 50 }));
    const item = (await inbox(callerA)).items.find((i) => i.id === routed.itemId);
    expect(item).toMatchObject({
      kind: 'routed_work',
      accountId: lead.account.id,
      segment: 'farmer_pumps',
      note: 'Asked about a 5 HP pump',
      consentChannel: null,
    });
    expect((await inbox(callerB)).items.map((i) => i.id)).not.toContain(routed.itemId);

    const told = await notify({
      event: 'crm.enquiry.routed',
      entityId: 1,
      eventId: newId(),
      itemId: routed.itemId,
      assigneeId: callerA.id,
      accountId: lead.account.id,
    });
    expect(told.notices.map((n) => [n.userId, n.type])).toEqual([[callerA.id, 'enquiry_routed']]);

    await expect(
      run(callerB, completeInboxItem, { entityId: 1, itemId: routed.itemId }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await run(callerA, completeInboxItem, { entityId: 1, itemId: routed.itemId })).toEqual({
      itemId: routed.itemId,
      state: 'done',
    });
    expect((await inbox(callerA)).items.map((i) => i.id)).not.toContain(routed.itemId);
  });

  // Audit OPS-6: the item is not marked done by a role without the inbox, in a company outside
  // the request, or under a company it is not in; it stays open after each refusal.
  it('is not marked done by a role without the inbox, in another company, or under a company it is not in', async () => {
    const number = phone();
    await newLead(callerA, 'farmer_pumps', number);
    const routed = await run<{ itemId: string }>(callerB, routeEnquiry, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      phone: number,
    });
    const input = (entityId: number) => ({ entityId, itemId: routed.itemId });
    const field = await createTestPrincipal('field_engineer', [1]);
    expect(await refusal(run(field, completeInboxItem, input(1)))).toMatchObject({
      code: 'forbidden',
    });
    expect(await refusal(run(callerA, completeInboxItem, input(2)))).toMatchObject({
      code: 'forbidden',
    });
    const both = principalFor('tele_caller_cc', [1, 2], { id: callerA.id, teamId: team });
    expect(await refusal(run(both, completeInboxItem, input(2)))).toMatchObject({
      code: 'not_found',
      details: { reason: 'inbox_item_missing' },
    });
    const [row] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from inbox_items where id = ${routed.itemId}`,
    );
    expect(row?.state).toBe('open');
  });

  it('routes a known customer’s enquiry by the customer', async () => {
    const lead = await newLead(callerA);
    const routed = await run<{ colleagueName: string }>(callerB, routeEnquiry, {
      entityId: 1,
      pipelineKey: 'residential_rooftop',
      existingAccountId: lead.account.id,
    });
    expect(routed).toMatchObject({ colleagueName: 'Asha Caller', segment: 'residential_rooftop' });
  });
});

describe('an enquiry typed in (crm.enquiry.take, ARCH-4)', () => {
  /** The walk-in form's consent: signed at the shop, with no proof file. */
  const WALK_IN_CONSENT = {
    channel: 'call',
    purpose: 'service',
    source: 'walk_in_form',
    textVersion: 'v1',
  } as const;
  const enquiry = (number: string, entityId = 1) => ({
    entityId,
    pipelineKey: 'farmer_pumps',
    contact: { name: `Notice customer ${RUN}`, phone: number },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'Notice village', pin: '422001' },
    consent: WALK_IN_CONSENT,
  });
  /** The consents on the customer's contacts, as the table owner reads them. */
  const consentsOf = (accountId: string) =>
    asMigrator(
      (m) => m<
        {
          contact_id: string;
          channel: string;
          source: string;
          evidence_file_id: string | null;
          created_by: string;
        }[]
      >`select c.contact_id, c.channel, c.source, c.evidence_file_id, c.created_by
          from consents c join account_contacts ac on ac.contact_id = c.contact_id
         where ac.account_id = ${accountId} order by c.created_at`,
    );

  it('is refused to a role without lead rights and outside the request', async () => {
    const hr = await createTestPrincipal('hr_admin', [1]);
    await expect(run(hr, takeEnquiry, enquiry(phone()))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(callerB, takeEnquiry, enquiry(phone(), 2))).rejects.toMatchObject({
      code: 'forbidden',
    });
    // Refused for a colleague's customer too, with no consent left on it.
    const number = phone();
    const lead = await newLead(callerA, 'farmer_pumps', number);
    await expect(run(hr, takeEnquiry, enquiry(number))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(callerB, takeEnquiry, enquiry(number, 2))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await consentsOf(lead.account.id)).toEqual([]);
  });

  it('adds the lead when no colleague looks after the customer', async () => {
    const taken = await run<{ outcome: string; id: string }>(
      callerB,
      takeEnquiry,
      enquiry(phone()),
    );
    expect(taken).toMatchObject({ outcome: 'created' });
  });

  it("passes a colleague's customer to them in one change, with no refused lead left or logged", async () => {
    const number = phone();
    const lead = await newLead(callerA, 'farmer_pumps', number);
    const [mark] = await asMigrator(
      (m) =>
        m<{ last: string }[]>`select coalesce(max(sequence), 0)::text as last from outbox_events`,
    );
    const recorded = memoryAuditSink();
    const routed = await asPrincipal(callerB, (context) =>
      runCommand(takeEnquiry, { context, audit: recorded, outbox }, enquiry(number)),
    );
    expect(routed).toMatchObject({ outcome: 'routed', colleagueName: 'Asha Caller' });
    // The consent the walk-in form captured goes with the enquiry: recorded on the colleague's
    // customer, on the contact with the typed number, as the form records it (N1 review L2).
    const [contactOfNumber] = await asMigrator(
      (m) => m<{ contact_id: string }[]>`
        select cp.contact_id from contact_phones cp
          join account_contacts ac on ac.contact_id = cp.contact_id
         where ac.account_id = ${lead.account.id} and cp.e164 = ${`+91${number}`}`,
    );
    expect(await consentsOf(lead.account.id)).toEqual([
      {
        contact_id: contactOfNumber?.contact_id,
        channel: 'call',
        source: 'walk_in_form',
        evidence_file_id: null,
        created_by: callerB.id,
      },
    ]);
    const [timeline] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from activities
               where account_id = ${lead.account.id} and type = 'consent_recorded'`,
    );
    expect(timeline?.n).toBe(1);
    // The colleague's card says a consent came with the enquiry (owner, 17-10-2026).
    if (routed.outcome !== 'routed') throw new Error('the enquiry was not passed on');
    const card = await asPrincipal(callerA, (context) => listInbox(context, { limit: 50 }));
    expect(card.items.find((i) => i.id === routed.itemId)).toMatchObject({
      kind: 'routed_work',
      consentChannel: 'call',
    });
    // The attempt's lead and its records went with its savepoint: only the routing is recorded,
    // and nothing reads as a failed lead.
    const commands = recorded.records.map((r) => [r.command, r.outcome]);
    expect(commands).toContainEqual(['crm.enquiry.route', 'ok']);
    expect(recorded.records.find((r) => r.command === 'crm.enquiry.route')?.after).toMatchObject({
      consent: WALK_IN_CONSENT,
    });
    expect(commands.filter(([command]) => command === 'crm.lead.create')).toEqual([]);
    expect(recorded.records.every((r) => r.outcome === 'ok')).toBe(true);
    const [leads] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from opportunities
                                  where account_id = ${lead.account.id}`,
    );
    expect(leads?.n).toBe(1);
    // The outbox holds the routing's event and none of the refused attempt's: an event written
    // since, other suites' included, always names a record that exists (the attempt's lead and
    // duplicate pairs went with the savepoint).
    const since = await asMigrator(
      (m) => m<
        { type: string; aggregate_type: string; aggregate_id: string; account: string | null }[]
      >`
        select type, aggregate_type, aggregate_id, payload_json->>'accountId' as account
          from outbox_events where sequence > ${mark?.last ?? '0'}::bigint`,
    );
    expect(
      since.filter((e) => e.type === 'crm.enquiry.routed' && e.account === lead.account.id),
    ).toHaveLength(1);
    const orphans = await asMigrator(
      (m) => m<{ type: string }[]>`
        select e.type from outbox_events e
         where e.sequence > ${mark?.last ?? '0'}::bigint
           and ((e.aggregate_type = 'opportunity'
                 and not exists (select 1 from opportunities o where o.id::text = e.aggregate_id))
             or (e.aggregate_type = 'duplicate_candidate'
                 and not exists (select 1 from duplicate_candidates d where d.id::text = e.aggregate_id)))`,
    );
    expect(orphans).toEqual([]);
  });
});

describe('the scan as a whole', () => {
  it('answers ids and kinds only, never names or numbers', async () => {
    const batch = await run<NoticeBatchDto>(workers(), scanNotices, { entityId: 1 });
    expect(JSON.stringify(batch)).not.toMatch(/Notice customer|\+91/);
    // Reading the settings back through a query uses the person's own rows only.
    const rows = await asPrincipal(callerB, ({ tx }) =>
      tx.execute(sql`select user_id from notification_preferences`),
    );
    expect((rows as unknown as { user_id: string }[]).every((r) => r.user_id === callerB.id)).toBe(
      true,
    );
  });
});
