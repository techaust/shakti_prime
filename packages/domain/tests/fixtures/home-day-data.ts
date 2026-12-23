import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  createTestPrincipal,
  createTestTeam,
  inLetters,
  tierId,
} from '@shakti/db/testing';
import type { asMigrator as AsMigrator } from '@shakti/db/testing';

// The fixture of Home's day (docs/runs/phase7/vs-home.md): one company's leads, callbacks, chats,
// quotes, orders, payments, projects, visits, dispatches, purchase orders, a price list and people,
// written as the table owner around one Wednesday at 11:00 in India of a year no other run uses, so
// a read of that day, week or month counts these rows alone. The kinds that count every open record
// of the company are read before and after. Every row goes again with `removeHomeDay()`; every value
// is synthetic, never a client's.

type Tx = Parameters<Parameters<Parameters<typeof AsMigrator>[0]>[0]['begin']>[1] extends (
  tx: infer T,
) => unknown
  ? T
  : never;

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const FARMER = '01990000-0000-7000-8000-000000000401';

const pad = (n: number) => String(n).padStart(2, '0');

/** A Wednesday between the 16th and the 22nd of March, 11:00 in India, in a year of its own. */
export function homeDayClock(year = 2100 + Math.floor(Math.random() * 100)): Date {
  for (let day = 16; day <= 22; day += 1) {
    const at = new Date(`${String(year)}-03-${pad(day)}T11:00:00+05:30`);
    if (at.getUTCDay() === 3) return at;
  }
  throw new Error('no Wednesday in a week');
}

type Named<K extends string> = Record<K, string>;
const named = <K extends string>(...keys: K[]) =>
  Object.fromEntries(keys.map((k) => [k, newId()])) as Named<K>;

export type HomeDayData = Awaited<ReturnType<typeof seedHomeDay>>;

/**
 * The fixture of one company. `shared` is a person who works in both companies the suite makes, with
 * the role they hold in this one; `limitMinutes` is not set here: the pipelines are the group's.
 */
export async function seedHomeDay(
  entityId: number,
  at: Date,
  shared: { id: string; role: StaffRoleKey },
) {
  const tag = inLetters(newId().slice(-8)).toUpperCase();
  const team = await createTestTeam(entityId, `home day team ${tag}`);
  const otherTeam = await createTestTeam(entityId, `home day other team ${tag}`);
  const person = (role: StaffRoleKey, teamId?: string, id = newId()) =>
    createTestPrincipal(role, [entityId], { id, ...(teamId === undefined ? {} : { teamId }) });
  const people = {
    executive: await person('executive'),
    general_manager: await person('general_manager'),
    sales_team_lead: await person('sales_team_lead', team),
    tele_caller_cc: await person('tele_caller_cc', team),
    tele_caller_lc: await person('tele_caller_lc', team),
    store_manager: await person('store_manager'),
    inventory_manager: await person('inventory_manager'),
    project_manager: await person('project_manager'),
    field_engineer: await person('field_engineer'),
    accounts: await person('accounts'),
    hr_admin: await person('hr_admin'),
  } satisfies Record<StaffRoleKey, Principal>;
  const otherCaller = await person('tele_caller_cc', otherTeam);
  const otherEngineer = await person('field_engineer');
  /** The person of both companies, as they act in this one. */
  const both = await person(
    shared.role,
    ['sales_team_lead', 'tele_caller_cc', 'tele_caller_lc'].includes(shared.role)
      ? team
      : undefined,
    shared.id,
  );
  const d = {
    entityId,
    tag,
    at,
    team,
    otherTeam,
    people,
    otherCaller,
    otherEngineer,
    both,
    accounts: named('farmer', 'dealer', 'dealerFine'),
    site: newId(),
    leads: named(
      'lateToday',
      'dueLater',
      'dueTomorrow',
      'lateDays',
      'calledToday',
      'bothOwn',
      'noOwner',
      'noOwnerTeam',
      'firstLate',
      'firstLateOther',
      'firstInTime',
      'handedOver',
      'handedCalled',
      'lockPassed',
      'archived',
      'inTimeThisWeek',
      'inTimeLastWeek',
      'lateLastWeek',
      'afterDayLastWeek',
    ),
    threads: named('callers', 'converters', 'answered'),
    quotes: named(
      'today',
      'draftToday',
      'unanswered',
      'ranOut',
      'accepted',
      'callersToday',
      'boths',
    ),
    orders: named(
      'payLate',
      'payLateDealer',
      'payLater',
      'held',
      'heldNoLimit',
      'cancelledHeld',
      'lastWeek',
      'lastWeekAfter',
      'lastMonthLater',
    ),
    projects: named('late', 'visitToday', 'onHold', 'fresh', 'stepDone'),
    visits: named(
      'done',
      'toCome',
      'missed',
      'proposed',
      'cancelled',
      'crewTomorrow',
      'otherTomorrow',
      'doneLastWeek',
      'doneLastWeekAfter',
    ),
    crew: newId(),
    hub: newId(),
    otherHub: newId(),
    dispatches: named(
      'left',
      'arrived',
      'arrivedFromYesterday',
      'noEway',
      'transferNoEway',
      'collect',
      'withEway',
      'draft',
      'lastWeek',
      'lastWeekAfter',
    ),
    vendor: newId(),
    item: newId(),
    claims: named('team', 'others', 'checked', 'own', 'draft'),
    leaveType: newId(),
    leaves: named('asked', 'own', 'approved'),
    purchaseOrders: named('overdue', 'expected', 'small', 'large', 'reorder', 'approved'),
    priceLists: named('draft', 'archived'),
    shifts: named('day', 'late', 'wednesdayOff'),
    employees: named(
      'lead',
      'atWork',
      'goneHome',
      'onLeave',
      'notIn',
      'askedForLeave',
      'noShift',
      'startsLater',
      'dayOff',
      'hasLeft',
    ),
  };
  await asMigrator((m) => m.begin((tx) => insertAll(tx, d)));
  return d;
}

