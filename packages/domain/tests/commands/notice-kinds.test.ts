import { newId, NOTICE_TYPES, type NoticeType } from '@shakti/contracts';
import { asMigrator, closeDb, createTestUser, type MigratorTx } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCommand } from '../../src/command/registry';
import { NOTICE_ENDS, NOTICE_TOUCHES, noticeEnd } from '../../src/notifications/notice-ends';

// Every kind of notice and how it ends (docs/runs/phase7/fu-next-person.md, cut 1). `NOTICE_ENDS` says it in
// words and `app.notice_over()` works it out: each kind that ends by an act is written here with its
// record still open, ended by nothing that settles nothing, and ended by each change the table
// names, told as the record the command names in the audit trail. A kind that is not named here,
// or that the function takes otherwise than the table says, fails. The commands themselves are met
// in notice-ends.test.ts.

afterAll(closeDb);

const E = 2;
let person: string;
let other: string;
let executive: string;
let manager: string;
let stores: string;
let accounts: string;

beforeAll(async () => {
  const made = (roleKey: Parameters<typeof createTestUser>[0][number]['roleKey']) =>
    createTestUser([{ entityId: E, roleKey }]).then((u) => u.id);
  person = await made('tele_caller_lc');
  other = await made('tele_caller_lc');
  executive = await made('executive');
  manager = await made('general_manager');
  stores = await made('inventory_manager');
  accounts = await made('accounts');
});

/** Ends a transaction without keeping any of it. */
class Undo extends Error {}

const TABLES = [
  'calls',
  'cmc_register',
  'crew_members',
  'customer_loans',
  'dispatches',
  'duplicate_candidates',
  'employees',
  'eway_bills',
  'inbox_items',
  'opportunities',
  'privacy_requests',
  'project_assignments',
  'project_milestones',
  'project_sla_alerts',
  'projects',
  'purchase_orders',
  'qc_inspections',
  'quotes',
  'reservations',
  'sales_orders',
  'schedule_slots',
  'tasks',
  'unavailability',
  'whatsapp_threads',
];

/**
 * A transaction that leaves nothing behind, in which a record is only the few facts a notice ends
 * by: what else makes it a whole record (its checks, its keys, its triggers) is its own suite's.
 */
async function apart(work: (tx: MigratorTx) => Promise<void>): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`select set_config('test.tables', ${TABLES.join(',')}, true)`;
      await tx`do $$
        declare r record;
        begin
          for r in select c.conrelid::regclass as tbl, c.conname from pg_constraint c
                    where c.contype = 'c'
                      and c.conrelid = any (string_to_array(current_setting('test.tables'), ',')::regclass[])
          loop execute format('alter table %s drop constraint %I', r.tbl, r.conname); end loop;
          for r in select a.attrelid::regclass as tbl, a.attname from pg_attribute a
                    where a.attnotnull and a.attnum > 0 and not a.attisdropped
                      and a.attrelid = any (string_to_array(current_setting('test.tables'), ',')::regclass[])
                      and not exists (select 1 from pg_index i where i.indrelid = a.attrelid
                                       and i.indisprimary and a.attnum = any (i.indkey))
          loop execute format('alter table %s alter column %I drop not null', r.tbl, r.attname); end loop;
        end $$`;
      await tx`select set_config('app.user_id', ${person}, true),
                      set_config('app.entity_ids', ${`{${String(E)}}`}, true)`;
      await work(tx);
      throw new Undo();
    }),
  ).catch((e: unknown) => {
    if (!(e instanceof Undo)) throw e;
  });
}

type Facts = Record<string, string | number | boolean | Date | null>;

const put = (tx: MigratorTx, table: string, facts: Facts) =>
  tx`insert into ${tx(table)} ${tx({ entity_id: E, ...facts })}`;
const set = (tx: MigratorTx, table: string, id: string, facts: Facts) =>
  tx`update ${tx(table)} set ${tx(facts)} where id = ${id}`;

const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR);

