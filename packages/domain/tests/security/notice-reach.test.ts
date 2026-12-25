import {
  newId,
  NOTICE_TYPES,
  noticeTypesFor,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type NoticeType,
  type PermissionGrant,
  type StaffRoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadNoticeTypesReached } from '../../src/queries/notifications/settings';

// The kinds of notice each role is shown in its notification settings (`NOTICE_REACH`), held
// against the notify worker's own definers: whoever they name must find that kind in their
// settings, or they could never turn it off. One person of each seeded role in company 3; the
// records are written and the definers called in one transaction that is rolled back, so nothing
// of it stays and no other suite's scan meets it.

const E = 3;
const people = {} as Record<StaffRoleKey, string>;
let grants: Record<StaffRoleKey, PermissionGrant[]>;

/** The kinds the settings show a role, from the grants the database holds for it now. */
const shown = (role: StaffRoleKey): NoticeType[] =>
  noticeTypesFor([{ roleKey: role, grants: grants[role] }]);
/** The roles the settings show a kind to. */
const rolesShown = (type: NoticeType): StaffRoleKey[] =>
  STAFF_ROLE_KEYS.filter((role) => shown(role).includes(type));

beforeAll(async () => {
  for (const role of STAFF_ROLE_KEYS) {
    people[role] = (await createTestUser([{ entityId: E, roleKey: role }])).id;
  }
  const rows = await asMigrator(
    (m) => m<
      { role: StaffRoleKey; key: PermissionGrant['key']; scope: PermissionGrant['scope'] }[]
    >`
      select r.key as role, rp.permission_key as key, rp.scope
        from role_permissions rp join roles r on r.id = rp.role_id`,
  );
  grants = Object.fromEntries(
    STAFF_ROLE_KEYS.map((role) => [
      role,
      rows.filter((r) => r.role === role).map(({ key, scope }) => ({ key, scope })),
    ]),
  ) as Record<StaffRoleKey, PermissionGrant[]>;
});
afterAll(closeDb);

/** Ends a transaction without keeping any of it. */
class Undo extends Error {}

interface Records {
  order: string;
  purchaseOrder: string;
  dispatch: string;
  feedback: string;
  cmc: string;
  project: string;
  lateStep: string;
  lead: string;
}
type Tx = Parameters<Parameters<Parameters<Parameters<typeof asMigrator>[0]>[0]['begin']>[1]>[0];

/** Runs a write past the foreign keys and the triggers, which other suites hold. */
async function bare(tx: Tx, write: () => Promise<unknown>): Promise<void> {
  await tx`set local session_replication_role = replica`;
  await write();
  await tx`set local session_replication_role = origin`;
}

/**
 * One record of each kind the definers read, each in the state its notice is about, made by
 * `maker`; the project and its late step have no owner. Then `ask`, as the notify worker.
 */
