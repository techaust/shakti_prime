import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  testPhone,
} from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// The report library's fixture (RP1a, docs/runs/phase6/rp1a-reports.md point 8): one company's
// leads, quotes, orders, projects and loans, owned by two callers of two teams, all made inside
// one month of a year no other run uses, so a report of that month counts this fixture's rows
// and nothing else. The year is drawn per run (the suites never clean the CRM tables), and every
// figure below is synthetic, never a client's.

export const REPORT_ROLES = [
  'executive',
  'general_manager',
  'sales_team_lead',
  'tele_caller_cc',
  'store_manager',
  'inventory_manager',
  'project_manager',
  'accounts',
  'hr_admin',
] as const satisfies readonly StaffRoleKey[];
export type ReportRole = (typeof REPORT_ROLES)[number];

export interface ReportData {
  entityId: number;
  /** The month the rows were made in, as calendar dates. */
  from: string;
  to: string;
  fy: string;
  people: Record<ReportRole, Principal>;
  /** The second team's caller, whose leads the first team's lead does not read. */
  otherCaller: Principal;
  teamA: string;
  teamB: string;
  sources: [string, string];
  leads: { id: string; owner: 'a' | 'b'; accountId: string }[];
  quotes: string[];
  orders: string[];
  /** The fixture's delivered dispatches (D2's part), taken away by `removeReportData()`. */
  dispatches: string[];
  /** A hub the fixture made because none existed, taken away with the dispatches. */
  hub: { id: string; made: boolean };
  projects: string[];
  loans: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A day of the fixture's month at noon in India. */
export const dayOf = (data: Pick<ReportData, 'from'>, day: number) =>
  `${data.from.slice(0, 8)}${pad(day)}T12:00:00+05:30`;

async function person(
  roleKey: StaffRoleKey,
  entityId: number,
  name: string,
  teamId?: string,
): Promise<Principal> {
  const user = await createTestUser(
    [{ entityId, roleKey, ...(teamId === undefined ? {} : { teamId }) }],
    { name },
  );
  return createTestPrincipal(roleKey, [entityId], {
    id: user.id,
    ...(teamId === undefined ? {} : { teamId }),
  });
}

async function lead(
  owner: Principal,
  entityId: number,
): Promise<{ id: string; accountId: string }> {
  const answer = (await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Report customer', phone: testPhone() },
        account: { type: 'farm' },
        site: { type: 'borewell', village: 'Phulera', pin: '303338' },
      },
    ),
  )) as { id: string; account: { id: string } };
  return { id: answer.id, accountId: answer.account.id };
}

/**
 * Five leads (three of team A's caller, two of team B's), six quotes, four orders (one cancelled,
 * one a dealer's without a lead) with three delivered dispatches, three projects (one cancelled)
 * with their steps, and three loans, as listed in `reports.test.ts`.
 */
