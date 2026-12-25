// J11 Handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD
// PRJ-06 and PRJ-07): a project's handover and its CMC terms are read with the project, on both
// pools, and its kit only by a person among those readers who reads the customer (never an agent
// or a voice session); no request role writes either table; and each definer holds its lines
// whatever the caller sends: the handover once, by a person (never an agent, the platform or a
// voice session) with projects.write for the company, at the
// project's handover only, with each installed serial's warranty from the right day in India; the
// kit only as a ready kit file of the handover's company; the print read only for the render
// worker of the handover's company, with no price, phone number or identity digit; the CMC's
// renewal and daily run each only for their own grant.
import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
  withoutIds,
} from '../../src/testing/index';

const P = '01990000-0000-7000-8000-000000e1';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const like = `${P}%`;

/** The Project Manager who owns every project of the file. */
const MANAGER = id(0x0001);
/** The Field Engineer on company 1's PM Surya Ghar project. */
const ENGINEER = id(0x0002);
/** A person on no project. */
const STRANGER = id(0x0003);
/** A voice session of the Project Manager (docs/07-security.md §3.4). */
const VOICE = id(0x0005);

/** Per company: a standard project just completed, and a PM Surya Ghar one past its net meter. */
const stdOrder = (e: number): string => id(0x0100 | e);
const sgOrder = (e: number): string => id(0x0110 | e);
const std = (e: number): string => id(0x0200 | e);
const sg = (e: number): string => id(0x0210 | e);
const application = (e: number): string => id(0x0300 | e);
/** Company 1 only: a standard project still in progress, and a PM Surya Ghar one at net metering. */
const earlyOrder = id(0x0121);
const sgEarlyOrder = id(0x0131);
const early = id(0x0221);
const sgEarly = id(0x0231);
const sgEarlyApplication = id(0x0311);
/** Company 1's other order of the same customer, delivered without a project. */
const otherOrder = id(0x0141);

const itemPump = id(0x0401);
const itemCable = id(0x0402);
/** Company 1's standard order's delivery, and the other order's. */
const delivery = id(0x0501);
const otherDelivery = id(0x0502);
const deliveryLine = id(0x0511);
const deliveryCableLine = id(0x0512);
const otherLine = id(0x0513);
const arrivalPhoto = id(0x0521);
const otherArrivalPhoto = id(0x0522);
/** The installed pump, a faulty one on the same delivery, and the other order's pump. */
const installed = id(0x0601);
const faulty = id(0x0602);
const otherSerial = id(0x0603);
const assignment = id(0x0701);

/** D2's dates on the installed serials: delivered 01:30 on 21-11-2026 in India. */
const DELIVERED_AT = '2026-11-20T20:00:00Z';
const D2_UNTIL = '2027-11-21';

let serial = 0x1000;
const nextId = (): string => id((serial += 1));

async function removeFixture(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from cmc_register where project_id::text like ${like}`;
      await tx`delete from project_handovers where project_id::text like ${like}`;
      await tx`delete from identity_documents where id::text like ${like}`;
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from dispatch_serials where dispatch_id::text like ${like}`;
      await tx`delete from dispatch_lines where dispatch_id::text like ${like}`;
      await tx`delete from dispatches where id::text like ${like}`;
      await tx`delete from serials where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from subsidy_applications where project_id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from items where id::text like ${like}`;
      await tx`delete from principals where id::text like ${like}`;
    }),
  );
}

const actingAs = (role: RoleKey, e: number, who: string): Principal =>
  principalFor(role, [e], { id: who });