async function withRecords(
  maker: string,
  ask: (tx: Tx, records: Records) => Promise<void>,
): Promise<void> {
  const r: Records = {
    order: newId(),
    purchaseOrder: newId(),
    dispatch: newId(),
    feedback: newId(),
    cmc: newId(),
    project: newId(),
    lateStep: newId(),
    lead: newId(),
  };
  const tag = `reach${testTag(12)}`;
  const [account, pipeline, stage] = [newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The records name hubs, vendors and orders of other modules by id alone.
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${tag}, ${maker})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, credit_held_at, credit_hold_reason,
                 credit_hold_json, payment_plan_failure, payment_plan_failed_at, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, created_by)
        values (${r.order}, ${E}, ${tag}, '2098-99', ${account}, 'dealer', ${tierId('dealer')}, '08', 'intra', 'draft',
                now(), 'credit_overdue', '{}', 'forbidden', now(), 0, 0, 0, 0, 0, 0, 0, ${maker})`;
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                 drafted_by, place_of_supply_state_code, created_by)
        values (${r.purchaseOrder}, ${E}, ${tag}, ${newId()}, ${newId()}, 'draft', 'reorder', ${maker}, '08', ${maker})`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, sales_order_id, state,
                 departed_at, consignment_value, created_by)
        values (${r.dispatch}, ${E}, 2000000001, 'delivery', ${newId()}, ${r.order}, 'in_transit', now(), 9000, ${maker})`;
      await tx`insert into help_feedback (id, entity_id, author_id, screen, body)
        values (${r.feedback}, ${E}, ${newId()}, 'home', 'The button is hard to find')`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow,
                 owner_id, created_by)
        values (${r.project}, ${E}, ${tag}, '2098-99', ${newId()}, ${account}, 'farmer_pumps', 'none', 'standard',
                null, ${maker})`;
      await tx`insert into project_sla_alerts (id, entity_id, project_id, milestone_id, days_late, created_by)
        values (${r.lateStep}, ${E}, ${r.project}, ${newId()}, 4, ${maker})`;
      await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, created_by)
        values (${r.cmc}, ${E}, ${r.project}, '2026-01-01', '2030-12-31', 5, ${maker})`;
      await tx`insert into pipelines (id, entity_id, key, name, segment, first_contact_sla_minutes)
        values (${pipeline}, ${E}, ${tag}, ${tag}, 'farmer_pumps', 30)`;
      await tx`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position, kind)
        values (${stage}, ${pipeline}, ${E}, 'new', 'New', 1, 'open')`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_at, created_by)
        values (${r.lead}, ${E}, ${account}, ${pipeline}, ${stage}, ${maker}, now() - interval '1 hour', ${maker})`;
      await tx`set local session_replication_role = origin`;
      await tx`select set_config('app.user_id', ${SYSTEM_WORKERS_PRINCIPAL_ID}, true),
                      set_config('app.entity_ids', ${`{${String(E)}}`}, true),
                      set_config('app.role', 'system:workers', true),
                      set_config('app.permissions', 'notifications.send:entity', true)`;
      await ask(tx, r);
      throw new Undo();
    }),
  ).catch((e: unknown) => {
    if (!(e instanceof Undo)) throw e;
  });
}

const roleOf = new Map<string, StaffRoleKey>();
const rolesIn = (rows: readonly { user_id: string }[]): StaffRoleKey[] => {
  if (roleOf.size === 0) for (const role of STAFF_ROLE_KEYS) roleOf.set(people[role], role);
  const named = new Set(rows.map((r) => roleOf.get(r.user_id)));
  return STAFF_ROLE_KEYS.filter((role) => named.has(role));
};

type Ask = (tx: Tx, r: Records, maker: string) => Promise<{ user_id: string }[]>;
/** Who is told of a claim on the order's goods, raised by somebody who is none of these people. */
const warrantyPeople = async (tx: Tx, r: Records): Promise<{ user_id: string }[]> => {
  const claim = newId();
  await bare(
    tx,
    () => tx`insert into warranty_claims (id, entity_id, claim_no, account_id, sales_order_id, item_id,
               reported_fault, state, created_by)
      select ${claim}, entity_id, so_no, account_id, id, ${newId()}, 'It does not start', 'raised', ${newId()}
        from sales_orders where id = ${r.order}`,
  );
  return tx`select user_id from app.notice_warranty_people(${E}::smallint, ${claim}::uuid)`;
};