async function insertAll(
  tx: Tx,
  d: Omit<HomeDayData, 'both'> & { both: Principal },
): Promise<void> {
  const { entityId: E, at, people: p, leads: l, accounts: a } = d;
  const by = p.executive.id;
  const t = (ms: number) => new Date(at.getTime() + ms);
  const year = at.getUTCFullYear();
  const fy = `${String(year - 1)}-${pad(year % 100)}`;
  const day = (offset: number) => new Date(at.getTime() + offset * DAY).toISOString().slice(0, 10);
  await tx`set local session_replication_role = replica`;

  await tx`insert into accounts (id, type, name, created_by) values
    (${a.farmer}, 'farm', ${`Home farmer ${d.tag}`}, ${by}),
    (${a.dealer}, 'dealer', ${`Home dealer ${d.tag}`}, ${by}),
    (${a.dealerFine}, 'dealer', ${`Home dealer without a limit ${d.tag}`}, ${by})`;
  await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by) values
    (${newId()}, ${a.farmer}, ${E}, null, ${by}),
    (${newId()}, ${a.dealer}, ${E}, ${p.accounts.id}, ${by}),
    (${newId()}, ${a.dealerFine}, ${E}, ${p.accounts.id}, ${by})`;
  await tx`insert into customer_sites (id, account_id, type, village, created_by)
    values (${d.site}, ${a.farmer}, 'borewell', ${`Village ${d.tag}`}, ${by})`;

  const [stage] = await tx<{ id: string }[]>`
    select id from pipeline_stages where pipeline_id = ${FARMER} and kind = 'open'
     order by position limit 1`;
  const lead = async (
    id: string,
    owner: string | null,
    created: number,
    o: { team?: string | null; lockedUntil?: number; archived?: boolean } = {},
  ) => {
    await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id,
                                        team_id, state, locked_until, archived_at, created_at, updated_at, created_by)
      values (${id}, ${E}, ${a.farmer}, ${d.site}, ${FARMER}, ${stage?.id ?? ''}, ${owner},
              ${o.team === undefined ? d.team : o.team}, 'open',
              ${o.lockedUntil === undefined ? null : t(o.lockedUntil)},
              ${o.archived === true ? t(0) : null}, ${t(created)}, ${t(created)}, ${by})`;
  };
  const cc = p.tele_caller_cc.id;
  const lc = p.tele_caller_lc.id;
  await lead(l.lateToday, cc, -30 * HOUR);
  await lead(l.dueLater, cc, -30 * HOUR);
  await lead(l.dueTomorrow, cc, -30 * HOUR);
  await lead(l.lateDays, cc, -30 * DAY);
  await lead(l.calledToday, cc, -30 * DAY);
  await lead(l.archived, cc, -30 * DAY, { archived: true });
  await lead(l.bothOwn, d.both.id, -30 * DAY, { team: d.both.teamId ?? null });
  await lead(l.noOwner, null, -4 * HOUR, { team: null });
  await lead(l.noOwnerTeam, null, -3 * HOUR);
  await lead(l.firstLate, cc, -2 * HOUR);
  await lead(l.firstLateOther, d.otherCaller.id, -5 * HOUR, { team: d.otherTeam });
  await lead(l.firstInTime, cc, -30 * MINUTE);
  await lead(l.handedOver, lc, -31 * DAY, { lockedUntil: 10 * HOUR });
  await lead(l.handedCalled, lc, -31 * DAY, { lockedUntil: 12 * HOUR });
  await lead(l.lockPassed, lc, -31 * DAY, { lockedUntil: -HOUR });
  // The leads of the week's figure: this Monday, last Tuesday (twice) and last Friday.
  await lead(l.inTimeThisWeek, cc, -2 * DAY);
  await lead(l.inTimeLastWeek, cc, -8 * DAY);
  await lead(l.lateLastWeek, cc, -8 * DAY);
  await lead(l.afterDayLastWeek, cc, -5 * DAY);

  const [outcome] = await tx<{ id: string }[]>`
    select id from call_dispositions where entity_id is null and segment is null
       and archived_at is null order by position limit 1`;
  const call = async (leadId: string, caller: string, when: number) => {
    await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                disposition_id, attempt_no, started_at)
      values (${newId()}, ${E}, ${leadId}, ${caller}, 'outbound', 'manual', ${outcome?.id ?? ''}, 1, ${t(when)})`;
  };
  await call(l.lateToday, cc, -26 * HOUR);
  await call(l.dueLater, cc, -26 * HOUR);
  await call(l.dueTomorrow, cc, -26 * HOUR);
  await call(l.lateDays, cc, -29 * DAY);
  await call(l.calledToday, cc, -29 * DAY);
  await call(l.bothOwn, d.both.id, -29 * DAY);
  await call(l.handedOver, cc, -30 * DAY);
  await call(l.handedCalled, cc, -30 * DAY);
  await call(l.handedCalled, lc, -2 * HOUR);
  await call(l.lockPassed, cc, -30 * DAY);
  await call(l.inTimeThisWeek, cc, -2 * DAY + 10 * MINUTE);
  await call(l.inTimeLastWeek, cc, -8 * DAY + 10 * MINUTE);
  await call(l.lateLastWeek, cc, -8 * DAY + 3 * HOUR);
  await call(l.afterDayLastWeek, cc, -5 * DAY + 10 * MINUTE);

  const task = async (leadId: string, who: string, due: number, o: { done?: boolean } = {}) => {
    await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                                due_at, state, done_at, created_by)
      values (${newId()}, ${E}, ${leadId}, ${a.farmer}, ${who}, ${who === d.both.id ? (d.both.teamId ?? null) : d.team},
              'callback', ${t(due)}, ${o.done === true ? 'done' : 'open'}, ${o.done === true ? t(due) : null}, ${by})`;
  };
  await task(l.lateToday, cc, -HOUR);
  await task(l.dueLater, cc, 2 * HOUR);
  await task(l.dueTomorrow, cc, DAY);
  await task(l.lateDays, cc, -3 * DAY);
  await task(l.calledToday, cc, -2 * HOUR, { done: true });
  await task(l.archived, cc, -HOUR);
  await task(l.bothOwn, d.both.id, 3 * HOUR);
  await task(l.handedCalled, lc, 4 * HOUR);

  const thread = async (id: string, leadId: string, waiting: boolean, inbound: number) => {
    await tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id, needs_reply,
                                           last_inbound_at, created_by)
      values (${id}, ${E}, ${newId()}, ${a.farmer}, ${leadId}, ${waiting}, ${t(inbound)}, ${by})`;
  };
  await thread(d.threads.callers, l.dueLater, true, -25 * MINUTE);
  await thread(d.threads.converters, l.handedOver, true, -50 * MINUTE);
  await thread(d.threads.answered, l.lateDays, false, -HOUR);

  const quote = async (
    id: string,
    leadId: string,
    state: string,
    validUntil: number,
    sentAt: number | null,
  ) => {
    await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                                 accepted_via, sent_at, subtotal, cgst, sgst, igst, tax_total, round_off,
                                 grand_total, created_by)
      values (${id}, ${E}, ${`HD/${id}`}, ${fy}, ${leadId}, ${a.farmer}, ${d.site}, ${tierId('retail')}, ${newId()},
              'none', '08', 'intra', ${t(validUntil)}, ${state}, ${state === 'accepted' ? 'whatsapp_reply' : null},
              ${sentAt === null ? null : t(sentAt)}, 342000, 0, 0, 0, 0, 0, 342000, ${by})`;
  };
  const q = d.quotes;
  await quote(q.today, l.handedOver, 'sent', 5 * HOUR, -8 * DAY);
  await quote(q.draftToday, l.handedCalled, 'draft', 6 * HOUR, null);
  await quote(q.unanswered, l.handedCalled, 'sent', 5 * DAY, -9 * DAY);
  await quote(q.ranOut, l.lockPassed, 'sent', -HOUR, -16 * DAY);
  await quote(q.accepted, l.lockPassed, 'accepted', 5 * HOUR, -2 * DAY);
  await quote(q.callersToday, l.lateToday, 'sent', 5 * HOUR, -2 * DAY);
  await quote(q.boths, l.bothOwn, 'sent', 7 * HOUR, -2 * DAY);

  const order = async (
    id: string,
    who: { account: string; type: 'farm' | 'dealer'; lead?: string },
    o: { state: string; confirmed?: number; total: string; held?: number; reason?: string },
  ) => {
    const confirmed = o.confirmed === undefined ? null : t(o.confirmed);
    await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                                       site_id, tier_id, place_of_supply_state, supply_kind, state, cancel_reason,
                                       confirmed_at, confirmed_by, credit_held_at, credit_hold_reason,
                                       credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off,
                                       grand_total, created_by)
      values (${id}, ${E}, ${`HD/${id}`}, ${fy}, ${who.lead === undefined ? null : newId()}, ${who.lead ?? null},
              ${who.account}, ${who.type}, ${who.type === 'farm' ? d.site : null}, ${tierId('retail')}, '08',
              'intra', ${o.state}, ${o.state === 'cancelled' ? 'Home day test' : null}, ${confirmed},
              ${confirmed === null ? null : by}, ${o.held === undefined ? null : t(o.held)},
              ${o.held === undefined ? null : (o.reason ?? 'credit_limit_exceeded')},
              ${o.held === undefined ? null : tx.json({})}, ${o.total}, 0, 0, 0, 0, 0, ${o.total}, ${by})`;
  };
  const farmer = { account: a.farmer, type: 'farm' as const };
  const dealer = { account: a.dealer, type: 'dealer' as const };
  const o = d.orders;
  await order(
    o.payLate,
    { ...farmer, lead: l.handedOver },
    { state: 'confirmed', confirmed: -DAY, total: '231000.50' },
  );
  await order(o.payLateDealer, dealer, {
    state: 'confirmed',
    confirmed: -50 * DAY,
    total: '60000.00',
  });
  await order(
    o.payLater,
    { ...farmer, lead: l.handedCalled },
    { state: 'confirmed', confirmed: -HOUR, total: '1000.25' },
  );
  await order(o.held, dealer, { state: 'draft', total: '24000.00', held: -2 * DAY });
  await order(
    o.heldNoLimit,
    { account: a.dealerFine, type: 'dealer' },
    { state: 'draft', total: '5000.00', held: -DAY, reason: 'credit_limit_missing' },
  );
  await order(o.cancelledHeld, dealer, { state: 'cancelled', total: '9000.00', held: -3 * DAY });
  await order(
    o.lastWeek,
    { ...farmer, lead: l.inTimeLastWeek },
    { state: 'dispatched', confirmed: -8 * DAY, total: '500.00' },
  );
  await order(
    o.lastWeekAfter,
    { ...farmer, lead: l.lateLastWeek },
    { state: 'confirmed', confirmed: -5 * DAY, total: '700.00' },
  );
  // The last days of February, after the day of the month the clock stands at.
  await order(
    o.lastMonthLater,
    { ...farmer, lead: l.afterDayLastWeek },
    {
      state: 'confirmed',
      confirmed: new Date(`${String(year)}-02-27T10:00:00+05:30`).getTime() - at.getTime(),
      total: '900.00',
    },
  );
  const payment = async (
    orderId: string,
    seq: number,
    amount: string,
    paid: string,
    dueOn: string,
    state: string,
  ) => {
    await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount,
                                             due_rule, state, due_on, created_by)
      values (${newId()}, ${E}, ${orderId}, ${seq}, ${`part_${String(seq)}`}, 'Home day part', ${amount}, ${paid},
              'on_confirmation', ${state}, ${dueOn}, ${by})`;
  };
  await payment(o.payLate, 1, '115500.50', '500.25', day(-5), 'part_paid');
  await payment(o.payLate, 2, '115500.00', '0', day(3), 'due');
  await payment(o.payLateDealer, 1, '60000.00', '0', day(-40), 'due');
  await payment(o.payLater, 1, '1000.25', '0', day(0), 'due');
  await payment(o.lastWeek, 1, '500.00', '500.00', day(-8), 'paid');
  await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
    values (${newId()}, ${E}, ${a.dealer}, 50000.00, 30, ${by})`;
  await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
    values (${newId()}, ${E}, ${a.dealer}, 40000.00, ${day(0)}, ${by})`;

  const project = async (
    id: string,
    state: string,
    changed: number,
    steps: { key: string; doneAt?: number }[],
  ) => {
    await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                   scheme, flow, state, state_changed_at, owner_id, hold_reason, created_at, created_by)
      values (${id}, ${E}, ${`HD/${id}`}, ${fy}, ${newId()}, ${a.farmer}, ${d.site}, 'farmer_pumps', 'none',
              'standard', ${state}, ${t(changed)}, ${p.project_manager.id},
              ${state === 'on_hold' ? 'Home day test' : null}, ${t(changed)}, ${by})`;
    for (const [i, s] of steps.entries()) {
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
        values (${newId()}, ${E}, ${id}, ${i + 1}, ${s.key}, ${s.doneAt === undefined ? 'open' : 'done'},
                ${s.doneAt === undefined ? null : t(s.doneAt)}, ${s.doneAt === undefined ? null : by})`;
    }
  };
  const w = d.projects;
  // Its survey was done 10 days ago, so the installation has waited 10 days: 3 past the 7.
  await project(w.late, 'active', -20 * DAY, [
    { key: 'survey', doneAt: -10 * DAY },
    { key: 'installation' },
  ]);
  await project(w.visitToday, 'active', -20 * DAY, [{ key: 'installation' }]);
  await project(w.onHold, 'on_hold', -20 * DAY, [{ key: 'survey' }]);
  await project(w.fresh, 'active', -3 * DAY, [{ key: 'survey' }]);
  await project(w.stepDone, 'active', -20 * DAY, [
    { key: 'survey', doneAt: -2 * DAY },
    { key: 'installation' },
  ]);

  await tx`insert into crews (id, entity_id, name, lead_id, created_by)
    values (${d.crew}, ${E}, ${`Home crew ${d.tag}`}, ${d.otherEngineer.id}, ${by})`;
  await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by) values
    (${newId()}, ${E}, ${d.crew}, ${p.field_engineer.id}, ${by}),
    (${newId()}, ${E}, ${d.crew}, ${d.otherEngineer.id}, ${by})`;
  const visit = async (
    id: string,
    projectId: string,
    who: { engineer?: string; crew?: string },
    from: number,
    hours: number,
    state: string,
  ) => {
    const held = state === 'confirmed' || state === 'done';
    await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id, starts_at,
                                         ends_at, state, proposed_by, confirmed_at, confirmed_by, done_at, done_by,
                                         cancel_reason, created_by)
      values (${id}, ${E}, ${projectId},
              (select id from project_milestones where project_id = ${projectId} and state = 'open'
                order by position limit 1),
              ${who.engineer ?? null}, ${who.crew ?? null}, ${t(from)}, ${t(from + hours * HOUR)}, ${state}, ${by},
              ${held ? t(from - DAY) : null}, ${held ? by : null}, ${state === 'done' ? t(from + hours * HOUR) : null},
              ${state === 'done' ? by : null}, ${state === 'cancelled' ? 'Home day test' : null}, ${by})`;
  };
  // Confirming a visit puts the people on it on the project, which lets them read its customer.
  for (const projectId of [w.fresh, w.visitToday, w.stepDone]) {
    await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by) values
      (${newId()}, ${E}, ${projectId}, ${p.field_engineer.id}, ${by}),
      (${newId()}, ${E}, ${projectId}, ${d.otherEngineer.id}, ${by})`;
  }
  const mine = { engineer: p.field_engineer.id };
  const v = d.visits;
  await visit(v.done, w.fresh, mine, -90 * MINUTE, 1, 'done');
  await visit(v.toCome, w.visitToday, mine, HOUR, 2, 'confirmed');
  await visit(v.missed, w.stepDone, { engineer: d.otherEngineer.id }, -3 * HOUR, 1, 'confirmed');
  await visit(v.proposed, w.late, mine, 3 * HOUR, 1, 'proposed');
  await visit(v.cancelled, w.late, mine, 4 * HOUR, 1, 'cancelled');
  await visit(v.crewTomorrow, w.stepDone, { crew: d.crew }, DAY, 2, 'confirmed');
  await visit(v.otherTomorrow, w.fresh, { engineer: d.otherEngineer.id }, DAY, 1, 'confirmed');
  await visit(v.doneLastWeek, w.fresh, mine, -9 * DAY, 1, 'done');
  await visit(v.doneLastWeekAfter, w.fresh, mine, -5 * DAY, 1, 'done');

  await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
    (${d.hub}, ${`HD${d.tag}`}, ${`Home day hub ${d.tag}`}, 'godown', '08', '302001', ${by}),
    (${d.otherHub}, ${`HE${d.tag}`}, ${`Home day other hub ${d.tag}`}, 'godown', '08', '302002', ${by})`;
  const [numbers] = await tx<{ n: number }[]>`
    select coalesce(max(dispatch_no), 0)::int as n from dispatches where entity_id = ${E}`;
  let no = numbers?.n ?? 0;
  const dispatch = async (
    id: string,
    kind: 'delivery' | 'collect' | 'transfer',
    state: string,
    changed: number,
    o2: { value?: string; departed?: number; delivered?: number } = {},
  ) => {
    no += 1;
    await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                     to_warehouse_id, state, state_changed_at, consignment_value, departed_at,
                                     delivered_at, arrival_photo_file_id, created_at, created_by)
      values (${id}, ${E}, ${no}, ${kind}, ${kind === 'transfer' ? null : o.payLate}, ${d.hub},
              ${kind === 'transfer' ? d.otherHub : null}, ${state}, ${t(changed)}, ${o2.value ?? null},
              ${o2.departed === undefined ? null : t(o2.departed)},
              ${o2.delivered === undefined ? null : t(o2.delivered)},
              ${o2.delivered === undefined ? null : newId()}, ${t(changed)}, ${by})`;
  };
  const g = d.dispatches;
  const small = '1000.00';
  await dispatch(g.left, 'delivery', 'in_transit', -HOUR, { value: small, departed: -HOUR });
  await dispatch(g.arrived, 'delivery', 'delivered', -HOUR, {
    value: small,
    departed: -4 * HOUR,
    delivered: -HOUR,
  });
  await dispatch(g.arrivedFromYesterday, 'delivery', 'delivered', -2 * HOUR, {
    value: small,
    departed: -DAY,
    delivered: -2 * HOUR,
  });
  await dispatch(g.noEway, 'delivery', 'ready', -50 * MINUTE, { value: '612500.00' });
  // A transfer worth more than the threshold: its value is a cost, which no read answers.
  await dispatch(g.transferNoEway, 'transfer', 'ready', -40 * MINUTE);
  await tx`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
    values (${g.transferNoEway}, ${E}, 777777.77)`;
  await dispatch(g.collect, 'collect', 'ready', -DAY, { value: small });
  await dispatch(g.withEway, 'delivery', 'ready', -30 * MINUTE, { value: '300000.00' });
  await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, linked_ref_type,
                                   linked_ref, recorded_by)
    values (${newId()}, ${E}, ${g.withEway}, '291000000001', ${t(-HOUR)}, ${t(DAY)}, 'challan', 'HD', ${by})`;
  await dispatch(g.draft, 'delivery', 'draft', -HOUR);
  await dispatch(g.lastWeek, 'delivery', 'delivered', -8 * DAY, {
    value: small,
    departed: -9 * DAY,
    delivered: -8 * DAY,
  });
  await dispatch(g.lastWeekAfter, 'delivery', 'delivered', -5 * DAY, {
    value: small,
    departed: -5 * DAY,
    delivered: -5 * DAY,
  });

  await tx`insert into vendors (id, name, created_by) values (${d.vendor}, ${`Home vendor ${d.tag}`}, ${by})`;
  await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
    values (${d.item}, ${`HD-${d.tag}`}, ${`Home day pipe ${d.tag}`}, 'pipe', '3917', 'metre', false)`;
  const purchase = async (
    id: string,
    state: string,
    source: string,
    amount: string,
    made: number,
  ) => {
    const drafted = source === 'reorder' ? by : p.inventory_manager.id;
    await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                          drafted_by, approved_by, approved_at, vendor_state_code,
                                          place_of_supply_state_code, created_at, created_by)
      values (${id}, ${E}, ${`HD/${id}`}, ${d.vendor}, ${d.hub}, ${state}, ${source}, ${drafted},
              ${state === 'approved' ? by : null}, ${state === 'approved' ? t(made) : null}, '08', '08', ${t(made)},
              ${by})`;
    const line = newId();
    await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn,
                                   tax_rate_id, tax_rate_pct, created_by)
      values (${line}, ${id}, ${E}, 1, ${d.item}, 10, 'metre', 1, '3917', ${newId()}, 18, ${by})`;
    await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
      values (${line}, ${E}, 1, ${amount}, ${by})`;
  };
  await purchase(d.purchaseOrders.small, 'draft', 'manual', '1000.00', -3 * DAY);
  await purchase(d.purchaseOrders.large, 'draft', 'manual', '900000.00', -2 * DAY);
  await purchase(d.purchaseOrders.reorder, 'draft', 'reorder', '1000.00', -DAY);
  await purchase(d.purchaseOrders.approved, 'approved', 'manual', '1000.00', -DAY);
  // Expected 9 days ago is late by the workshop's 7 days; 7 days ago is not yet.
  await purchase(d.purchaseOrders.overdue, 'approved', 'manual', '1000.00', -20 * DAY);
  await purchase(d.purchaseOrders.expected, 'approved', 'manual', '1000.00', -20 * DAY);
  await tx`update purchase_orders set expected_at = ${day(-9)} where id = ${d.purchaseOrders.overdue}`;
  await tx`update purchase_orders set expected_at = ${day(-7)} where id = ${d.purchaseOrders.expected}`;

  const version = 1_000_000 + Math.floor(Math.random() * 1_000_000);
  await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at, created_by) values
    (${d.priceLists.draft}, ${tierId('retail')}, ${E}, ${version}, ${day(5)}, null, ${by}),
    (${d.priceLists.archived}, ${tierId('retail')}, ${E}, ${version + 1}, ${day(5)}, ${t(0)}, ${by})`;

  await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, created_by)
    values (${d.shifts.day}, ${E}, ${`Day ${d.tag}`}, '09:30', '18:00', 60, 15, '{7}', ${by}),
           (${d.shifts.late}, ${E}, ${`Late ${d.tag}`}, '14:00', '22:00', 60, 15, '{7}', ${by}),
           (${d.shifts.wednesdayOff}, ${E}, ${`Weekend ${d.tag}`}, '09:30', '18:00', 60, 15, '{3}', ${by})`;
  const employee = async (id: string, name: string, shift: string | null, left = false) => {
    await tx`insert into employees (id, entity_id, name, shift_id, joined_on, active, left_on, created_by)
      values (${id}, ${E}, ${`Home ${name} ${d.tag}`}, ${shift}, ${day(-400)}, ${!left}, ${left ? day(-1) : null}, ${by})`;
  };
  const m = d.employees;
  await employee(m.atWork, 'at work', d.shifts.day);
  await employee(m.goneHome, 'gone home', d.shifts.day);
  await employee(m.onLeave, 'on leave', d.shifts.day);
  await employee(m.notIn, 'not in', d.shifts.day);
  await employee(m.askedForLeave, 'asked for leave', d.shifts.day);
  await employee(m.noShift, 'no shift', null);
  await employee(m.startsLater, 'starts later', d.shifts.late);
  await employee(m.dayOff, 'day off', d.shifts.wednesdayOff);
  await employee(m.hasLeft, 'has left', d.shifts.day, true);
  const check = async (id: string, type: string, when: number) => {
    await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
                                            distance_m, within_geofence, needs_review, selfie_file_id, created_by)
      values (${newId()}, ${E}, ${id}, ${type}, ${t(when)}, 26.9, 75.8, 10, 5, true, false, ${newId()}, ${by})`;
  };
  await check(m.atWork, 'office_in', -100 * MINUTE);
  await check(m.goneHome, 'office_in', -100 * MINUTE);
  await check(m.goneHome, 'office_out', -10 * MINUTE);
  await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
    values (${d.leaveType}, ${E}, ${`Home leave ${d.tag}`}, 12, false, true, ${by})`;
  const leave = async (request: string, id: string, state: string) => {
    await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state,
                                         note, requested_by, decided_by, decided_at)
      values (${request}, ${E}, ${id}, ${d.leaveType}, ${day(-1)}, ${day(1)}, 3, ${state},
              'A private reason', ${by}, ${state === 'requested' ? null : by},
              ${state === 'requested' ? null : t(-DAY)})`;
  };
  await leave(d.leaves.approved, m.onLeave, 'approved');
  await leave(d.leaves.asked, m.askedForLeave, 'requested');
  // The team lead manages one of them and has a claim and a leave of their own.
  await employee(d.employees.lead, 'team lead', d.shifts.wednesdayOff);
  await tx`update employees set user_id = ${p.sales_team_lead.id} where id = ${d.employees.lead}`;
  await tx`update employees set manager_id = ${d.employees.lead} where id = ${m.askedForLeave}`;
  await leave(d.leaves.own, d.employees.lead, 'requested');
  const claim = async (id: string, who: string, state: string, when: number) => {
    const approved = state === 'manager_approved';
    await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                                         manager_approved_by, manager_approved_at, created_by)
      values (${id}, ${E}, ${who}, ${state}, '640.00', ${state === 'draft' ? null : t(when)},
              ${approved ? by : null}, ${approved ? t(when + HOUR) : null}, ${by})`;
  };
  await claim(d.claims.team, m.askedForLeave, 'submitted', -2 * DAY);
  await claim(d.claims.others, m.atWork, 'submitted', -DAY);
  await claim(d.claims.checked, m.atWork, 'manager_approved', -3 * DAY);
  await claim(d.claims.own, d.employees.lead, 'submitted', -DAY);
  await claim(d.claims.draft, m.askedForLeave, 'draft', 0);
}