const manager = (e = 1): Principal => actingAs('project_manager', e, MANAGER);
const engineer = (e = 1): Principal => actingAs('field_engineer', e, ENGINEER);
const workers = (e = 1): Principal =>
  principalFor('system:workers', [e], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const voiceOf = (person: Principal): Principal => ({
  ...person,
  kind: 'voice_session',
  voiceSessionId: VOICE,
});
/** A project reader without the customer read (a role an Admin made, or customised). */
const withoutCustomer = (person: Principal): Principal => ({
  ...person,
  permissions: person.permissions.filter((g) => g.key !== 'crm.account.read'),
});

beforeAll(async () => {
  await removeFixture();
  await entityMatrixFixture();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const [who, name] of [
        [MANAGER, 'handover suite manager'],
        [ENGINEER, 'handover suite engineer'],
        [STRANGER, 'handover suite stranger'],
      ] as const) {
        await tx`insert into principals (id, kind, display_name) values (${who}, 'user', ${name})`;
      }
      await tx`insert into principals (id, kind, display_name, created_by)
        values (${VOICE}, 'voice_session', 'handover suite voice session', ${MANAGER})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_stocked,
                 is_active, warranty_months)
        values (${itemPump}, 'HC-PUMP', 'Handover suite pump', 'pump', '8413', 'nos', true, true, true, 12),
               (${itemCable}, 'HC-CABLE', 'Handover suite cable', 'cable', '8544', 'metre', false, true,
                true, null)`;
      const orders: [string, number, number][] = [
        [stdOrder(1), 1, 1],
        [sgOrder(1), 1, 2],
        [earlyOrder, 1, 3],
        [sgEarlyOrder, 1, 4],
        [otherOrder, 1, 5],
        [stdOrder(2), 2, 1],
        [sgOrder(2), 2, 2],
      ];
      for (const [order, e, n] of orders) {
        // A copy of the matrix's dealer order of the company, so each project is its order's only one.
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                   grand_total, confirmed_at, confirmed_by, created_by)
          select ${order}, so.entity_id, ${`HC${e.toString()}/SO/2098-99/000${n.toString()}`}, '2098-99',
                 so.account_id, so.account_type, so.site_id, so.tier_id, so.place_of_supply_state,
                 so.supply_kind, 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${MANAGER}, ${MANAGER}
            from sales_orders so
           where so.entity_id = ${e} and so.quote_id is null
             and so.id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}
           limit 1`;
      }
      const projects: [string, string, number, 'standard' | 'surya_ghar', string, number][] = [
        [std(1), stdOrder(1), 1, 'standard', 'completed', 1],
        [sg(1), sgOrder(1), 1, 'surya_ghar', 'active', 2],
        [early, earlyOrder, 1, 'standard', 'active', 3],
        [sgEarly, sgEarlyOrder, 1, 'surya_ghar', 'active', 4],
        [std(2), stdOrder(2), 2, 'standard', 'completed', 1],
        [sg(2), sgOrder(2), 2, 'surya_ghar', 'active', 2],
      ];
      for (const [project, order, e, flow, state, n] of projects) {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, state, owner_id, created_by)
          select ${project}, ${e}, ${`HC${e.toString()}/PRJ/2098-99/000${n.toString()}`}, '2098-99', so.id,
                 so.account_id, 'residential_rooftop',
                 ${flow === 'surya_ghar' ? 'pm_surya_ghar' : 'none'}, ${flow}, ${state}, ${MANAGER}, ${MANAGER}
            from sales_orders so where so.id = ${order}`;
      }
      for (const [app, project, e, stage] of [
        [application(1), sg(1), 1, 'dbt_tracking'],
        [application(2), sg(2), 2, 'dbt_tracking'],
        [sgEarlyApplication, sgEarly, 1, 'net_metering'],
      ] as const) {
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, created_by)
          values (${app}, ${e}, ${project}, ${stage}, ${MANAGER})`;
      }
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${assignment}, 1, ${sg(1)}, ${ENGINEER}, ${MANAGER})`;

      // Company 1's standard order delivered a pump (installed), a faulty pump and 30 m of cable;
      // its other order delivered a pump to the same customer.
      const [hub] = await tx<{ warehouse: string; bin: string; account: string }[]>`
        select w.id::text as warehouse, b.id::text as bin,
               (select account_id::text from sales_orders where id = ${stdOrder(1)}) as account
          from warehouses w join bins b on b.warehouse_id = w.id
         where w.id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}
         order by w.id, b.id limit 1`;
      if (hub === undefined) throw new Error('the matrix has no bin');
      for (const photo of [arrivalPhoto, otherArrivalPhoto]) {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${photo}, 1, 'arrival_photo', 'handover', ${`handover/${photo}`}, 'arrival',
                  'image/jpeg', 1, ${'a'.repeat(64)}, 'ready', ${MANAGER})`;
      }
      for (const [dispatch, order, photo, n] of [
        [delivery, stdOrder(1), arrivalPhoto, 1],
        [otherDelivery, otherOrder, otherArrivalPhoto, 2],
      ] as const) {
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
          values (${dispatch}, 1, ${980_000 + n}, 'delivery', ${order}, ${hub.warehouse}, 'delivered', 1.00,
                  ${DELIVERED_AT}, ${DELIVERED_AT}, ${photo}, ${MANAGER})`;
      }
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, created_by)
        values (${deliveryLine}, 1, ${delivery}, 1, ${itemPump}, 2, 2, ${MANAGER}),
               (${deliveryCableLine}, 1, ${delivery}, 2, ${itemCable}, 30, 30, ${MANAGER}),
               (${otherLine}, 1, ${otherDelivery}, 1, ${itemPump}, 1, 1, ${MANAGER})`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, account_id,
                 delivered_at, warranty_until, created_by)
        values (${installed}, 1, ${itemPump}, 'HC-INSTALLED', 'with_customer', null, ${hub.account},
                ${DELIVERED_AT}, ${D2_UNTIL}, ${MANAGER}),
               (${faulty}, 1, ${itemPump}, 'HC-FAULTY', 'faulty', ${hub.bin}, ${hub.account},
                ${DELIVERED_AT}, ${D2_UNTIL}, ${MANAGER}),
               (${otherSerial}, 1, ${itemPump}, 'HC-OTHER', 'with_customer', null, ${hub.account},
                ${DELIVERED_AT}, ${D2_UNTIL}, ${MANAGER})`;
      await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
        values (${nextId()}, 1, ${delivery}, ${deliveryLine}, ${installed}, ${MANAGER}),
               (${nextId()}, 1, ${delivery}, ${deliveryLine}, ${faulty}, ${MANAGER}),
               (${nextId()}, 1, ${otherDelivery}, ${otherLine}, ${otherSerial}, ${MANAGER})`;
    }),
  );
  // Each PM Surya Ghar project handed over through its definer, as its manager, at 10:00 in India
  // on 30-11-2026.
  for (const e of [1, 2]) {
    await act(manager(e), [record(sg(e), 'handover', 5, '2026-11-30T04:30:00Z')]);
  }
});

afterAll(async () => {
  await removeFixture();
  await removeEntityMatrixFixture();
  await closeDb();
});

/** Thrown to roll a trial back once its statements ran. */
class RolledBack extends Error {
  constructor(readonly rows: unknown[]) {
    super('rolled back');
  }
}

/**
 * Runs the statements as `principal` on app_user in one transaction and rolls it back, so the
 * fixture stays as it was: the rows the last one answered, or the error that refused one.
 */
async function trial(principal: Principal, statements: SQL[]): Promise<unknown[] | Error> {
  try {
    await withRequestContext(principal, {}, async ({ tx }) => {
      let rows: unknown[] = [];
      for (const statement of statements) {
        rows = await tx.execute(statement);
      }
      throw new RolledBack(rows);
    });
    throw new Error('unreachable');
  } catch (e) {
    if (e instanceof RolledBack) return e.rows;
    if (e instanceof Error && e.cause instanceof RolledBack) return e.cause.rows;
    if (e instanceof Error) return e;
    throw e;
  }
}

/** Runs the statements as `principal` and keeps them: the rows the last one answered. */
async function act(principal: Principal, statements: SQL[]): Promise<unknown[]> {
  return withRequestContext(principal, {}, async ({ tx }) => {
    let rows: unknown[] = [];
    for (const statement of statements) {
      rows = await tx.execute(statement);
    }
    return rows;
  });
}

type PgError = Error & { code?: string; constraint_name?: string };
const pgOf = (e: unknown[] | Error): PgError | undefined =>
  e instanceof Error ? (e.cause instanceof Error ? e.cause : e) : undefined;
const codeOf = (e: unknown[] | Error): string | undefined => pgOf(e)?.code;
const constraintOf = (e: unknown[] | Error): string | undefined => pgOf(e)?.constraint_name;
const rowsOf = (e: unknown[] | Error): unknown[] => {
  if (e instanceof Error) throw e;
  return e;
};

const record = (project: string, basis: string, years: number, at: string): SQL =>
  sql`select app.record_project_handover(${project}::uuid, ${basis}, ${years}::int,
             ${at}::timestamptz) as handover`;
const attach = (e: number, handover: string, file: string): SQL =>
  sql`select app.attach_handover_kit(${e}::smallint, ${handover}::uuid, ${file}::uuid) as attached`;
const askKit = (e: number, project: string, at: string): SQL =>
  sql`select app.request_handover_kit(${e}::smallint, ${project}::uuid, ${at}::timestamptz)::text as handover`;
const print = (handover: string): SQL =>
  sql`select app.handover_kit_for_print(${handover}::uuid) as kit`;
const renew = (cmc: string, years: number, today: string): SQL =>
  sql`select app.renew_cmc(${cmc}::uuid, ${years}::int, ${today}::date) as next`;
/** The daily run's batch of 200 CMC terms, those after `after` by their ids when it is given. */
const remindRun = (e: number, today: string, after: string | null = null): SQL =>
  sql`select cmc_id::text, from_state, to_state, remind_year, is_last
        from app.cmc_reminders_run(${e}::smallint, ${today}::date, 30, ${after}::uuid, 200)`;
const serialsNow = sql`select id::text, warranty_starts_on::text as starts, warranty_until::text as until
                         from serials where id::text like ${like} order by id`;

/** The handover and CMC term of a project, as the migrator. */
async function handoverOf(project: string): Promise<{ id: string; cmc: string | null }> {
  const rows = await asMigrator(
    (m) => m<{ id: string; cmc: string | null }[]>`
      select h.id::text as id,
             (select c.id::text from cmc_register c where c.project_id = h.project_id
               order by c.created_at limit 1) as cmc
        from project_handovers h where h.project_id = ${project}`,
  );
  const found = rows[0];
  if (found === undefined) throw new Error(`no handover of ${project}`);
  return found;
}

/** A file of the suite, as the migrator. */
async function fileOf(
  e: number,
  purpose: string,
  status = 'ready',
  account?: string,
  fileId: string = nextId(),
): Promise<string> {
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, account_id, created_by)
      values (${fileId}, ${e}, ${purpose}, 'handover', ${`handover/${fileId}`}, 'handover suite file',
              ${purpose === 'handover_kit_pdf' ? 'application/pdf' : 'image/png'}, 1, ${'b'.repeat(64)},
              ${status}, ${account ?? null}, ${MANAGER})`,
  );
  return fileId;
}

