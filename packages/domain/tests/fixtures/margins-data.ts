import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  createTestPrincipal,
  createTestUser,
  inLetters,
  principalFor,
  testPhoneEnding,
  testTag,
  tierId,
} from '@shakti/db/testing';

// RP1b's fixture (docs/runs/phase6/rp1b-margins.md point 9): job costs and incentive accruals as
// FN6's and HR3's writers leave them, written straight by the table owner with the writers'
// triggers set aside (FN6's and HR3's own suites prove the writers; this fixture only gives the
// reports rows to read). Everything sits in a year drawn per run that no other suite uses, so a
// report of its months reads this fixture's rows and nothing else. Every name and figure is
// synthetic, never a client's.
//
// Company 4, June: five jobs. J1 (farmer pumps, budget 8,000, material 9,000 and labour 1,000,
// invoiced 10,000 without GST, visited by two engineers); J2 (commercial projects, budget 5,000
// with an item that had no cost, material 4,000, nothing invoiced); J3 (a dealer's order, no
// budget, expenses 500, invoiced 2,000 less a 500 credit note); J4 (no business line, other costs
// 100); J5 (farmer pumps, budget 1,000, material 1,500, invoiced 3,000, one engineer). Company 1,
// June: one job. Company 4, February: `capJobs` jobs, one more than the variance keeps.
// Company 4, May: a closed month with three payees (one released, one waiting, a referral partner
// with a phone, waiting); March: a closed month with `capPayees` payees, one more than the
// statements keep.

export const MARGIN_ROLES = [
  'executive',
  'accounts',
  'hr_admin',
  'general_manager',
  'inventory_manager',
  'project_manager',
  'sales_team_lead',
  'tele_caller_lc',
] as const satisfies readonly StaffRoleKey[];
export type MarginRole = (typeof MARGIN_ROLES)[number];

export interface MarginsData {
  tag: string;
  year: number;
  /** The company of the reports, and a second one for the group's figures. */
  entityId: number;
  otherEntityId: number;
  people: Record<MarginRole, Principal>;
  /** The two field engineers; the first visited J1 and J5, the second J1 only. */
  engineers: [Principal, Principal];
  /** June of the year, as calendar dates. */
  june: { from: string; to: string };
  /** February: one more job than the variance keeps. */
  february: { from: string; to: string };
  capJobs: number;
  jobs: { j1: string; j2: string; j3: string; j4: string; j5: string; other: string };
  /** The closed months of the statements, `YYYY-MM`. */
  may: string;
  march: string;
  capPayees: number;
  payees: { released: string; waiting: string; partner: string };
  /** The partner's phone, which no statement or download may carry. */
  partnerPhone: string;
}

const lastDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate().toString().padStart(2, '0');

async function staff(roleKey: StaffRoleKey, entityIds: number[], name: string) {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey })),
    { name },
  );
  return createTestPrincipal(roleKey, entityIds, { id: user.id });
}

/**
 * A year no other suite uses, and in which neither company has an order or a closed month yet: the
 * suites never clean these tables, and two suites make this fixture, so a year drawn blind from
 * these 700 met another run's about once in 700 for each run before it.
 */
async function freeYear(companies: readonly number[]): Promise<number> {
  const taken = new Set(
    (
      await asMigrator(
        (m) => m<{ year: number }[]>`
          select left(fy, 4)::int as year from sales_orders where entity_id = any(${[...companies]})
          union
          select extract(year from month)::int from incentive_closes
           where entity_id = any(${[...companies]})`,
      )
    ).map((r) => r.year),
  );
  const free = Array.from({ length: 700 }, (_, n) => 2200 + n).filter((y) => !taken.has(y));
  const picked = free[Math.floor(Math.random() * free.length)];
  if (picked === undefined) throw new Error('no year is free: this suite needs a fresh database');
  return picked;
}