/** Takes every row of the fixture away again, so no other suite's screen counts it. */
export async function removeHomeDay(d: HomeDayData): Promise<void> {
  const of = (rows: Record<string, string>) => Object.values(rows);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const people = of(d.employees);
      await tx`delete from expense_claims where id = any(${of(d.claims)}::uuid[])`;
      await tx`delete from leave_requests where employee_id = any(${people}::uuid[])`;
      await tx`delete from leave_types where id = ${d.leaveType}`;
      await tx`delete from attendance_events where employee_id = any(${people}::uuid[])`;
      await tx`delete from employees where id = any(${people}::uuid[])`;
      await tx`delete from shifts where id = any(${of(d.shifts)}::uuid[])`;
      await tx`delete from price_lists where id = any(${of(d.priceLists)}::uuid[])`;
      const pos = of(d.purchaseOrders);
      await tx`delete from po_line_rates where po_line_id in (select id from po_lines where po_id = any(${pos}::uuid[]))`;
      await tx`delete from po_lines where po_id = any(${pos}::uuid[])`;
      await tx`delete from purchase_orders where id = any(${pos}::uuid[])`;
      await tx`delete from items where id = ${d.item}`;
      await tx`delete from vendors where id = ${d.vendor}`;
      const goods = of(d.dispatches);
      await tx`delete from eway_bills where dispatch_id = any(${goods}::uuid[])`;
      await tx`delete from dispatch_costs where dispatch_id = any(${goods}::uuid[])`;
      await tx`delete from dispatches where id = any(${goods}::uuid[])`;
      await tx`delete from warehouses where id in (${d.hub}, ${d.otherHub})`;
      await tx`delete from schedule_slots where id = any(${of(d.visits)}::uuid[])`;
      await tx`delete from crew_members where crew_id = ${d.crew}`;
      await tx`delete from crews where id = ${d.crew}`;
      await tx`delete from project_assignments where project_id = any(${of(d.projects)}::uuid[])`;
      await tx`delete from project_milestones where project_id = any(${of(d.projects)}::uuid[])`;
      await tx`delete from projects where id = any(${of(d.projects)}::uuid[])`;
      await tx`delete from payment_milestones where sales_order_id = any(${of(d.orders)}::uuid[])`;
      await tx`delete from sales_orders where id = any(${of(d.orders)}::uuid[])`;
      await tx`delete from quotes where id = any(${of(d.quotes)}::uuid[])`;
      await tx`delete from whatsapp_threads where id = any(${of(d.threads)}::uuid[])`;
      const leads = of(d.leads);
      await tx`delete from tasks where opportunity_id = any(${leads}::uuid[])`;
      await tx`delete from calls where opportunity_id = any(${leads}::uuid[])`;
      await tx`delete from opportunities where id = any(${leads}::uuid[])`;
      const accounts = of(d.accounts);
      await tx`delete from dealer_terms where account_id = any(${accounts}::uuid[])`;
      await tx`delete from dealer_outstanding where account_id = any(${accounts}::uuid[])`;
      await tx`delete from customer_sites where id = ${d.site}`;
      await tx`delete from account_entities where account_id = any(${accounts}::uuid[])`;
      await tx`delete from accounts where id = any(${accounts}::uuid[])`;
    }),
  );
}