/** The suite's rows of a table `principal` reads on a pool, of company 1's PM Surya Ghar project. */
async function visible(principal: Principal, table: string, reader: boolean): Promise<number> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select 1 from ${sql.identifier(table)} where project_id = ${sg(1)}`,
      )) as unknown as unknown[];
      return rows.length;
    },
    { reader },
  );
}

describe('reads', () => {
  it('are the project’s: its manager, the engineer on it and the company’s readers, on both pools', async () => {
    for (const reader of [false, true]) {
      const counts = async (who: Principal) =>
        Promise.all(['project_handovers', 'cmc_register'].map((t) => visible(who, t, reader)));
      expect(await counts(manager(1))).toEqual([1, 1]);
      expect(await counts(engineer(1))).toEqual([1, 1]);
      expect(await counts(actingAs('accounts', 1, STRANGER))).toEqual([1, 1]);
      // An engineer on no project, a role without projects.read, another company's manager.
      expect(await counts(actingAs('field_engineer', 1, STRANGER))).toEqual([0, 0]);
      expect(await counts(actingAs('tele_caller_cc', 1, STRANGER))).toEqual([0, 0]);
      expect(await counts(manager(2))).toEqual([0, 0]);
    }
    for (const table of ['project_handovers', 'cmc_register']) {
      const [row] = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)} where project_id::text like ${like}`,
      );
      expect({ table, n: row?.n }).toEqual({ table, n: 0 });
    }
  });
});