interface Written {
  /** The person told; the Lead Converter `person` when left out. */
  user?: () => string;
  subjectType: string;
  subjectId: string;
  payload?: Record<string, string>;
  key?: string;
}
/** What settles it: the record the act names in the audit trail, and what became of it. */
type Settles = Record<string, { touched: [string, string]; change: (tx: MigratorTx) => unknown }>;
interface Case {
  open: (tx: MigratorTx) => Promise<unknown>;
  notice: Written;
  settles: Settles;
}

/** A lead of the person in company 2. */
const lead = (tx: MigratorTx, id: string, facts: Facts = {}) =>
  put(tx, 'opportunities', { id, owner_id: person, state: 'open', account_id: newId(), ...facts });
/** A call on a lead, after the notice. */
const call = (id: string, leadId: string, by = () => person) => ({
  touched: ['call', id] as [string, string],
  change: (tx: MigratorTx) =>
    put(tx, 'calls', { id, opportunity_id: leadId, caller_id: by(), created_at: at(0) }),
});
const givenAway = (leadId: string) => ({
  touched: ['opportunity', leadId] as [string, string],
  change: (tx: MigratorTx) => set(tx, 'opportunities', leadId, { owner_id: other }),
});
const closed = (leadId: string) => ({
  touched: ['opportunity', leadId] as [string, string],
  change: (tx: MigratorTx) => set(tx, 'opportunities', leadId, { state: 'lost' }),
});
const roleTaken = (who: () => string) => ({
  touched: ['user', newId()] as [string, string],
  change: (tx: MigratorTx) =>
    tx`delete from user_entity_roles where user_id = ${who()} and entity_id = ${E}`,
});
const state = (table: string, type: string, id: string, to: string) => ({
  touched: [type, id] as [string, string],
  change: (tx: MigratorTx) => set(tx, table, id, { state: to }),
});

const L = newId();
const Q = newId();
const O = newId();
const P = newId();
const D = newId();
const X = newId();
const M = newId();

const quoteOf = (tx: MigratorTx, facts: Facts = {}) =>
  put(tx, 'quotes', { id: Q, opportunity_id: L, state: 'sent', valid_until: at(5), ...facts });
const order = (tx: MigratorTx, facts: Facts = {}) =>
  put(tx, 'sales_orders', { id: O, state: 'draft', created_by: person, ...facts });
const project = (tx: MigratorTx, facts: Facts = {}) =>
  put(tx, 'projects', { id: P, state: 'active', owner_id: person, sales_order_id: O, ...facts });
const onTheRoad = async (tx: MigratorTx) => {
  await put(tx, 'dispatches', {
    id: D,
    state: 'in_transit',
    sales_order_id: O,
    created_by: person,
  });
  await put(tx, 'eway_bills', {
    id: X,
    dispatch_id: D,
    valid_until: at(3),
    recorded_at: at(-9),
  });
};
const eway: Omit<Case, 'notice'> = {
  open: onTheRoad,
  settles: {
    'the goods arrived': state('dispatches', 'dispatch', D, 'delivered'),
    'a later bill': {
      touched: ['eway_bill', M],
      change: (tx) =>
        put(tx, 'eway_bills', {
          id: M,
          dispatch_id: D,
          valid_until: at(30),
          recorded_at: at(0),
        }),
    },
  },
};
const visit = { id: X, startsAt: at(20) };
const maintenance: Omit<Case, 'notice'> = {
  open: async (tx) => {
    await project(tx);
    await put(tx, 'cmc_register', { id: X, project_id: P, state: 'due' });
  },
  settles: {
    renewed: state('cmc_register', 'cmc', X, 'renewed'),
    'let end': state('cmc_register', 'cmc', X, 'expired'),
  },
};