/** Every definer that picks people by their role or a grant, beside the maker of the record. */
const PICKED: Record<string, { kinds: NoticeType[]; ask: Ask; by: StaffRoleKey[] }> = {
  'app.notice_order_people': {
    kinds: ['order_credit_held'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_order_people(${E}::smallint, ${r.order}::uuid)`,
    by: ['executive'],
  },
  'app.notice_finance_people': {
    kinds: ['payments_not_planned'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_finance_people(${E}::smallint, ${r.order}::uuid)`,
    by: ['executive', 'accounts'],
  },
  'app.notice_reorder_people': {
    kinds: ['reorder_drafted'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_reorder_people(${E}::smallint, ${r.purchaseOrder}::uuid)`,
    by: ['executive', 'inventory_manager'],
  },
  'app.notice_eway_people': {
    kinds: ['eway_bill_lapsing', 'eway_bill_lapsed'],
    ask: (tx, r, maker) =>
      tx`select user_id from app.notice_eway_people(${E}::smallint, ${r.dispatch}::uuid, ${maker}::uuid)`,
    by: ['inventory_manager'],
  },
  'app.notice_reservation_people': {
    kinds: ['reservation_expiring'],
    ask: async (tx, r, maker) => {
      await bare(
        tx,
        () =>
          tx`update sales_orders set state = 'confirmed', confirmed_at = now(), confirmed_by = ${people.executive} where id = ${r.order}`,
      );
      return tx`select user_id from app.notice_reservation_people(${E}::smallint, ${r.order}::uuid, ${maker}::uuid)`;
    },
    by: ['inventory_manager'],
  },
  'app.notice_warranty_people': {
    kinds: ['warranty_claim_raised'],
    ask: warrantyPeople,
    by: ['inventory_manager'],
  },
  'app.notice_warranty_people with no Inventory Manager': {
    kinds: ['warranty_claim_raised'],
    ask: async (tx, r) => {
      await tx`delete from user_entity_roles where entity_id = ${E}
                 and role_id = (select id from roles where key = 'inventory_manager')`;
      return warrantyPeople(tx, r);
    },
    by: ['executive'],
  },
  'app.notice_feedback_people': {
    kinds: ['feedback_received'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_feedback_people(${E}::smallint, ${r.feedback}::uuid)`,
    by: ['executive'],
  },
  'app.notice_executives': {
    kinds: ['agent_demoted'],
    ask: (tx) => tx`select user_id from app.notice_executives(${E}::smallint)`,
    by: ['executive'],
  },
  'app.notice_left_sign_ins': {
    kinds: ['left_can_sign_in'],
    ask: async (tx, _r, maker) => {
      const left = newId();
      await bare(
        tx,
        () => tx`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on, created_by)
          values (${left}, ${E}, ${people.store_manager}, 'Reach Left', '2020-01-01', false, '2020-02-01', ${maker})`,
      );
      return tx`select recipient_id as user_id
                  from app.notice_left_sign_ins(${E}::smallint, '2020-02-01', null, ${left}::uuid, 1000)`;
    },
    by: ['executive'],
  },
  'app.notice_briefing_people': {
    kinds: ['chief_briefing'],
    ask: (tx) => tx`select user_id from app.notice_briefing_people(${E}::smallint)`,
    by: ['executive', 'general_manager'],
  },
  'app.notice_project_people': {
    kinds: ['project_order_cancelled', 'project_site_missing', 'visit_person_away', 'agent_acted'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_project_people(${E}::smallint, ${r.project}::uuid)`,
    by: ['general_manager', 'project_manager'],
  },
  'app.notice_visit_cancel_people when the platform cancelled': {
    kinds: ['visit_cancel_not_told', 'visit_time_not_told'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_visit_cancel_people(${E}::smallint, ${r.project}::uuid, null)`,
    by: ['general_manager', 'project_manager'],
  },
  'app.notice_sla_people': {
    kinds: ['project_step_late'],
    ask: (tx, r) =>
      tx`select user_id from app.notice_sla_people(${E}::smallint, ${r.lateStep}::uuid)`,
    by: ['general_manager'],
  },
  'app.notice_cmc_people': {
    kinds: ['cmc_year_due', 'cmc_ending'],
    ask: (tx, r) => tx`select user_id from app.notice_cmc_people(${E}::smallint, ${r.cmc}::uuid)`,
    by: ['general_manager'],
  },
  'app.notice_cmc_people with no General Manager': {
    kinds: ['cmc_year_due', 'cmc_ending'],
    ask: async (tx, r) => {
      await tx`delete from user_entity_roles where entity_id = ${E}
                 and role_id = (select id from roles where key = 'general_manager')`;
      return tx`select user_id from app.notice_cmc_people(${E}::smallint, ${r.cmc}::uuid)`;
    },
    by: ['executive'],
  },
  'app.notice_late_first_calls': {
    kinds: ['first_call_late'],
    ask: async (tx, r) => {
      const rows = await tx<{ user_id: string; opportunity_id: string }[]>`
        select user_id, opportunity_id
          from app.notice_late_first_calls(${E}::smallint, now() - interval '1 day', 1000)`;
      return rows.filter((row) => row.opportunity_id === r.lead);
    },
    by: ['general_manager'],
  },
};

describe('the kinds of notice a role is shown, against who is told', () => {
  it.each(Object.keys(PICKED))('%s names only people who are shown its kinds', async (name) => {
    const definer = PICKED[name];
    if (definer === undefined) throw new Error(`no definer ${name}`);
    // The Executive makes the records: `by` is who is told beside the maker, or the maker too.
    const maker = definer.by.includes('executive') ? people.executive : newId();
    let named: StaffRoleKey[] = [];
    await withRecords(maker, async (tx, r) => {
      named = rolesIn(await definer.ask(tx, r, maker));
    });
    expect(named).toEqual(definer.by);
    for (const kind of definer.kinds) {
      expect(rolesShown(kind), kind).toEqual(expect.arrayContaining(named));
    }
  });

  it('shows whoever can hold the record a notice follows the kind of that notice', () => {
    // The commands that put a person in the place ask for this grant of them: a lead's owner and
    // a task's person (`crm.opportunity.assign`, `crm.task.create`), an order's maker, a quote's
    // sender, a purchase order's sender and a dispatch's maker.
    const PLACES: Partial<Record<PermissionGrant['key'], NoticeType[]>> = {
      'crm.lead.write': [
        'lead_assigned',
        'duplicate_found',
        'call_due',
        'quote_expiring',
        'enquiry_routed',
        'whatsapp_reply_waiting',
        'quote_accepted',
        'whatsapp_quote_expired',
        'missed_call',
        'enquiry_attached',
        'loan_rejected',
        'agent_acted',
        'reservation_expiring',
      ],
      'sales.order.create': ['order_credit_held', 'reservation_expiring'],
      'sales.quote.send': ['whatsapp_quote_not_sent'],
      'procurement.po.write': ['po_mail_not_sent'],
      'inventory.dispatch.write': ['eway_bill_lapsing', 'eway_bill_lapsed'],
      'projects.schedule.write': ['visit_cancel_not_told', 'visit_time_not_told'],
      'privacy.write': ['erasure_ready'],
      'projects.write': [
        'project_step_late',
        'visit_assigned',
        'visit_cancelled',
        'visit_cancel_not_told',
        'visit_time_not_told',
        'visit_person_away',
        'project_site_missing',
        'qc_rejected',
        'material_dispatched',
      ],
    };
    for (const [key, kinds] of Object.entries(PLACES)) {
      const holders = STAFF_ROLE_KEYS.filter((role) => grants[role].some((g) => g.key === key));
      expect(holders.length, key).toBeGreaterThan(0);
      for (const kind of kinds) {
        expect(rolesShown(kind), kind).toEqual(expect.arrayContaining(holders));
      }
    }
  });

  it('shows HR none, and every kind to somebody', () => {
    expect(shown('hr_admin')).toEqual([]);
    for (const kind of NOTICE_TYPES) expect(rolesShown(kind), kind).not.toEqual([]);
  });

  it('shows a tele-caller nothing of projects, stock, buying or payments', () => {
    expect(shown('tele_caller_cc')).toEqual([
      'lead_assigned',
      'duplicate_found',
      'call_due',
      'quote_expiring',
      'enquiry_routed',
      'whatsapp_reply_waiting',
      'quote_accepted',
      'whatsapp_quote_expired',
      'missed_call',
      'enquiry_attached',
      'reservation_expiring',
      'loan_rejected',
      'agent_acted',
    ]);
    expect(shown('accounts')).toEqual(['payments_not_planned']);
  });
});

describe('a person told by their place and not by their role', () => {
  // A crew, a visit and a project take anyone of the company (`app.crew_members_guard()`,
  // `app.schedule_slots_guard()`, `projects.project.assign`), so these definers name any role.
  it('names anyone put on a visit, a crew or a project', async () => {
    const everyone = STAFF_ROLE_KEYS.map((role) => people[role]);
    await withRecords(people.project_manager, async (tx, r) => {
      const crew = newId();
      await tx`set local session_replication_role = replica`;
      await tx`insert into crews (id, entity_id, name, lead_id, created_by)
        values (${crew}, ${E}, ${`crew ${testTag(10)}`}, ${people.field_engineer}, ${people.project_manager})`;
      for (const person of everyone) {
        await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (${newId()}, ${E}, ${crew}, ${person}, ${people.project_manager})`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${newId()}, ${E}, ${r.project}, ${person}, ${people.project_manager})`;
      }
      const slot = newId();
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, crew_id, starts_at, ends_at,
                 state, proposed_by, confirmed_at, confirmed_by, created_by)
        values (${slot}, ${E}, ${r.project}, ${newId()}, ${crew}, '2097-05-12T04:30:00Z', '2097-05-12T05:30:00Z',
                'confirmed', ${people.project_manager}, now(), ${people.project_manager}, ${people.project_manager})`;
      await tx`update projects set sales_order_id = ${r.order} where id = ${r.project}`;
      await tx`set local session_replication_role = origin`;
      expect(
        rolesIn(
          await tx`select user_id from app.notice_visit_people(${E}::smallint, ${slot}::uuid)`,
        ),
      ).toEqual([...STAFF_ROLE_KEYS]);
      expect(
        rolesIn(
          await tx`select user_id from app.notice_dispatch_project_people(${E}::smallint, ${r.dispatch}::uuid)`,
        ),
      ).toEqual([...STAFF_ROLE_KEYS]);
      // A project's owner, and the person a late step was raised to, whoever they are.
      for (const role of STAFF_ROLE_KEYS) {
        await bare(
          tx,
          () =>
            tx`update project_sla_alerts set recipient_id = ${people[role]} where id = ${r.lateStep}`,
        );
        expect(
          rolesIn(
            await tx`select user_id from app.notice_sla_people(${E}::smallint, ${r.lateStep}::uuid)`,
          ),
        ).toEqual([role]);
      }
    });
  });

  it('shows them the kinds that reached them, their own alone, of the last 90 days', async () => {
    const [store, colleague] = [
      (await createTestUser([1, 2].map((entityId) => ({ entityId, roleKey: 'store_manager' })))).id,
      (await createTestUser([{ entityId: 1, roleKey: 'store_manager' }])).id,
    ];
    const add = (user: string, entityId: number, type: NoticeType, daysAgo: number) =>
      asMigrator(
        (
          m,
        ) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key, created_at)
          values (${newId()}, ${user}, ${entityId}, ${type}, 'project', ${newId()}, ${`${type}:${newId()}`},
                  now() - make_interval(days => ${daysAgo}))`,
      );
    await add(store, 1, 'visit_assigned', 1);
    await add(store, 1, 'visit_assigned', 2);
    await add(store, 2, 'material_dispatched', 80);
    await add(store, 1, 'qc_rejected', 100);
    await add(colleague, 1, 'project_step_late', 1);
    const reached = (id: string, entityIds: number[]) =>
      asPrincipal(principalFor('store_manager', entityIds, { id }), (ctx) =>
        loadNoticeTypesReached(ctx),
      );
    expect(shown('store_manager')).not.toContain('visit_assigned');
    expect(await reached(store, [1, 2])).toEqual(['visit_assigned', 'material_dispatched']);
    expect(await reached(store, [1])).toEqual(['visit_assigned']);
    expect(await reached(colleague, [1])).toEqual(['project_step_late']);
    // A company they are not looking at as somebody else: nothing of anyone's.
    expect(await reached(newId(), [1, 2])).toEqual([]);
  });
});