describe('writes', () => {
  it('no request role inserts, updates or deletes a handover or a CMC term', async () => {
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_table_privilege('app_user', 'project_handovers', 'INSERT, UPDATE, DELETE') as hu,
             has_table_privilege('app_reader', 'project_handovers', 'INSERT, UPDATE, DELETE') as hr,
             has_table_privilege('readonly_reporter', 'project_handovers', 'SELECT') as hp,
             has_table_privilege('app_user', 'cmc_register', 'INSERT, UPDATE, DELETE') as cu,
             has_table_privilege('app_reader', 'cmc_register', 'INSERT, UPDATE, DELETE') as cr,
             has_table_privilege('readonly_reporter', 'cmc_register', 'SELECT') as cp`);
    expect(grants).toEqual({ hu: false, hr: false, hp: false, cu: false, cr: false, cp: false });
    const { id: handover, cmc } = await handoverOf(sg(1));
    const executive = actingAs('executive', 1, MANAGER);
    for (const statement of [
      sql`insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                 warranty_basis, serials_registered, kit_requested_at)
          values (${newId()}, 1, ${early}, now(), ${MANAGER}, 'handover', 0, now())`,
      sql`update project_handovers set serials_registered = 9 where id = ${handover}`,
      sql`delete from project_handovers where id = ${handover}`,
      sql`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, created_by)
          values (${newId()}, 1, ${early}, '2026-12-01', '2027-11-30', 1, ${MANAGER})`,
      sql`update cmc_register set state = 'expired' where id = ${cmc}`,
      sql`delete from cmc_register where id = ${cmc}`,
    ]) {
      expect(codeOf(await trial(executive, [statement]))).toBe('42501');
    }
  });

  it('no one sets a project’s handover time but its handover', async () => {
    const executive = actingAs('executive', 1, MANAGER);
    expect(
      codeOf(
        await trial(executive, [
          sql`update projects set handed_over_at = now() where id = ${early} returning id`,
        ]),
      ),
    ).toBe('42501');
    // Nor moves a recorded one.
    expect(
      codeOf(
        await trial(executive, [
          sql`update projects set handed_over_at = now() where id = ${sg(1)} returning id`,
        ]),
      ),
    ).toBe('42501');
  });
});

describe('app.record_project_handover()', () => {
  const at = '2026-12-01T05:00:00Z';

  it('refuses an agent, the platform, a voice session, a person without projects.write for the company and another company', async () => {
    const managerGrants = manager(1).permissions;
    for (const who of [
      principalFor('agent:orchestrator', [1], { permissions: managerGrants }),
      { ...workers(1), permissions: managerGrants },
      voiceOf(manager(1)),
      engineer(1),
      actingAs('accounts', 1, STRANGER),
      manager(2),
    ]) {
      expect({
        who: who.kind,
        role: who.roleKey,
        code: codeOf(await trial(who, [record(std(1), 'handover', 5, at)])),
      }).toEqual({ who: who.kind, role: who.roleKey, code: '42501' });
    }
  });

  it('refuses a project not at its handover, and a second handover', async () => {
    for (const project of [early, sgEarly]) {
      expect(constraintOf(await trial(manager(1), [record(project, 'handover', 5, at)]))).toBe(
        'project_not_at_handover',
      );
    }
    expect(constraintOf(await trial(manager(1), [record(sg(1), 'handover', 5, at)]))).toBe(
      'project_handover_recorded',
    );
    // A time ahead of the database's clock, a basis or a term outside the lists.
    for (const statement of [
      record(std(1), 'handover', 5, '2999-01-01T00:00:00Z'),
      record(std(1), 'invoice', 5, at),
      record(std(1), 'handover', 0, at),
    ]) {
      expect(codeOf(await trial(manager(1), [statement]))).toBe('23514');
    }
  });

  it('starts exactly the installed serials’ warranty on the handover day in India', async () => {
    // 23:30 on 30-11-2026 in India, then 00:30 on 01-12-2026.
    for (const [instant, day, until] of [
      ['2026-11-30T18:00:00Z', '2026-11-30', '2027-11-30'],
      ['2026-11-30T19:00:00Z', '2026-12-01', '2027-12-01'],
    ] as const) {
      const rows = rowsOf(
        await trial(manager(1), [record(std(1), 'handover', 5, instant), serialsNow]),
      );
      expect(rows).toEqual([
        { id: installed, starts: day, until },
        { id: faulty, starts: null, until: D2_UNTIL },
        { id: otherSerial, starts: null, until: D2_UNTIL },
      ]);
    }
    const [answer] = rowsOf(
      await trial(manager(1), [record(std(1), 'handover', 5, '2026-11-30T18:00:00Z')]),
    ) as { handover: Record<string, unknown> }[];
    expect(answer?.handover).toMatchObject({
      projectId: std(1),
      entityId: 1,
      warrantyBasis: 'handover',
      serialsRegistered: 1,
      cmcId: null,
    });
  });

  it('on the delivery basis starts the warranty on its delivery day and keeps D2’s end', async () => {
    const rows = rowsOf(await trial(manager(1), [record(std(1), 'delivery', 5, at), serialsNow]));
    expect(rows).toEqual([
      { id: installed, starts: '2026-11-21', until: D2_UNTIL },
      { id: faulty, starts: null, until: D2_UNTIL },
      { id: otherSerial, starts: null, until: D2_UNTIL },
    ]);
  });

  it('opens a PM Surya Ghar project’s first CMC term from the handover day, and none for a standard one', async () => {
    const rows = await asMigrator(
      (m) => m<
        { starts: string; ends: string; years: number; state: string; from: string | null }[]
      >`
        select starts_on::text as starts, ends_on::text as ends, term_years as years, state,
               renewed_from_id::text as from
          from cmc_register where project_id = ${sg(1)}`,
    );
    expect(rows).toEqual([
      { starts: '2026-11-30', ends: '2031-11-29', years: 5, state: 'active', from: null },
    ]);
    const [project] = await asMigrator(
      (m) =>
        m<{ at: Date | null }[]>`select handed_over_at as at from projects where id = ${sg(1)}`,
    );
    expect(project?.at?.toISOString()).toBe('2026-11-30T04:30:00.000Z');
  });
});

describe('the handover kit', () => {
  it('is asked for again only by a person with projects.write for the company, of a handover', async () => {
    const at = '2026-12-01T05:00:00Z';
    const { id: handover } = await handoverOf(sg(1));
    const managerGrants = manager(1).permissions;
    for (const who of [
      principalFor('agent:orchestrator', [1], { permissions: managerGrants }),
      { ...workers(1), permissions: managerGrants },
      voiceOf(manager(1)),
      engineer(1),
      manager(2),
    ]) {
      expect({
        who: who.kind,
        role: who.roleKey,
        code: codeOf(await trial(who, [askKit(1, sg(1), at)])),
      }).toEqual({ who: who.kind, role: who.roleKey, code: '42501' });
    }
    expect(constraintOf(await trial(manager(1), [askKit(1, early, at)]))).toBe(
      'project_handover_missing',
    );
    expect(rowsOf(await trial(manager(1), [askKit(1, sg(1), at)]))).toEqual([{ handover }]);
  });

  it('is attached only as a ready kit file of the handover’s company, by the render worker', async () => {
    const { id: handover } = await handoverOf(sg(1));
    const kit = await fileOf(1, 'handover_kit_pdf');
    // A person, even an Executive, never attaches one.
    expect(codeOf(await trial(actingAs('executive', 1, MANAGER), [attach(1, handover, kit)]))).toBe(
      '42501',
    );
    // Not another company's kit, a file of another purpose, nor one not ready.
    for (const file of [
      await fileOf(2, 'handover_kit_pdf'),
      await fileOf(1, 'challan_pdf'),
      await fileOf(1, 'handover_kit_pdf', 'pending'),
    ]) {
      expect(rowsOf(await trial(workers(1), [attach(1, handover, file)]))).toEqual([
        { attached: null },
      ]);
    }
    // Nor for another company's handover, nor from a request for another company.
    const { id: other } = await handoverOf(sg(2));
    expect(rowsOf(await trial(workers(1), [attach(1, other, kit)]))).toEqual([{ attached: null }]);
    expect(codeOf(await trial(workers(2), [attach(1, handover, kit)]))).toBe('42501');
    // The same file twice changes nothing.
    expect(await act(workers(1), [attach(1, handover, kit)])).toEqual([
      { attached: { projectId: sg(1), changed: true } },
    ]);
    expect(await act(workers(1), [attach(1, handover, kit)])).toEqual([
      { attached: { projectId: sg(1), changed: false } },
    ]);
    // A kit's id is its request's, in the order of asking: one asked for later replaces it, and one
    // asked for before that changes nothing, though its file was recorded last.
    const [askedBefore, askedLast] = [nextId(), await fileOf(1, 'handover_kit_pdf')];
    expect(await act(workers(1), [attach(1, handover, askedLast)])).toEqual([
      { attached: { projectId: sg(1), changed: true } },
    ]);
    await fileOf(1, 'handover_kit_pdf', 'ready', undefined, askedBefore);
    expect(await act(workers(1), [attach(1, handover, askedBefore)])).toEqual([
      { attached: { projectId: sg(1), changed: false } },
    ]);
  });

  it('is read only through its handover, by the project’s readers who are people and read the customer, on both pools', async () => {
    const [named] = await asMigrator(
      (m) => m<{ kit: string }[]>`select kit_file_id::text as kit from project_handovers
        where project_id = ${sg(1)}`,
    );
    const unattached = await fileOf(1, 'handover_kit_pdf');
    const sees = (who: Principal, reader: boolean) =>
      withRequestContext(
        who,
        {},
        async ({ tx }) =>
          (
            (await tx.execute(sql`select id::text from files
              where id in (${named?.kit ?? newId()}, ${unattached}) order by id`)) as unknown as {
              id: string;
            }[]
          ).map((r) => r.id),
        { reader },
      );
    for (const reader of [false, true]) {
      for (const who of [manager(1), engineer(1), actingAs('accounts', 1, STRANGER)]) {
        expect(await sees(who, reader)).toEqual([named?.kit]);
      }
      for (const who of [
        actingAs('field_engineer', 1, STRANGER),
        actingAs('tele_caller_cc', 1, STRANGER),
        manager(2),
        // The kit carries the customer's name, the site and the certificates' pages: never a
        // project reader without the customer read (the engineer on the project, as an Admin may
        // make the role), an agent (the orchestrator holds projects.read with no customer grant,
        // the chief holds both) or a voice session of the project's own manager.
        withoutCustomer(engineer(1)),
        withoutCustomer(manager(1)),
        principalFor('agent:orchestrator', [1]),
        principalFor('agent:chief', [1]),
        voiceOf(manager(1)),
      ]) {
        expect({ who: who.roleKey, kind: who.kind, seen: await sees(who, reader) }).toEqual({
          who: who.roleKey,
          kind: who.kind,
          seen: [],
        });
      }
      // The handover itself stays the project's readers' (the tab shows it without the kit).
      expect(await visible(withoutCustomer(engineer(1)), 'project_handovers', reader)).toBe(1);
    }
  });
});

describe('app.handover_kit_for_print()', () => {
  it('refuses without files.process and for another company', async () => {
    const { id: handover } = await handoverOf(sg(1));
    for (const who of [manager(1), actingAs('executive', 1, MANAGER)]) {
      expect(codeOf(await trial(who, [print(handover)]))).toBe('42501');
    }
    expect(constraintOf(await trial(workers(2), [print(handover)]))).toBe(
      'project_handover_missing',
    );
  });

  it('prints from records only: no price, rate, cost, phone number or identity digit', async () => {
    // The standard project handed over at 23:30 in India on 30-11-2026, for keeps.
    await act(manager(1), [record(std(1), 'handover', 5, '2026-11-30T18:00:00Z')]);
    const { id: handover } = await handoverOf(std(1));
    // The customer's commissioning report, and an identity document filed against the same
    // requirement, with its last four kept.
    const [account] = await asMigrator(
      (m) => m<{ id: string }[]>`select account_id::text as id from projects where id = ${std(1)}`,
    );
    if (account === undefined) throw new Error('no account');
    const report = await fileOf(1, 'customer_document', 'ready', account.id);
    const identity = await fileOf(1, 'customer_document', 'ready', account.id);
    const reportDoc = nextId();
    const identityDoc = nextId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind,
                   file_id, sensitive, filed_by_kind, filed_by)
          values (${reportDoc}, 1, ${account.id}, ${std(1)}, 'commissioning_report',
                  'commissioning_report', ${report}, false, 'person', ${MANAGER}),
                 (${identityDoc}, 1, ${account.id}, null, 'net_meter_certificate', 'identity_proof',
                  ${identity}, true, 'person', ${MANAGER})`;
        await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                   masked_file_id, created_by)
          values (${nextId()}, 1, ${account.id}, ${identityDoc}, 'aadhaar', '4821', ${identity}, ${MANAGER})`;
      }),
    );
    const [answer] = (await act(workers(1), [print(handover)])) as {
      kit: Record<string, unknown>;
    }[];
    const kit = answer?.kit;
    expect(kit).toMatchObject({
      id: handover,
      entityId: 1,
      projectId: std(1),
      projectNo: 'HC1/PRJ/2098-99/0001',
      soNo: 'HC1/SO/2098-99/0001',
      flow: 'standard',
      cmc: null,
      serials: [
        {
          itemName: 'Handover suite pump',
          serialNo: 'HC-INSTALLED',
          startsOn: '2026-11-30',
          endsOn: '2027-11-30',
        },
      ],
      items: [{ name: 'Handover suite cable', qty: '30.000', unit: 'metre' }],
      certificates: [
        {
          requirementKey: 'commissioning_report',
          file: { id: report, key: `handover/${report}`, contentType: 'image/png' },
        },
        { requirementKey: 'net_meter_certificate', file: null },
      ],
    });
    const text = JSON.stringify(kit);
    expect(text).not.toMatch(/price|rate|cost|value|amount|total|phone|email|mobile|last4/i);
    // The ids are random and may hold any four digits, so they are taken out first.
    expect(withoutIds(text)).not.toContain('4821');
    expect(text).not.toContain(identity);
    // The PM Surya Ghar kit carries its first CMC term.
    const { id: sgHandover } = await handoverOf(sg(1));
    const [sgAnswer] = (await act(workers(1), [print(sgHandover)])) as {
      kit: Record<string, unknown>;
    }[];
    expect(sgAnswer?.kit).toMatchObject({
      flow: 'surya_ghar',
      cmc: { startsOn: '2026-11-30', endsOn: '2031-11-29' },
      serials: [],
      items: [],
    });
  });
});

describe('the CMC definers', () => {
  it('a renewal is a person’s with projects.write for the company, of a term due or expired', async () => {
    const { cmc } = await handoverOf(sg(1));
    if (cmc === null) throw new Error('no CMC');
    // Active: not renewable.
    expect(constraintOf(await trial(manager(1), [renew(cmc, 2, '2026-12-01')]))).toBe(
      'cmc_not_renewable',
    );
    await asMigrator((m) => m`update cmc_register set state = 'due' where id = ${cmc}`);
    try {
      const managerGrants = manager(1).permissions;
      for (const who of [
        engineer(1),
        { ...workers(1), permissions: managerGrants },
        principalFor('agent:orchestrator', [1], { permissions: managerGrants }),
        voiceOf(manager(1)),
        manager(2),
      ]) {
        expect({
          who: who.kind,
          role: who.roleKey,
          code: codeOf(await trial(who, [renew(cmc, 2, '2026-12-01')])),
        }).toEqual({ who: who.kind, role: who.roleKey, code: '42501' });
      }
      // Due: the next term starts the day after the old end.
      const rows = rowsOf(
        await trial(manager(1), [
          renew(cmc, 2, '2026-12-01'),
          sql`select starts_on::text as starts, ends_on::text as ends, term_years as years, state,
                     renewed_from_id::text as from
                from cmc_register where project_id = ${sg(1)} order by starts_on`,
        ]),
      );
      expect(rows).toEqual([
        { starts: '2026-11-30', ends: '2031-11-29', years: 5, state: 'renewed', from: null },
        { starts: '2031-11-30', ends: '2033-11-29', years: 2, state: 'active', from: cmc },
      ]);
      // Six years is not a renewal.
      expect(codeOf(await trial(manager(1), [renew(cmc, 6, '2026-12-01')]))).toBe('23514');
    } finally {
      await asMigrator((m) => m`update cmc_register set state = 'active' where id = ${cmc}`);
    }
  });

  it('the daily run is the platform’s, for a company of its request', async () => {
    for (const who of [manager(1), actingAs('executive', 1, MANAGER), engineer(1)]) {
      expect(codeOf(await trial(who, [remindRun(1, '2026-12-01')]))).toBe('42501');
    }
    expect(codeOf(await trial(workers(2), [remindRun(1, '2026-12-01')]))).toBe('42501');
    // A day ahead of tomorrow in India is refused.
    expect(codeOf(await trial(workers(1), [remindRun(1, '2999-01-01')]))).toBe('23514');
    const { cmc } = await handoverOf(sg(1));
    // The batch that holds it: those of other files come before.
    const [before] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from cmc_register where entity_id = 1 and id < ${cmc} order by id desc limit 1`,
    );
    const run = remindRun(1, '2026-12-01', before?.id);
    const rows = rowsOf(await trial(workers(1), [run])) as {
      cmc_id: string;
    }[];
    expect(rows.find((r) => r.cmc_id === cmc)).toEqual({
      cmc_id: cmc,
      from_state: 'active',
      to_state: 'active',
      remind_year: null,
      is_last: false,
    });
  });
});