/** Makes the fixture; `capJobs` and `capPayees` are one past the reports' row caps. */
export async function seedMarginsData(caps: {
  jobs: number;
  payees: number;
}): Promise<MarginsData> {
  const tag = testTag(8);
  const E = 4;
  const F = 1;
  const year = await freeYear([E, F]);
  const people = {} as Record<MarginRole, Principal>;
  for (const role of MARGIN_ROLES) {
    people[role] =
      role === 'executive'
        ? await staff(role, [1, 2, 3, 4], `Margins ${role} ${tag}`)
        : await staff(role, [E], `Margins ${role} ${tag}`);
  }
  const engineers: [Principal, Principal] = [
    await staff('field_engineer', [E], `Margins engineer one ${tag}`),
    await staff('field_engineer', [E], `Margins engineer two ${tag}`),
  ];
  const by = people.executive.id;
  const june = { from: `${String(year)}-06-01`, to: `${String(year)}-06-30` };
  const february = { from: `${String(year)}-02-01`, to: `${String(year)}-02-${lastDay(year, 2)}` };
  const jobs = {
    j1: newId(),
    j2: newId(),
    j3: newId(),
    j4: newId(),
    j5: newId(),
    other: newId(),
  };
  const payees = { released: '', waiting: '', partner: newId() };
  // Its last four digits are looked for where no phone may be: four digits that no year (2200 to
  // 2899), day or amount of this fixture holds, since a random four could be the year's.
  const partnerPhone = testPhoneEnding('7391');
  const fy = `${String(year)}-${String((year + 1) % 100).padStart(2, '0')}`;
  const at = (day: number, month = 6) =>
    `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00+05:30`;

  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const farm = newId();
      const dealer = newId();
      const farmOther = newId();
      for (const [id, type, e] of [
        [farm, 'farm', E],
        [dealer, 'dealer', E],
        [farmOther, 'farm', F],
      ] as const) {
        await tx`insert into accounts (id, type, name, created_by)
          values (${id}, ${type}, ${`Margins customer ${tag} ${type}`}, ${by})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${id}, ${e}, ${by}, ${by})`;
      }
      const order = async (
        id: string,
        e: number,
        account: string,
        type: 'farm' | 'dealer',
        confirmedAt: string,
      ) =>
        tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                     place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                                     igst, tax_total, round_off, grand_total, confirmed_at,
                                     confirmed_by, created_by)
          values (${id}, ${e}, ${`MRG/${tag}/${inLetters(id.slice(-6))}`}, ${fy}, ${account}, ${type},
                  ${tierId('dealer')}, '08', 'intra', 'dispatched', 10000, 0, 0, 0, 0, 0, 10000,
                  ${confirmedAt}, ${by}, ${by})`;
      await order(jobs.j1, E, farm, 'farm', at(5));
      await order(jobs.j2, E, farm, 'farm', at(10));
      await order(jobs.j3, E, dealer, 'dealer', at(15));
      await order(jobs.j4, E, farm, 'farm', at(20));
      await order(jobs.j5, E, farm, 'farm', at(25));
      await order(jobs.other, F, farmOther, 'farm', at(12));

      const projects: Record<string, string> = {};
      for (const [job, e, segment] of [
        [jobs.j1, E, 'farmer_pumps'],
        [jobs.j2, E, 'commercial_epc'],
        [jobs.j5, E, 'farmer_pumps'],
        [jobs.other, F, 'farmer_pumps'],
      ] as const) {
        const project = newId();
        projects[job] = project;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                                       segment, scheme, flow, owner_id, created_by)
          values (${project}, ${e}, ${`MRGP/${tag}/${inLetters(project.slice(-6))}`}, ${fy}, ${job},
                  ${e === E ? farm : farmOther}, ${segment}, 'none', 'standard', ${by}, ${by})`;
      }

      const budget = async (job: string, e: number, amount: string, uncosted: number) =>
        tx`insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items, taken_at)
          values (${job}, ${e}, ${amount}, ${uncosted}, now())`;
      await budget(jobs.j1, E, '8000.00', 0);
      await budget(jobs.j2, E, '5000.00', 1);
      await budget(jobs.j5, E, '1000.00', 0);
      await budget(jobs.other, F, '2000.00', 0);

      const entry = async (
        job: string,
        e: number,
        type: string,
        amount: string,
        onProject: boolean,
      ) =>
        tx`insert into job_cost_entries (id, entity_id, project_id, so_id, type, amount,
                                         incurred_on, ref_type, ref_id, created_by)
          values (${newId()}, ${e}, ${onProject ? (projects[job] ?? null) : null},
                  ${onProject ? null : job}, ${type}, ${amount}, ${`${String(year)}-06-28`},
                  ${type === 'material' ? 'stock_movement' : type === 'expense' ? 'expense_line' : 'project_cost_line'},
                  ${newId()}, ${by})`;
      await entry(jobs.j1, E, 'material', '9000.00', false);
      await entry(jobs.j1, E, 'labour', '1000.00', true);
      await entry(jobs.j2, E, 'material', '4000.00', true);
      await entry(jobs.j3, E, 'expense', '500.00', false);
      await entry(jobs.j4, E, 'other', '100.00', false);
      await entry(jobs.j5, E, 'material', '1500.00', false);
      await entry(jobs.other, F, 'material', '1500.00', false);

      // Revenue: sales vouchers with GST and a credit note, linked in Tally's mirror.
      const connector = newId();
      await tx`insert into principals (id, kind, display_name)
        values (${connector}, 'system', ${`Margins connector ${tag}`})`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, ${`Margins connector ${tag}`}, ${tx.json({ v: 1 })}, 'mrg1', ${by})`;
      const voucher = async (job: string, e: number, kind: string, taxable: number) => {
        const id = newId();
        const gst = (taxable * 0.09).toFixed(2);
        const gross = (taxable * 1.18).toFixed(2);
        await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid,
                   alter_id, type, type_name, voucher_no, voucher_date, amount, is_cancelled,
                   is_optional, payload_json, state, state_changed_at, received_at, updated_at)
          values (${id}, ${e}, ${`Margins ${tag}`}, ${connector}, ${id}, 1, ${kind}, ${kind},
                  ${`MRGV/${tag}/${inLetters(id.slice(-6))}`}, ${`${String(year)}-06-28`}, ${gross}, false,
                  false,
                  ${tx.json({
                    ledgerEntries: [
                      { ledgerName: 'Party', amount: gross },
                      { ledgerName: 'Output CGST 9%', amount: `-${gst}` },
                      { ledgerName: 'Output SGST 9%', amount: `-${gst}` },
                    ],
                    inventoryEntries: [],
                  })},
                  'linked', now(), now(), now())`;
        await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id,
                   voucher_alter_id, sales_order_id, ref_type, ref_id, method, applied, created_by)
          values (${newId()}, ${e}, ${id}, 1, ${job}, 'sales_order', ${job}, 'manual', 0, ${by})`;
      };
      await voucher(jobs.j1, E, 'sales', 10000);
      await voucher(jobs.j3, E, 'sales', 2000);
      await voucher(jobs.j3, E, 'credit_note', 500);
      await voucher(jobs.j5, E, 'sales', 3000);
      await voucher(jobs.other, F, 'sales', 4000);

      // Visits: J1 by both engineers, J5 by the first, each on the project's install step.
      const milestones: Record<string, string> = {};
      for (const job of [jobs.j1, jobs.j5]) {
        const milestone = newId();
        milestones[job] = milestone;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key)
          values (${milestone}, ${E}, ${projects[job] ?? ''}, 1, 'install')`;
      }
      for (const [job, engineer] of [
        [jobs.j1, engineers[0]],
        [jobs.j1, engineers[1]],
        [jobs.j5, engineers[0]],
      ] as const) {
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                   starts_at, ends_at, state, proposed_by, created_by)
          values (${newId()}, ${E}, ${projects[job] ?? ''}, ${milestones[job] ?? ''},
                  ${engineer.id}, ${at(27)}, ${at(27)}::timestamptz + interval '2 hours',
                  'proposed', ${by}, ${by})`;
      }

      // February: one job more than the variance keeps, each with a budget and one cost.
      await tx`
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                                  igst, tax_total, round_off, grand_total, confirmed_at,
                                  confirmed_by, created_by)
        select app.uuid_v7(), ${E}, ${`MRGC/${tag}/`} || g, ${fy}, ${farm}, 'farm',
               ${tierId('dealer')}, '08', 'intra', 'dispatched', 10000, 0, 0, 0, 0, 0, 10000,
               ${`${String(year)}-02-10T12:00:00+05:30`}::timestamptz + make_interval(mins => g),
               ${by}, ${by}
          from generate_series(1, ${caps.jobs}::int) g`;
      await tx`
        insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items, taken_at)
        select id, entity_id, 100, 0, now() from sales_orders where so_no like ${`MRGC/${tag}/%`}`;
      await tx`
        insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on, ref_type,
                                      ref_id, created_by)
        select app.uuid_v7(), entity_id, id, 'material', 120, ${`${String(year)}-02-12`},
               'stock_movement', app.uuid_v7(), ${by}
          from sales_orders where so_no like ${`MRGC/${tag}/%`}`;
    }),
  );

  // The incentive ledger: May closed with three payees, March with one past the cap.
  const released = await staff('tele_caller_lc', [E], `Margins payee one ${tag}`);
  const waiting = await staff('tele_caller_lc', [E], `Margins payee two ${tag}`);
  payees.released = released.id;
  payees.waiting = waiting.id;
  const may = `${String(year)}-05`;
  const march = `${String(year)}-03`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const rule = newId();
      // The next free version: other suites (HR4's salary sheets) leave rules in company 4 too.
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version,
                 effective_from, mode, release_on, published_by)
        select ${rule}, ${E}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
               ${`${String(year)}-01-01`}, 'flat', 'month_confirmed', ${by}
          from incentive_rules where entity_id = ${E} and role_key = 'tele_caller_lc'
           and metric = 'calls'`;
      for (const month of [may, march]) {
        await tx`insert into incentive_closes (id, entity_id, month, closed_by)
          values (${newId()}, ${E}, ${`${month}-01`}, ${by})`;
      }
      const accrue = async (user: string, amount: string) => {
        const id = newId();
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id,
                   rule_id, month, metric, target, actual, slab_pct, rate, measure, amount,
                   created_by)
          values (${id}, ${E}, 0, 'accrue', 'accrued', 'earned', ${user}, ${rule},
                  ${`${may}-01`}, 'calls', 100, 50, 0, 10.00, 50, ${amount}, ${by})`;
        return id;
      };
      const first = await accrue(released.id, '500.00');
      await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id,
                 rule_id, amount, created_by)
        values (${newId()}, ${E}, ${first}, 1, 'release', 'released', ${released.id}, ${rule},
                500.00, ${by})`;
      await accrue(waiting.id, '300.00');
      // A referral partner with a phone, waiting.
      const contact = newId();
      await tx`insert into accounts (id, type, name, created_by)
        values (${payees.partner}, 'referral_partner', ${`Margins partner ${tag}`}, ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${payees.partner}, ${E}, ${by}, ${by})`;
      await tx`insert into referral_partners (account_id, code, created_by)
        values (${payees.partner}, ${`MR${tag}`.slice(0, 12).toUpperCase()}, ${by})`;
      await tx`insert into contacts (id, name, created_by)
        values (${contact}, ${`Margins partner ${tag}`}, ${by})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${payees.partner}, ${contact}, 'owner', ${by})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${contact}, ${`+91${partnerPhone}`}, true, ${by})`;
      // A partner's accrual is a copy of S2's commission on an order (here J1's).
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, partner_id,
                 commission_accrual_id, sales_order_id, month, amount, created_by)
        values (${newId()}, ${E}, 0, 'accrue', 'accrued', 'earned', ${payees.partner}, ${newId()},
                ${jobs.j1}, ${`${may}-01`}, 75.00, ${by})`;
      // March: one payee more than the statements keep, none of them a person on the staff.
      await tx`
        insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                                        month, metric, target, actual, slab_pct, rate, measure,
                                        amount, created_by)
        select app.uuid_v7(), ${E}, 0, 'accrue', 'accrued', 'earned', app.uuid_v7(),
               ${rule}, ${`${march}-01`}, 'calls', 100, 50, 0, 10.00, 50, 20.00, ${by}
          from generate_series(1, ${caps.payees}::int)`;
    }),
  );

  return {
    tag,
    year,
    entityId: E,
    otherEntityId: F,
    people,
    engineers,
    june,
    february,
    capJobs: caps.jobs,
    jobs,
    may,
    march,
    capPayees: caps.payees,
    payees,
    partnerPhone,
  };
}

/** Takes away every row the fixture made. */
export async function removeMarginsData(data: MarginsData): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where so_no like ${`MRG%/${data.tag}/%`}`;
      const projects = tx`select id from projects where project_no like ${`MRGP/${data.tag}/%`}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from job_cost_entries where so_id in (${orders}) or project_id in (${projects})`;
      await tx`delete from job_budgets where sales_order_id in (${orders})`;
      await tx`delete from reconciliation_links where sales_order_id in (${orders})`;
      await tx`delete from tally_vouchers where voucher_no like ${`MRGV/${data.tag}/%`}`;
      await tx`delete from tally_connectors where name = ${`Margins connector ${data.tag}`}`;
      await tx`delete from projects where project_no like ${`MRGP/${data.tag}/%`}`;
      await tx`delete from sales_orders where so_no like ${`MRG%/${data.tag}/%`}`;
      await tx`delete from incentive_accruals where entity_id = ${data.entityId}
                 and (month in (${`${data.may}-01`}, ${`${data.march}-01`})
                      or accrual_id in (select id from incentive_accruals
                                         where entity_id = ${data.entityId}
                                           and month = ${`${data.may}-01`}))`;
      await tx`delete from incentive_closes where entity_id = ${data.entityId}
                 and month in (${`${data.may}-01`}, ${`${data.march}-01`})`;
      await tx`delete from incentive_rules where entity_id = ${data.entityId}
                 and effective_from = ${`${String(data.year)}-01-01`}`;
      await tx`delete from contact_phones where contact_id in (select contact_id from account_contacts
                 where account_id = ${data.payees.partner})`;
      await tx`delete from account_contacts where account_id = ${data.payees.partner}`;
      await tx`delete from contacts where name = ${`Margins partner ${data.tag}`}`;
      await tx`delete from referral_partners where account_id = ${data.payees.partner}`;
      await tx`delete from account_entities where account_id in
                 (select id from accounts where name like ${`Margins % ${data.tag}%`})`;
      await tx`delete from accounts where name like ${`Margins % ${data.tag}%`}`;
    }),
  );
}

/** A principal of the role with one grant more, for a test of what that grant alone opens. */
export function withGrant(
  principal: Principal,
  grant: Principal['permissions'][number],
): Principal {
  return { ...principal, permissions: [...principal.permissions, grant] };
}

/** A principal of the role with one grant fewer. */
export function withoutGrant(principal: Principal, key: string): Principal {
  return { ...principal, permissions: principal.permissions.filter((g) => g.key !== key) };
}

/** `agent:chief` holding `reports.read`, as AG3 grants it, in the company. */
export function chiefWithReports(entityId: number): Principal {
  return withGrant(principalFor('agent:chief', [entityId]), {
    key: 'reports.read',
    scope: 'entity',
  });
}
