// Home's journeys (`e2e/home.spec.ts`), written by the seed on the host as the table owner, afresh
// each run: one working day of the company of `HOME_JOURNEY`, around the next 11:00 in India that is
// at least three hours away. The spec moves its clocks to that very moment, so each figure, each hour
// of the day line and each "days late" is the same on every run. The people are the journey's own:
// what a caller, a converter and a team lead see is theirs alone, whatever other journeys do in the
// company. Every row carries an id of this file, so a run replaces the last; every name, number and
// amount is made up for these journeys.
import { asMigrator, tierId, writeTeamHistory } from '@shakti/db/testing';
import { HOME_JOURNEY } from '../support/users';
import { INSIDE_CALLING_HOURS_MINUTE, shiftToIstMinute } from '../support/clock';
import { LONG_AGO } from './team-day';

const E = HOME_JOURNEY.entityId;
const P = '01990000-0000-7000-8000-0000e2e7';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const FARMER = '01990000-0000-7000-8000-000000000401';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The people of the journey, by id: those who sign in, and two more callers of the team. */
export interface HomePeople {
  caller: string;
  converter: string;
  lead: string;
  manager: string;
  executive: string;
  quiet: string;
  failing: string;
  second: string;
  third: string;
}

/** The next 11:00 in India that is three hours away or more. */
function theDay(now = new Date()): Date {
  const from = new Date(now.getTime() + 3 * HOUR);
  return new Date(from.getTime() + shiftToIstMinute(INSIDE_CALLING_HOURS_MINUTE, from));
}

type Tx = Parameters<Parameters<Parameters<typeof asMigrator>[0]>[0]['begin']>[1] extends (
  tx: infer T,
) => unknown
  ? T
  : never;

/** Takes the rows of an earlier run away. */
async function clear(tx: Tx): Promise<void> {
  const like = `${P}%`;
  for (const table of [
    'expense_claims',
    'leave_requests',
    'leave_types',
    'attendance_events',
    'employees',
    'shifts',
    'po_line_rates',
    'po_lines',
    'purchase_orders',
    'vendors',
    'eway_bills',
    'dispatches',
    'schedule_slots',
    'project_milestones',
    'projects',
    'payment_milestones',
    'sales_orders',
    'quotes',
    'whatsapp_threads',
    'tasks',
    'calls',
    'targets',
    'chief_briefings',
    'opportunities',
    'customer_sites',
    'account_contacts',
    'contact_phones',
    'contacts',
    'account_entities',
    'accounts',
  ]) {
    const key =
      table === 'po_line_rates' ? 'po_line_id' : table === 'account_contacts' ? 'account_id' : 'id';
    await tx`delete from ${tx(table)} where ${tx(key)}::text like ${like}`;
  }
}