/** The kinds that end by an act: every one of them, or the first test below fails. */
const CASES: Partial<Record<NoticeType, Case>> = {
  lead_assigned: {
    open: (tx) => lead(tx, L),
    notice: { subjectType: 'opportunity', subjectId: L },
    settles: { called: call(X, L), 'given away': givenAway(L), closed: closed(L) },
  },
  missed_call: {
    open: (tx) => lead(tx, L),
    notice: { subjectType: 'opportunity', subjectId: L },
    settles: { 'called by anybody': call(X, L, () => other), 'given away': givenAway(L) },
  },
  enquiry_attached: {
    open: (tx) => lead(tx, L, { state: 'nurture' }),
    notice: { subjectType: 'opportunity', subjectId: L },
    settles: { 'called by anybody': call(X, L, () => other), closed: closed(L) },
  },
  enquiry_routed: {
    open: async (tx) => {
      await lead(tx, L);
      await put(tx, 'inbox_items', {
        id: X,
        state: 'open',
        assignee_id: person,
        subject_type: 'opportunity',
        subject_id: L,
      });
    },
    notice: { subjectType: 'inbox_item', subjectId: X },
    settles: { called: call(M, L), 'given to a caller': givenAway(L), closed: closed(L) },
  },
  duplicate_found: {
    open: async (tx) => {
      await lead(tx, L);
      await lead(tx, M, { owner_id: other });
      await put(tx, 'duplicate_candidates', {
        id: X,
        kind: 'lead',
        state: 'open',
        opportunity_id: L,
        other_opportunity_id: M,
      });
    },
    notice: { subjectType: 'duplicate_candidate', subjectId: X },
    settles: {
      merged: state('duplicate_candidates', 'duplicate_candidate', X, 'merged'),
      'told apart': state('duplicate_candidates', 'duplicate_candidate', X, 'dismissed'),
      'given away': givenAway(L),
    },
  },
  call_due: {
    open: (tx) =>
      put(tx, 'tasks', {
        id: X,
        opportunity_id: L,
        assignee_id: person,
        state: 'open',
        due_at: at(-1),
      }),
    notice: { subjectType: 'task', subjectId: X },
    settles: {
      done: state('tasks', 'task', X, 'done'),
      cancelled: state('tasks', 'task', X, 'cancelled'),
      'put off': { touched: ['task', X], change: (tx) => set(tx, 'tasks', X, { due_at: at(2) }) },
      'somebody else’s': {
        touched: ['task', X],
        change: (tx) => set(tx, 'tasks', X, { assignee_id: other }),
      },
      'done with the lead’s call': {
        touched: ['opportunity', L],
        change: (tx) => set(tx, 'tasks', X, { state: 'done' }),
      },
    },
  },
  whatsapp_reply_waiting: {
    open: (tx) => put(tx, 'whatsapp_threads', { id: X, needs_reply: true, assignee_id: person }),
    notice: { subjectType: 'whatsapp_thread', subjectId: X },
    settles: {
      answered: {
        touched: ['whatsapp_thread', X],
        change: (tx) => set(tx, 'whatsapp_threads', X, { needs_reply: false }),
      },
      'somebody else’s': {
        touched: ['whatsapp_thread', X],
        change: (tx) => set(tx, 'whatsapp_threads', X, { assignee_id: other }),
      },
    },
  },
  quote_expiring: {
    open: async (tx) => {
      await lead(tx, L);
      await quoteOf(tx);
    },
    notice: { subjectType: 'quote', subjectId: Q },
    settles: {
      accepted: state('quotes', 'quote', Q, 'accepted'),
      withdrawn: state('quotes', 'quote', Q, 'withdrawn'),
      'run out': {
        touched: ['quote', Q],
        change: (tx) => set(tx, 'quotes', Q, { valid_until: at(-1) }),
      },
      'given away': givenAway(L),
    },
  },
  quote_accepted: {
    open: async (tx) => {
      await lead(tx, L);
      await quoteOf(tx, { state: 'accepted' });
      await order(tx, { quote_id: Q });
    },
    notice: { subjectType: 'quote', subjectId: Q },
    settles: {
      confirmed: state('sales_orders', 'sales_order', O, 'confirmed'),
      cancelled: state('sales_orders', 'sales_order', O, 'cancelled'),
      'given away': givenAway(L),
    },
  },
  whatsapp_quote_expired: {
    open: async (tx) => {
      await lead(tx, L);
      await quoteOf(tx, { state: 'expired', created_at: at(-90) });
    },
    notice: { subjectType: 'quote', subjectId: Q },
    settles: {
      'quoted again': {
        touched: ['quote', M],
        change: (tx) =>
          put(tx, 'quotes', { id: M, opportunity_id: L, state: 'draft', created_at: at(0) }),
      },
      closed: closed(L),
    },
  },
  whatsapp_quote_not_sent: {
    open: (tx) => quoteOf(tx),
    notice: { subjectType: 'quote', subjectId: Q },
    settles: {
      accepted: state('quotes', 'quote', Q, 'accepted'),
      'made again': state('quotes', 'quote', Q, 'superseded'),
    },
  },
  order_credit_held: {
    open: (tx) => order(tx, { credit_held_at: at(-1) }),
    notice: { user: () => executive, subjectType: 'sales_order', subjectId: O },
    settles: {
      released: {
        touched: ['sales_order', O],
        change: (tx) => set(tx, 'sales_orders', O, { credit_held_at: null }),
      },
      cancelled: state('sales_orders', 'sales_order', O, 'cancelled'),
    },
  },
  payments_not_planned: {
    open: (tx) => order(tx, { state: 'confirmed', payment_plan_failure: 'forbidden' }),
    notice: { user: () => accounts, subjectType: 'sales_order', subjectId: O },
    settles: {
      planned: {
        touched: ['sales_order', O],
        change: (tx) => set(tx, 'sales_orders', O, { payment_plan_failure: null }),
      },
      cancelled: state('sales_orders', 'sales_order', O, 'cancelled'),
    },
  },
  reservation_expiring: {
    open: async (tx) => {
      await order(tx, { state: 'confirmed' });
      await put(tx, 'reservations', {
        id: X,
        sales_order_id: O,
        state: 'active',
        reminded_at: at(-1),
        expires_at: at(40),
      });
    },
    notice: { user: () => stores, subjectType: 'sales_order', subjectId: O },
    settles: {
      'held longer': {
        touched: ['reservation', X],
        change: (tx) => set(tx, 'reservations', X, { reminded_at: null, expires_at: at(400) }),
      },
      picked: state('reservations', 'reservation', X, 'picked'),
      'let go': state('reservations', 'reservation', X, 'released'),
    },
  },
  loan_rejected: {
    open: async (tx) => {
      await order(tx);
      await put(tx, 'customer_loans', { id: X, sales_order_id: O, state: 'rejected' });
    },
    notice: { subjectType: 'sales_order', subjectId: O, key: `loan_rejected:${X}` },
    settles: {
      'another loan': {
        touched: ['customer_loan', M],
        change: (tx) => put(tx, 'customer_loans', { id: M, sales_order_id: O, state: 'applied' }),
      },
      waived: {
        touched: ['customer_loan', X],
        change: (tx) => set(tx, 'customer_loans', X, { gates_waived_at: at(0) }),
      },
      cancelled: state('sales_orders', 'sales_order', O, 'cancelled'),
    },
  },
  po_mail_not_sent: {
    open: (tx) => put(tx, 'purchase_orders', { id: X, state: 'sent' }),
    notice: { subjectType: 'purchase_order', subjectId: X },
    settles: {
      'the goods came': state('purchase_orders', 'purchase_order', X, 'received'),
      cancelled: state('purchase_orders', 'purchase_order', X, 'cancelled'),
    },
  },
  eway_bill_lapsing: {
    ...eway,
    notice: {
      user: () => stores,
      subjectType: 'dispatch',
      subjectId: D,
      key: `eway_bill_lapsing:${X}`,
    },
  },
  eway_bill_lapsed: {
    ...eway,
    notice: { subjectType: 'dispatch', subjectId: D, key: `eway_bill_lapsed:${X}` },
  },
  material_dispatched: {
    open: async (tx) => {
      await project(tx);
      await onTheRoad(tx);
    },
    notice: { subjectType: 'project', subjectId: P, key: `material_dispatched:${D}` },
    settles: { 'the goods arrived': state('dispatches', 'dispatch', D, 'delivered') },
  },
  visit_assigned: {
    // Theirs through their crew.
    open: async (tx) => {
      await put(tx, 'schedule_slots', {
        id: visit.id,
        project_id: P,
        crew_id: M,
        state: 'confirmed',
        starts_at: visit.startsAt,
        ends_at: at(22),
      });
      await put(tx, 'crew_members', { id: D, crew_id: M, person_id: person });
    },
    notice: {
      subjectType: 'project',
      subjectId: P,
      payload: { slotId: visit.id, startsAt: visit.startsAt.toISOString() },
    },
    settles: {
      done: state('schedule_slots', 'schedule_slot', X, 'done'),
      cancelled: state('schedule_slots', 'schedule_slot', X, 'cancelled'),
      moved: {
        touched: ['schedule_slot', X],
        change: (tx) => set(tx, 'schedule_slots', X, { starts_at: at(44), ends_at: at(46) }),
      },
      'somebody else’s': {
        touched: ['schedule_slot', X],
        change: (tx) => set(tx, 'schedule_slots', X, { crew_id: null, engineer_id: other }),
      },
      'off the crew': {
        touched: ['crew', M],
        change: (tx) => tx`delete from crew_members where id = ${D}`,
      },
    },
  },
  qc_rejected: {
    open: async (tx) => {
      await project(tx);
      await put(tx, 'project_assignments', { id: newId(), project_id: P, person_id: person });
      await put(tx, 'qc_inspections', {
        id: X,
        project_id: P,
        milestone_id: M,
        state: 'rejected',
        submitted_at: at(-5),
      });
    },
    notice: { subjectType: 'project', subjectId: P, key: `qc_rejected:${X}` },
    settles: {
      'filled in again': {
        touched: ['qc_inspection', D],
        change: (tx) =>
          put(tx, 'qc_inspections', {
            id: D,
            project_id: P,
            milestone_id: M,
            state: 'submitted',
            submitted_at: at(0),
          }),
      },
      'off the project': {
        touched: ['project', P],
        change: (tx) => tx`delete from project_assignments where project_id = ${P}`,
      },
      'the project is over': state('projects', 'project', P, 'cancelled'),
    },
  },
  visit_person_away: {
    open: async (tx) => {
      await project(tx);
      await put(tx, 'schedule_slots', {
        id: X,
        project_id: P,
        engineer_id: other,
        state: 'confirmed',
        starts_at: at(20),
        ends_at: at(22),
      });
      await put(tx, 'unavailability', {
        id: M,
        person_id: other,
        starts_at: at(10),
        ends_at: at(30),
      });
    },
    notice: { subjectType: 'project', subjectId: P, key: `visit_person_away:${X}:${M}` },
    settles: {
      'somebody else goes': {
        touched: ['schedule_slot', X],
        change: (tx) => set(tx, 'schedule_slots', X, { engineer_id: person }),
      },
      'another day': {
        touched: ['schedule_slot', X],
        change: (tx) => set(tx, 'schedule_slots', X, { starts_at: at(40), ends_at: at(42) }),
      },
      cancelled: state('schedule_slots', 'schedule_slot', X, 'cancelled'),
      'not away after all': {
        touched: ['project', P],
        change: (tx) => tx`delete from unavailability where id = ${M}`,
      },
    },
  },
  project_site_missing: {
    open: (tx) => project(tx),
    notice: { subjectType: 'project', subjectId: P },
    settles: {
      'the site is entered': {
        touched: ['project', P],
        change: (tx) => set(tx, 'projects', P, { site_id: newId() }),
      },
      closed: state('projects', 'project', P, 'cancelled'),
      'somebody else’s': {
        touched: ['project', P],
        change: (tx) => set(tx, 'projects', P, { owner_id: other }),
      },
    },
  },
  project_order_cancelled: {
    open: (tx) => project(tx),
    notice: { subjectType: 'project', subjectId: P },
    settles: {
      closed: state('projects', 'project', P, 'cancelled'),
      'somebody else’s': {
        touched: ['project', P],
        change: (tx) => set(tx, 'projects', P, { owner_id: other }),
      },
    },
  },
  project_step_late: {
    open: async (tx) => {
      await project(tx);
      await put(tx, 'project_milestones', { id: M, project_id: P, state: 'open' });
      await put(tx, 'project_sla_alerts', {
        id: X,
        project_id: P,
        milestone_id: M,
        recipient_id: person,
      });
    },
    notice: { subjectType: 'project_sla_alert', subjectId: X },
    settles: {
      'the step is done': state('project_milestones', 'project_milestone', M, 'done'),
      'in hand': {
        touched: ['project_sla_alert', X],
        change: (tx) => set(tx, 'project_sla_alerts', X, { dismissed_at: at(0) }),
      },
    },
  },
  cmc_year_due: {
    ...maintenance,
    notice: {
      user: () => manager,
      subjectType: 'project',
      subjectId: P,
      key: `cmc_year_due:${X}:2`,
    },
    settles: {
      ...maintenance.settles,
      'its visit is booked': {
        touched: ['schedule_slot', M],
        change: (tx) =>
          put(tx, 'schedule_slots', {
            id: M,
            project_id: P,
            state: 'confirmed',
            created_at: at(0),
          }),
      },
    },
  },
  cmc_ending: {
    ...maintenance,
    notice: { user: () => manager, subjectType: 'project', subjectId: P, key: `cmc_ending:${X}:5` },
  },
  erasure_ready: {
    open: (tx) =>
      put(tx, 'privacy_requests', {
        id: X,
        state: 'in_progress',
        kind: 'erasure',
        ready_at: new Date(1_900_000_000_000),
      }),
    notice: {
      user: () => executive,
      subjectType: 'privacy_request',
      subjectId: X,
      key: `erasure_ready:${X}:1900000000`,
    },
    settles: {
      finished: state('privacy_requests', 'privacy_request', X, 'completed'),
      'waits again': {
        touched: ['privacy_request', X],
        change: (tx) => set(tx, 'privacy_requests', X, { ready_at: null }),
      },
    },
  },
  left_can_sign_in: {
    open: (tx) =>
      put(tx, 'employees', {
        id: X,
        user_id: other,
        name: 'Somebody who left',
        active: false,
        left_on: '2026-01-31',
        updated_at: at(-9),
      }),
    notice: {
      user: () => executive,
      subjectType: 'user',
      subjectId: '',
      key: `left_can_sign_in:${X}:2026-01-31`,
    },
    settles: {
      'the sign-in is closed': {
        touched: ['user', ''],
        change: (tx) => tx`update users set status = 'suspended' where id = ${other}`,
      },
      'back on the staff list': {
        touched: ['employee', X],
        change: (tx) => set(tx, 'employees', X, { active: true, left_on: null }),
      },
      'another last day': {
        touched: ['employee', X],
        change: (tx) => set(tx, 'employees', X, { left_on: '2026-01-15' }),
      },
      'the role is taken away': {
        touched: ['user', ''],
        change: (tx) => tx`delete from user_entity_roles where user_id = ${other}`,
      },
    },
  },
};