export async function seedReportData(entityId: number): Promise<ReportData> {
  const year = 2200 + Math.floor(Math.random() * 7000);
  const month = 1 + Math.floor(Math.random() * 12);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const from = `${year}-${pad(month)}-01`;
  const to = `${year}-${pad(month)}-${pad(last)}`;
  const fy = `${year}-${pad((year + 1) % 100)}`;
  const teamA = await createTestTeam(entityId, 'report team A');
  const teamB = await createTestTeam(entityId, 'report team B');
  const caller = await person('tele_caller_cc', entityId, 'Report Caller A', teamA);
  const otherCaller = await person('tele_caller_cc', entityId, 'Report Caller B', teamB);
  const people = {
    executive: await person('executive', entityId, 'Report Executive'),
    general_manager: await person('general_manager', entityId, 'Report Manager'),
    sales_team_lead: await person('sales_team_lead', entityId, 'Report Team Lead', teamA),
    tele_caller_cc: caller,
    store_manager: await person('store_manager', entityId, 'Report Store'),
    inventory_manager: await person('inventory_manager', entityId, 'Report Inventory'),
    project_manager: await person('project_manager', entityId, 'Report Projects'),
    accounts: await person('accounts', entityId, 'Report Accounts'),
    hr_admin: await person('hr_admin', entityId, 'Report People'),
  } satisfies Record<ReportRole, Principal>;
  const leads = [
    { ...(await lead(caller, entityId)), owner: 'a' as const },
    { ...(await lead(caller, entityId)), owner: 'a' as const },
    { ...(await lead(caller, entityId)), owner: 'a' as const },
    { ...(await lead(otherCaller, entityId)), owner: 'b' as const },
    { ...(await lead(otherCaller, entityId)), owner: 'b' as const },
  ];
  const sourceRows = await asMigrator(
    (m) => m<{ id: string }[]>`select id from lead_sources order by code limit 2`,
  );
  const [s1, s2] = sourceRows.map((r) => r.id);
  if (s1 === undefined || s2 === undefined) throw new Error('no lead sources seeded');
  // D2's dispatch lists name the hub a dispatch leaves from: any hub will do, since hubs are the
  // group's; one is made only on a database with none.
  const [existingHub] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from warehouses order by created_at, id limit 1`,
  );
  const hub = { id: existingHub?.id ?? newId(), made: existingHub === undefined };
  const data: ReportData = {
    entityId,
    from,
    to,
    fy,
    people,
    otherCaller,
    teamA,
    teamB,
    sources: [s1, s2],
    leads,
    quotes: [newId(), newId(), newId(), newId(), newId(), newId()],
    orders: [newId(), newId(), newId(), newId()],
    dispatches: [newId(), newId(), newId(), newId()],
    hub,
    projects: [newId(), newId(), newId()],
    loans: [newId(), newId(), newId()],
  };
  const at = <T>(list: readonly T[], i: number): T => {
    const value = list[i];
    if (value === undefined) throw new Error(`no row ${String(i)}`);
    return value;
  };
  const [L1, L2, L3, L4] = [0, 1, 2, 3].map((i) => at(leads, i).id);
  const [Q1, Q2, Q3, Q4, Q5, Q6] = data.quotes;
  const [O1, O2, O3, O4] = data.orders;
  const [D1, D2, D3, D4] = data.dispatches;
  const [P1, P2, P3] = data.projects;
  const [N1, N2, N3] = data.loans;
  const accountOf = (i: number) => at(leads, i).accountId;
  const leadOf = (i: number) => at(leads, i).id;
  const made = dayOf(data, 10);
  const by = caller.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Triggers and foreign keys off: the rows are written as they would stand, dated in the
      // fixture's month, without the commands' own clocks.
      await tx`set local session_replication_role = replica`;
      await tx`update opportunities set created_at = ${made}, state_changed_at = ${made}
                where id = any(${leads.map((l) => l.id)}::uuid[])`;
      await tx`update opportunities set source_id = ${s1}, qualified_at = ${made}, state = 'won',
                      campaign_json = '{"utm": {"campaign": "rp1a-spring"}}'::jsonb where id = ${L1 ?? ''}`;
      await tx`update opportunities set source_id = ${s1}, qualified_at = ${made},
                      campaign_json = '{"campaignId": "c-77"}'::jsonb where id = ${L2 ?? ''}`;
      await tx`update opportunities set source_id = ${s2}, state = 'lost' where id = ${L3 ?? ''}`;
      await tx`update opportunities set source_id = ${s2}, qualified_at = ${made}, state = 'won',
                      campaign_json = '{"utm": {"campaign": "rp1a-spring"}}'::jsonb where id = ${L4 ?? ''}`;
      // L5 has no source and no campaign, and no quote.

      const quote = (
        id: string | undefined,
        leadIndex: number,
        state: string,
        extra: { acceptedVia?: string; withdrawnReason?: string } = {},
      ) => tx`
        insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id,
                            scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via,
                            withdrawn_reason, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                            created_at, created_by, updated_by)
        values (${id ?? ''}, ${entityId}, ${`RPT/${newId()}`}, ${fy}, ${leadOf(leadIndex)},
                ${accountOf(leadIndex)}, ${newId()}, ${newId()}, 'none', '08', 'intra',
                ${dayOf(data, 28)}::timestamptz + interval '400 days', ${state},
                ${extra.acceptedVia ?? null}, ${extra.withdrawnReason ?? null},
                0, 0, 0, 0, 0, 0, 0, ${dayOf(data, 12)}, ${by}, ${by})`;
      await quote(Q1, 0, 'accepted', { acceptedVia: 'whatsapp_reply' });
      await quote(Q2, 1, 'sent');
      await quote(Q3, 2, 'draft');
      // Accepted, then withdrawn when its order was cancelled; the lead accepted another quote.
      await quote(Q4, 3, 'withdrawn', {
        acceptedVia: 'whatsapp_reply',
        withdrawnReason: 'order cancelled',
      });
      await quote(Q5, 3, 'accepted', { acceptedVia: 'whatsapp_reply' });
      await quote(Q6, 1, 'superseded');

      const order = (
        id: string | undefined,
        quoteId: string | undefined,
        leadIndex: number,
        state: string,
        total: string,
      ) => tx`
        insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                                  tier_id, place_of_supply_state, supply_kind, state, cancel_reason,
                                  confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off,
                                  grand_total, created_at, created_by, updated_by)
        values (${id ?? ''}, ${entityId}, ${`RPT/${newId()}`}, ${fy}, ${quoteId ?? null},
                ${quoteId === undefined ? null : leadOf(leadIndex)}, ${accountOf(leadIndex)},
                ${quoteId === undefined ? 'dealer' : 'farm'}, ${newId()}, '08', 'intra',
                ${state}, ${state === 'cancelled' ? 'customer changed their mind' : null},
                ${dayOf(data, 13)}, ${by}, ${total}, 0, 0, 0, 0, 0, ${total}, ${dayOf(data, 13)}, ${by}, ${by})`;
      // O1 is partly delivered (still open), O3 delivered in full, O4 a dealer's order (no lead)
      // delivered and invoiced.
      await order(O1, Q1, 0, 'partially_dispatched', '1000.00');
      await order(O2, Q4, 3, 'cancelled', '9999.00');
      await order(O3, Q5, 3, 'dispatched', '2500.50');
      await order(O4, undefined, 0, 'invoiced', '700.00');

      // D2's dispatches, numbered as app.dispatch_create() numbers them, each delivered the day
      // after it left: O1's first part on day 14; O3 in two parts, the last on day 20 (7 days
      // after it was confirmed); O4 on day 15 (2 days).
      if (hub.made) {
        await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
          values (${hub.id}, ${`RPT-${String(year)}${pad(month)}`}, 'Report hub', 'godown', '08', '302001', ${by})`;
      }
      await tx`select pg_advisory_xact_lock(hashtext('app.dispatch_no'), ${entityId})`;
      const dispatch = (
        id: string | undefined,
        orderId: string | undefined,
        deliveredDay: number,
      ) => tx`
        insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                                consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                                created_at, created_by, updated_by)
        values (${id ?? ''}, ${entityId},
                (select coalesce(max(d.dispatch_no), 0) + 1 from dispatches d where d.entity_id = ${entityId}),
                'delivery', ${orderId ?? ''}, ${hub.id}, 'delivered', 0, ${dayOf(data, deliveredDay - 1)},
                ${dayOf(data, deliveredDay)}, ${newId()}, ${dayOf(data, 13)}, ${by}, ${by})`;
      await dispatch(D1, O1, 14);
      await dispatch(D2, O3, 16);
      await dispatch(D3, O3, 20);
      await dispatch(D4, O4, 15);

      const project = (
        id: string | undefined,
        orderId: string | undefined,
        leadIndex: number,
        state: string,
      ) => tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow,
                              state, cancel_reason, created_at, created_by, updated_by)
        values (${id ?? ''}, ${entityId}, ${`RPT/${newId()}`}, ${fy}, ${orderId ?? ''}, ${accountOf(leadIndex)},
                'farmer_pumps', 'none', 'standard', ${state},
                ${state === 'cancelled' ? 'order cancelled' : null}, ${dayOf(data, 15)}, ${by}, ${by})`;
      await project(P1, O1, 0, 'active');
      await project(P2, O3, 3, 'active');
      await project(P3, O2, 3, 'cancelled');
      const step = (
        projectId: string | undefined,
        position: number,
        key: string,
        state: string,
        doneDay: number | null,
      ) => tx`
        insert into project_milestones (id, entity_id, project_id, position, key, state, skip_reason, done_at, done_by)
        values (${newId()}, ${entityId}, ${projectId ?? ''}, ${position}, ${key}, ${state},
                ${state === 'skipped' ? 'not needed' : null},
                ${doneDay === null ? null : dayOf(data, doneDay)}, ${doneDay === null ? null : by})`;
      // P1: survey 2 days after the start, install 4 days after the survey, handover open.
      await step(P1, 1, 'site_survey', 'done', 17);
      await step(P1, 2, 'installation', 'done', 21);
      await step(P1, 3, 'handover', 'open', null);
      // P2: survey 1 day after the start, install skipped, handover 9 days after the survey.
      await step(P2, 1, 'site_survey', 'done', 16);
      await step(P2, 2, 'installation', 'skipped', null);
      await step(P2, 3, 'handover', 'done', 25);
      // P3 is cancelled: its steps are left out.
      await step(P3, 1, 'site_survey', 'done', 16);

      const loan = (
        id: string | undefined,
        orderId: string | undefined,
        leadIndex: number,
        state: string,
      ) => tx`
        insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name, amount, state,
                                    state_changed_at, sanctioned_amount, sanctioned_at, rejected_reason,
                                    created_at, created_by, updated_by)
        values (${id ?? ''}, ${entityId}, ${accountOf(leadIndex)}, ${orderId ?? ''}, 'Report Bank', 50000.00,
                ${state}, now() - interval '5 days',
                ${state === 'sanctioned' ? 45000 : null}, ${state === 'sanctioned' ? dayOf(data, 18) : null},
                ${state === 'rejected' ? 'income not shown' : null}, ${dayOf(data, 16)}, ${by}, ${by})`;
      await loan(N1, O1, 0, 'applied');
      await loan(N2, O3, 3, 'sanctioned');
      await loan(N3, O2, 3, 'rejected');
    }),
  );
  return data;
}

/**
 * Takes away what the fixture made that other suites' screens list by the day (D2's dispatches,
 * which the dispatch list's delivered section would count) and the hub it made, if any.
 */
export async function removeReportData(data: ReportData): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from dispatches where id = any(${data.dispatches}::uuid[])`;
      if (data.hub.made) await tx`delete from warehouses where id = ${data.hub.id}`;
    }),
  );
}