/** Makes the day again; answers the moment the spec moves its clocks to. */
export async function ensureHomeJourney(p: HomePeople, now = new Date()): Promise<string> {
  const at = theDay(now);
  const t = (ms: number) => new Date(at.getTime() + ms);
  const day = (offset: number) =>
    new Date(at.getTime() + offset * DAY + 330 * MINUTE).toISOString().slice(0, 10);
  let n = 0;
  const next = () => id((n += 1));
  const teams: { teamId: string; people: string[] }[] = [];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await clear(tx);
      const by = p.executive;

      // The teams stay from run to run, so their ids stand apart from those the day counts up.
      const teamOf = async (own: number, name: string, people: string[]): Promise<string> => {
        const [found] = await tx<{ id: string }[]>`
          select id from teams where entity_id = ${E} and name = ${name}`;
        const made = found?.id ?? id(own);
        if (found === undefined) {
          await tx`insert into teams (id, entity_id, name) values (${made}, ${E}, ${name})`;
        }
        await tx`update user_entity_roles set team_id = ${made}
                  where entity_id = ${E} and user_id = any(${people}::uuid[])`;
        teams.push({ teamId: made, people });
        return made;
      };
      const members = [p.caller, p.converter, p.lead, p.second, p.third];
      const team = await teamOf(0xffe0, HOME_JOURNEY.team, members);
      // The converter for whom little waits is in a team that has set them no target.
      const quietTeam = await teamOf(0xffe1, HOME_JOURNEY.quietTeam, [p.quiet]);
      await tx`update users set status = 'active' where id = any(${members}::uuid[])`;

      const [stages, outcomes, warehouses, items] = await Promise.all([
        tx<{ id: string }[]>`select id from pipeline_stages
                              where pipeline_id = ${FARMER} and kind = 'open' and archived_at is null
                              order by position`,
        tx<{ id: string }[]>`select id from call_dispositions
                              where entity_id is null and segment is null and archived_at is null
                              order by position limit 1`,
        tx<
          { id: string }[]
        >`select id from warehouses where archived_at is null order by created_at, id limit 2`,
        tx<
          { id: string; hsn: string }[]
        >`select id, hsn from items order by created_at, id limit 1`,
      ]);
      const stage = (k: number) => stages[Math.min(k, stages.length - 1)]?.id ?? '';
      const outcome = outcomes[0]?.id ?? '';
      const [hub = { id: '' }] = warehouses;
      const [item = { id: '', hsn: '' }] = items;

      const customer = async (
        name: string,
        village: string,
        type: 'farm' | 'dealer' = 'farm',
      ): Promise<{ account: string; site: string; type: 'farm' | 'dealer' }> => {
        const [account, site, contact] = [next(), next(), next()];
        await tx`insert into accounts (id, type, name, created_by) values (${account}, ${type}, ${name}, ${by})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${next()}, ${account}, ${E}, null, ${by})`;
        await tx`insert into customer_sites (id, account_id, type, village, created_by)
          values (${site}, ${account}, 'borewell', ${village}, ${by})`;
        await tx`insert into contacts (id, name, created_by) values (${contact}, ${name}, ${by})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${by})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${next()}, ${contact}, ${`+9190000${String(70_000 + n)}`}, true, ${by})`;
        return { account, site, type };
      };
      type Customer = Awaited<ReturnType<typeof customer>>;

      const lead = async (
        who: Customer,
        owner: string | null,
        created: number,
        o: { stage?: number; team?: string | null; calledAt?: number; handed?: boolean } = {},
      ): Promise<string> => {
        const lead = next();
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id,
                                            team_id, state, locked_until, created_at, updated_at, created_by)
          values (${lead}, ${E}, ${who.account}, ${who.site}, ${FARMER}, ${stage(o.stage ?? 0)}, ${owner},
                  ${o.team === undefined ? team : o.team}, 'open', ${o.handed === true ? t(20 * HOUR) : null},
                  ${t(created)}, ${t(created)}, ${by})`;
        if (o.calledAt !== undefined) await call(lead, owner ?? by, o.calledAt);
        return lead;
      };
      const call = async (lead: string, caller: string, when: number) => {
        await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                    disposition_id, attempt_no, started_at)
          values (${next()}, ${E}, ${lead}, ${caller}, 'outbound', 'manual', ${outcome}, 1, ${t(when)})`;
      };
      const callback = async (
        lead: string,
        who: Customer,
        person: string,
        due: number,
        done = false,
        its: string | null = team,
      ) => {
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                                    due_at, state, done_at, created_by)
          values (${next()}, ${E}, ${lead}, ${who.account}, ${person}, ${its}, 'callback', ${t(due)},
                  ${done ? 'done' : 'open'}, ${done ? t(due + 10 * MINUTE) : null}, ${by})`;
      };
      const chat = async (lead: string, who: Customer, since: Date | null) => {
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id,
                                               needs_reply, last_inbound_at, created_at, created_by)
          values (${next()}, ${E}, ${id(0xfff0)}, ${who.account}, ${lead}, true, ${since},
                  ${since ?? 'infinity'}, ${by})`;
      };
      const target = async (subject: string, metric: string, period: string, value: number) => {
        const scope = subject === team ? 'team' : 'caller';
        const starts = period === 'month' ? `${day(0).slice(0, 8)}01` : day(0);
        await tx`insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on, value, set_by)
          values (${next()}, ${E}, ${scope}, ${subject}, ${team}, ${metric}, ${period}, ${starts}, ${value}, ${p.lead})`;
      };

      // The caller: three callbacks behind their time, two to come, one made, and a chat.
      const gopal = await customer('Gopal Meena', 'Bassi');
      const sunita = await customer('Sunita Devi', 'Chaksu');
      const imran = await customer('Imran Khan', 'Chomu');
      const kamla = await customer('Kamla Bairwa', 'Sambhar');
      const vimla = await customer('Vimla Jangid', 'Bassi');
      const mangal = await customer('Mangal Ram', 'Dudu');
      const caller = async (
        who: Customer,
        due: number,
        o: { done?: boolean; owner?: string } = {},
      ) => {
        const owner = o.owner ?? p.caller;
        const l = await lead(who, owner, -6 * DAY, { stage: 1, calledAt: -5 * DAY });
        await callback(l, who, owner, due, o.done);
        return l;
      };
      await caller(gopal, -2 * DAY);
      await caller(kamla, -90 * MINUTE);
      const imrans = await caller(imran, -30 * MINUTE);
      await caller(sunita, 90 * MINUTE);
      await caller(vimla, 4 * HOUR);
      const mangals = await caller(mangal, -HOUR, { done: true });
      await chat(imrans, imran, t(-25 * MINUTE));
      for (let k = 0; k < 14; k += 1) await call(mangals, p.caller, -(k + 1) * 6 * MINUTE);
      await target(p.caller, 'calls', 'day', 40);
      await target(p.caller, 'qualified', 'day', 5);
      await target(p.caller, 'orders', 'month', 6);

      // The rest of the team: one with two callbacks behind, one with a day that goes well.
      const second = await customer('Mahendra Singh', 'Renwal');
      const secondOther = await customer('Hanuman Sahay', 'Bagru');
      await caller(second, -2 * HOUR, { owner: p.second });
      await caller(secondOther, -50 * MINUTE, { owner: p.second });
      const third = await customer('Sharda Devi', 'Phulera');
      const thirds = await caller(third, 2 * HOUR, { owner: p.third });
      for (let k = 0; k < 6; k += 1) await call(thirds, p.third, -(k + 1) * 9 * MINUTE);
      await target(team, 'calls', 'day', 120);
      await target(team, 'qualified', 'day', 15);
      await target(p.third, 'calls', 'day', 40);

      // The converter: customers handed over, quotes that end today or have no answer, an order whose
      // payment is late, and a chat.
      const lalita = await customer('Lalita Devi', 'Phagi');
      const om = await customer('Om Prakash Jat', 'Sanganer');
      const rekha = await customer('Rekha Meena', 'Bassi');
      const ramesh = await customer('Ramesh Choudhary', 'Phagi');
      const sita = await customer('Sita Ram', 'Chaksu');
      const harish = await customer('Harish Kumar', 'Dudu');
      const kailash = await customer('Kailash Yadav', 'Jobner');
      const convert = (who: Customer, created: number, handed = false) =>
        lead(who, p.converter, created, {
          stage: 3,
          handed,
          ...(handed ? {} : { calledAt: created + HOUR }),
        });
      const lalitas = await convert(lalita, -9 * DAY);
      const oms = await convert(om, -8 * DAY);
      const rekhas = await convert(rekha, -12 * DAY);
      const rameshs = await convert(ramesh, -30 * DAY);
      const kailashs = await convert(kailash, -4 * DAY);
      await convert(sita, -HOUR, true);
      await convert(harish, -HOUR, true);
      await callback(lalitas, lalita, p.converter, -30 * MINUTE);
      await callback(oms, om, p.converter, HOUR);
      await callback(kailashs, kailash, p.converter, 5 * HOUR);
      await chat(kailashs, kailash, t(-40 * MINUTE));

      let papers = 0;
      const fy = '2098-99';
      const quote = async (
        lead: string,
        who: Customer,
        total: number,
        until: number,
        sent: number,
      ) => {
        papers += 1;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                                     price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                     state, sent_at, subtotal, cgst, sgst, igst, tax_total, round_off,
                                     grand_total, created_by)
          values (${next()}, ${E}, ${`HM/Q/${String(100 + papers)}`}, ${fy}, ${lead}, ${who.account},
                  ${who.site}, ${tierId('retail')}, ${id(0xfff1)}, 'none', '08', 'intra', ${t(until)}, 'sent',
                  ${t(sent)}, ${total}, 0, 0, 0, 0, 0, ${total}, ${by})`;
      };
      await quote(lalitas, lalita, 342_000, 6 * DAY, -2 * DAY);
      await quote(oms, om, 198_000, 7 * HOUR, -8 * DAY);
      await quote(rekhas, rekha, 274_500, 8 * HOUR, -8 * DAY);
      await quote(kailashs, kailash, 268_000, 3 * DAY, -9 * DAY);

      const order = async (
        who: Customer,
        total: number,
        confirmed: number | Date | null,
        o: { lead?: string; held?: number } = {},
      ): Promise<string> => {
        papers += 1;
        const order = next();
        const when = confirmed === null || confirmed instanceof Date ? confirmed : t(confirmed);
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                                           site_id, tier_id, place_of_supply_state, supply_kind, state,
                                           confirmed_at, confirmed_by, credit_held_at, credit_hold_reason,
                                           credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off,
                                           grand_total, created_at, created_by)
          values (${order}, ${E}, ${`HM/SO/${String(100 + papers)}`}, ${fy}, ${o.lead === undefined ? null : next()},
                  ${o.lead ?? null}, ${who.account}, ${who.type}, ${who.type === 'farm' ? who.site : null},
                  ${tierId('retail')}, '08', 'intra', ${when === null ? 'draft' : 'confirmed'}, ${when},
                  ${when === null ? null : by}, ${o.held === undefined ? null : t(o.held)},
                  ${o.held === undefined ? null : 'credit_limit_exceeded'},
                  ${o.held === undefined ? null : tx.json({})}, ${total}, 0, 0, 0, 0, 0, ${total},
                  ${when ?? t(o.held ?? 0)}, ${by})`;
        return order;
      };
      const payment = async (order: string, amount: number, due: number) => {
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount,
                                                 due_rule, state, due_on, created_by)
          values (${next()}, ${E}, ${order}, 1, 'part_1', 'Second payment', ${amount}, 0, 'on_confirmation',
                  'due', ${day(due)}, ${by})`;
      };
      const rameshOrder = await order(ramesh, 231_000, -20 * DAY, { lead: rameshs });
      await payment(rameshOrder, 115_500, -5);
      await target(p.converter, 'orders', 'month', 14);
      await target(p.converter, 'kw', 'month', 70);

      // The company: dealers, orders of this month and the last, money past its date, a held order.
      const balaji = await customer('Balaji Traders', 'Sanganer', 'dealer');
      const shree = await customer('Shree Traders', 'Dausa', 'dealer');
      const jain = await customer('Jain Agencies', 'Kotputli', 'dealer');
      await order(shree, 240_000, null, { held: -2 * DAY });
      const monthDay = Number(day(0).slice(8));
      const lastMonth = new Date(
        Date.UTC(Number(day(0).slice(0, 4)), Number(day(0).slice(5, 7)) - 2, 1),
      );
      for (const [k, total] of [184_000, 96_500, 312_000, 145_000, 228_000].entries()) {
        // Within this month, whatever its day; and on fixed days of the last month.
        await order(k % 2 === 0 ? balaji : jain, total, -Math.min(k * 3, monthDay - 1) * DAY);
        await order(
          jain,
          Math.round(total * 0.8),
          new Date(lastMonth.getTime() + (2 + k * 5) * DAY + 6 * HOUR),
        );
      }
      await payment(await order(balaji, 110_000, -80 * DAY), 110_000, -42);
      await payment(await order(jain, 60_000, -120 * DAY), 60_000, -71);

      const project = async (
        who: Customer,
        changed: number,
        step: string,
        doneAt: number,
      ): Promise<string> => {
        papers += 1;
        const project = next();
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                       scheme, flow, state, state_changed_at, owner_id, created_at, created_by)
          values (${project}, ${E}, ${`HM/PRJ/${String(100 + papers)}`}, ${fy}, ${next()}, ${who.account},
                  ${who.site}, 'farmer_pumps', 'none', 'standard', 'active', ${t(changed)}, ${p.manager},
                  ${t(changed)}, ${by})`;
        for (const [k, key] of ['survey', step].entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
            values (${next()}, ${E}, ${project}, ${k + 1}, ${key}, ${k === 0 ? 'done' : 'open'},
                    ${k === 0 ? t(doneAt) : null}, ${k === 0 ? by : null})`;
        }
        return project;
      };
      await project(secondOther, -30 * DAY, 'installation', -13 * DAY);
      await project(second, -26 * DAY, 'installation', -11 * DAY);
      const today = await project(third, -6 * DAY, 'installation', -2 * DAY);
      const visit = async (projectId: string, from: number, hours: number, state: string) => {
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                                             state, proposed_by, confirmed_at, confirmed_by, done_at, done_by, created_by)
          values (${next()}, ${E}, ${projectId},
                  (select id from project_milestones where project_id = ${projectId} and state = 'open' limit 1),
                  ${p.manager}, ${t(from)}, ${t(from + hours * HOUR)}, ${state}, ${by}, ${t(from - DAY)}, ${by},
                  ${state === 'done' ? t(from + hours * HOUR) : null}, ${state === 'done' ? by : null}, ${by})`;
      };
      await visit(today, -90 * MINUTE, 1, 'done');
      await visit(today, 0, 2, 'confirmed');
      await visit(today, 3 * HOUR, 1.5, 'confirmed');

      const [numbers] = await tx<{ n: number }[]>`
        select coalesce(max(dispatch_no), 0)::int as n from dispatches where entity_id = ${E}`;
      let dispatchNo = numbers?.n ?? 0;
      const dispatch = async (state: string, changed: number, value: number, bill = false) => {
        dispatchNo += 1;
        const dispatch = next();
        const left = state === 'in_transit' ? t(changed) : null;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                                         state_changed_at, consignment_value, departed_at, created_at, created_by)
          values (${dispatch}, ${E}, ${dispatchNo}, 'delivery', ${rameshOrder}, ${hub.id}, ${state},
                  ${t(changed)}, ${value}, ${left}, ${t(changed)}, ${by})`;
        if (bill) {
          await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until,
                                           linked_ref_type, linked_ref, recorded_by)
            values (${next()}, ${E}, ${dispatch}, ${`29100000${String(7000 + dispatchNo)}`}, ${t(changed)},
                    ${t(changed + DAY)}, 'challan', 'HM', ${by})`;
        }
      };
      await dispatch('in_transit', -55 * MINUTE, 18_000);
      await dispatch('ready', -50 * MINUTE, 612_500);
      await dispatch('ready', -20 * MINUTE, 96_000, true);

      const vendor = next();
      await tx`insert into vendors (id, name, created_by) values (${vendor}, 'Sambhar Cables', ${by})`;
      const purchase = async (state: string, made: number, amount: number, expected?: string) => {
        papers += 1;
        const [po, line] = [next(), next()];
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                              drafted_by, approved_by, approved_at, vendor_state_code,
                                              place_of_supply_state_code, expected_at, created_at, created_by)
          values (${po}, ${E}, ${`HM/PO/${String(100 + papers)}`}, ${vendor}, ${hub.id}, ${state}, 'manual',
                  ${p.lead}, ${state === 'approved' ? by : null}, ${state === 'approved' ? t(made) : null}, '08',
                  '08', ${expected ?? null}, ${t(made)}, ${by})`;
        await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn,
                                       tax_rate_id, tax_rate_pct, created_by)
          values (${line}, ${po}, ${E}, 1, ${item.id}, 10, 'metre', 1, ${item.hsn}, ${id(0xfff2)}, 18, ${by})`;
        await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
          values (${line}, ${E}, 1, ${amount}, ${by})`;
      };
      await purchase('approved', -20 * DAY, 48_000, day(-9));
      await purchase('draft', -2 * DAY, 900_000);

      // Two leads nobody owns, from this morning, and leads by stage for the bars.
      await lead(await customer('Nathu Lal', 'Chaksu'), null, -2 * HOUR, { team: null });
      await lead(await customer('Geeta Saini', 'Dudu'), null, -HOUR, { team: null });
      for (let k = 0; k < 9; k += 1) {
        await lead(third, p.third, -(10 + k) * DAY, { stage: k % 4, calledAt: -(9 + k) * DAY });
      }

      // Archived, so HR's own journeys photograph their lists of shifts and leave types without them.
      const [shift, leaveType] = [next(), next()];
      await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, archived_at, created_by)
        values (${shift}, ${E}, 'Home journey shift', '09:30', '18:00', 60, 15, '{}', ${t(0)}, ${by})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, archived_at, created_by)
        values (${leaveType}, ${E}, 'Home journey leave', 12, false, true, ${t(0)}, ${by})`;
      const leadEmployee = next();
      const employee = async (
        name: string,
        o: { user?: string; lead?: boolean; in?: boolean } = {},
      ) => {
        const employee = o.lead === true ? leadEmployee : next();
        await tx`insert into employees (id, entity_id, name, shift_id, user_id, manager_id, joined_on, active, created_by)
          values (${employee}, ${E}, ${name}, ${shift}, ${o.user ?? null},
                  ${o.lead === true ? null : leadEmployee}, ${day(-400)}, true, ${by})`;
        if (o.in !== false) {
          await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
                                                  distance_m, within_geofence, needs_review, selfie_file_id, created_by)
            values (${next()}, ${E}, ${employee}, 'office_in', ${t(-100 * MINUTE)}, 26.9, 75.8, 10, 5, true, false,
                    ${next()}, ${by})`;
        }
        return employee;
      };
      await employee(HOME_JOURNEY.people.lead, { user: p.lead, lead: true });
      await employee(HOME_JOURNEY.people.caller, { user: p.caller });
      await employee(HOME_JOURNEY.people.converter, { user: p.converter });
      const asks = await employee(HOME_JOURNEY.people.third, { user: p.third });
      await employee(HOME_JOURNEY.people.second, { user: p.second, in: false });
      await employee('Farida Bano', { in: false });
      const away = await employee('Vikram Rathore', { in: false });
      const leave = async (who: string, from: number, to: number, state: string) => {
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state,
                                             requested_by, decided_by, decided_at, created_at)
          values (${next()}, ${E}, ${who}, ${leaveType}, ${day(from)}, ${day(to)}, ${to - from + 1}, ${state}, ${by},
                  ${state === 'requested' ? null : by}, ${state === 'requested' ? null : t(-3 * DAY)},
                  ${t(state === 'requested' ? -2 * HOUR : -4 * DAY)})`;
      };
      await leave(away, -1, 1, 'approved');
      await leave(asks, 5, 6, 'requested');
      await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, created_by)
        values (${next()}, ${E}, ${asks}, 'submitted', 640, ${t(-DAY)}, ${by})`;

      await tx`insert into chief_briefings (id, entity_id, briefing_date, narrative, facts_json, agent_run_id, created_at, created_by)
        values (${next()}, ${E}, ${day(0)}, ${HOME_JOURNEY.briefing}, ${tx.json({})}, ${next()}, ${t(-3 * HOUR)}, ${by})
        on conflict (entity_id, briefing_date) do nothing`;

      // The converter for whom little waits: one callback this afternoon, one made, one quote unanswered.
      const bhanwar = await customer('Bhanwar Singh', 'Phulera');
      const quiet = await lead(bhanwar, p.quiet, -9 * DAY, { team: quietTeam, calledAt: -8 * DAY });
      await callback(quiet, bhanwar, p.quiet, -50 * MINUTE, true, quietTeam);
      await callback(quiet, bhanwar, p.quiet, 4.5 * HOUR, false, quietTeam);
      await quote(quiet, bhanwar, 154_000, 6 * DAY, -2 * DAY);

      // The caller one part of whose Home cannot be read: a chat with no message, made at a time no
      // clock knows. Home alone reads when a chat was made; the Messages page lists it as any other.
      const failing = await customer('Pema Ram', 'Bagru');
      const failings = await lead(failing, p.failing, -6 * DAY, { team: null, calledAt: -5 * DAY });
      await callback(failings, failing, p.failing, 3 * HOUR, false, null);
      await chat(failings, failing, null);
    }),
  );
  // Everybody has been in their team all along: it counts the work of the time they were in it.
  for (const { teamId, people } of teams) {
    for (const who of people) await writeTeamHistory(who, E, [{ teamId, from: LONG_AGO }]);
  }
  return at.toISOString();
}