const acts = NOTICE_TYPES.filter((type) => noticeEnd(type).by === 'act');

/** Writes the case's notice, an hour old, and answers its id. */
async function written(tx: MigratorTx, type: NoticeType, n: Written): Promise<string> {
  const id = newId();
  // The person who left is known only once made.
  const subject = n.subjectId === '' ? other : n.subjectId;
  await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json,
                                      dedupe_key, created_at, channel_sent_json)
    values (${id}, ${n.user?.() ?? person}, ${E}, ${type}, ${n.subjectType}, ${subject},
            ${tx.json(n.payload ?? {})}, ${n.key ?? `${type}:${subject}:${id}`}, ${at(-1)},
            '{"inApp": true, "push": "pending"}')`;
  return id;
}

async function endedAt(tx: MigratorTx, id: string) {
  const [row] = await tx<{ ended: boolean; push: string; read_at: Date | null }[]>`
    select ended_at is not null as ended, channel_sent_json ->> 'push' as push, read_at
      from notifications where id = ${id}`;
  return row;
}

const end = (tx: MigratorTx, [type, id]: [string, string]) =>
  tx`select app.end_notices(${tx.json({ [type]: [id === '' ? other : id] })})`;

describe('every kind of notice says how it ends', () => {
  it('is named in NOTICE_ENDS, and with its own case here when an act ends it', () => {
    expect(Object.keys(NOTICE_ENDS).sort()).toEqual([...NOTICE_TYPES].sort());
    expect(Object.keys(CASES).sort()).toEqual([...acts].sort());
  });

  it('names acts that are commands, and records the function follows', () => {
    for (const [type, how] of Object.entries(NOTICE_ENDS)) {
      if (how.by !== 'act') continue;
      expect(how.acts.length, type).toBeGreaterThan(0);
      // Throws for a name that is no command.
      for (const name of how.acts) expect(getCommand(name).name, type).toBe(name);
    }
    for (const { settles } of Object.values(CASES)) {
      for (const { touched } of Object.values(settles))
        expect(NOTICE_TOUCHES).toContain(touched[0]);
    }
  });

  it('ends by a click when nobody told the mechanism of it', async () => {
    expect(noticeEnd('a_kind_of_a_later_branch')).toMatchObject({ by: 'click' });
    await apart(async (tx) => {
      const [row] = await tx<{ over: boolean }[]>`
        select app.notice_over(jsonb_populate_record(null::notifications, ${tx.json({
          type: 'a_kind_of_a_later_branch',
          subject_type: 'project',
          subject_id: newId(),
          entity_id: E,
          user_id: person,
        })})) as over`;
      expect(row?.over).toBe(false);
    });
  });

  it('is taken by the function as the table says: over without its record only when an act ends it', async () => {
    await apart(async (tx) => {
      for (const type of NOTICE_TYPES) {
        const [row] = await tx<{ over: boolean }[]>`
          select app.notice_over(jsonb_populate_record(null::notifications, ${tx.json({
            id: newId(),
            type,
            subject_type: 'opportunity',
            subject_id: newId(),
            entity_id: E,
            user_id: person,
            payload_json: { slotId: newId(), startsAt: new Date().toISOString() },
            dedupe_key: `${type}:${newId()}:1`,
          })})) as over`;
        expect(row?.over, type).toBe(noticeEnd(type).by === 'act');
      }
    });
  });
});

describe.each(acts)('%s', (type) => {
  const c = CASES[type];
  if (c === undefined) return;

  it('waits while nothing is done', async () => {
    await apart(async (tx) => {
      await c.open(tx);
      const id = await written(tx, type, c.notice);
      for (const { touched } of Object.values(c.settles)) await end(tx, touched);
      expect(await endedAt(tx, id)).toEqual({ ended: false, push: 'pending', read_at: null });
    });
  });

  it.each(Object.keys(c.settles))('ends by the act: %s', async (name) => {
    const how = c.settles[name];
    if (how === undefined) throw new Error(name);
    await apart(async (tx) => {
      await c.open(tx);
      const id = await written(tx, type, c.notice);
      await how.change(tx);
      await end(tx, how.touched);
      // Its push is not sent any more, and nobody is said to have read it.
      expect(await endedAt(tx, id)).toEqual({ ended: true, push: 'over', read_at: null });
    });
  });
});

describe('a call by somebody else', () => {
  it('leaves the notice of a lead that is the person’s own to call', async () => {
    await apart(async (tx) => {
      await lead(tx, L);
      const id = await written(tx, 'lead_assigned', { subjectType: 'opportunity', subjectId: L });
      const by = call(X, L, () => other);
      await by.change(tx);
      await end(tx, by.touched);
      expect(await endedAt(tx, id)).toMatchObject({ ended: false });
    });
  });
});

describe('a notice told by a role', () => {
  it.each([
    'order_credit_held',
    'payments_not_planned',
    'reservation_expiring',
    'eway_bill_lapsing',
    'cmc_ending',
    'erasure_ready',
    'left_can_sign_in',
  ] as const)('%s is over for somebody who lost the role, found by the scan', async (type) => {
    const c = CASES[type];
    const who = c?.notice.user;
    if (c === undefined || who === undefined) throw new Error(type);
    await apart(async (tx) => {
      await c.open(tx);
      const id = await written(tx, type, c.notice);
      await tx`select set_config('app.permissions', 'notifications.send:entity', true)`;
      await tx`select app.end_notices_over(${E}::smallint, 1000)`;
      expect(await endedAt(tx, id)).toMatchObject({ ended: false });
      await roleTaken(who).change(tx);
      await tx`select app.end_notices_over(${E}::smallint, 1000)`;
      expect(await endedAt(tx, id)).toMatchObject({ ended: true, push: 'over' });
    });
  });
});
