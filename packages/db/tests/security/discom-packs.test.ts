// J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): a gate's packs are read
// with the project on both pools, by a person who reads the customer (never an agent or a voice
// session); no request role inserts, updates or removes one; the request
// definer takes a person who writes the project, for a gate of a running PM Surya Ghar flow at its
// stage, and refuses an agent, the platform, a standard project, an ended flow and another
// company; the attach definer takes only the render worker's ready `discom_pack_pdf` file of the
// pack's company, once; the pack's file is read only through its pack; and the print definer is
// the worker's, of its own company, with no identity digit and no price, rate or cost in its JSON.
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
  inLetters,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
  withoutIds,
} from '../../src/testing/index';

const P = '01990000-0000-7000-8000-000000a1';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const like = `${P}%`;

/** The Project Manager who owns the projects. */
const MANAGER = id(0x0001);
/** The Field Engineer on the project of company 1. */
const ENGINEER = id(0x0003);
/** A Field Engineer on no project. */
const STRANGER = id(0x0004);
/** A PM Surya Ghar project of each company on an order of its own, and its application. */
const order = (e: number): string => id(0x0100 | e);
const project = (e: number): string => id(0x0200 | e);
const application = (e: number): string => id(0x0300 | e);
const assignment = id(0x0401);
/** A standard project of company 1, with a gate written by hand as no path makes one. */
const standardOrder = id(0x0501);
const standardProject = id(0x0502);
const standardApplication = id(0x0503);
const standardGate = id(0x0504);
/** The customer's identity paper: its last four digits must never reach the pack. */
const LAST4 = '7391';
/** A price on the order's line that must never reach the pack. */
const PRICE = '86421.37';
let serial = 0x1000;
const nextId = (): string => id((serial += 1));

const actingAs = (role: RoleKey, e: number, who: string): Principal =>
  principalFor(role, [e], { id: who });
const manager = (e = 1) => actingAs('project_manager', e, MANAGER);
const engineer = (e = 1) => actingAs('field_engineer', e, ENGINEER);
const worker = (e = 1): Principal =>
  principalFor('system:workers', [e], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
/** A voice session of the Project Manager (docs/07-security.md §3.4). */
const VOICE = id(0x0005);
const voiceOf = (person: Principal): Principal => ({
  ...person,
  kind: 'voice_session',
  voiceSessionId: VOICE,
});

async function removeFixture(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from discom_packs where project_id::text like ${like}`;
      await tx`delete from subsidy_gate_events where project_id::text like ${like}`;
      await tx`delete from subsidy_gates where project_id::text like ${like}`;
      await tx`delete from subsidy_applications where project_id::text like ${like}`;
      await tx`delete from identity_documents where id::text like ${like}`;
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_order_lines where sales_order_id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from tax_rates where id::text like ${like}`;
      await tx`delete from items where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  await removeFixture();
  await entityMatrixFixture();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [who, name] of [
        [MANAGER, 'pack suite manager'],
        [ENGINEER, 'pack suite engineer'],
        [STRANGER, 'pack suite other engineer'],
      ] as const) {
        await tx`insert into principals (id, kind, display_name)
          values (${who}, 'user', ${name}) on conflict (id) do nothing`;
      }
      await tx`insert into principals (id, kind, display_name, created_by)
        values (${VOICE}, 'voice_session', 'pack suite voice session', ${MANAGER})
        on conflict (id) do nothing`;
      for (const e of [1, 2]) {
        // A copy of the matrix's dealer order of the company, so the project is the order's only one.
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select ${order(e)}, so.entity_id, ${`DP${e.toString()}/SO/2098-99/0001`}, '2098-99', so.account_id,
                 so.account_type, so.site_id, so.tier_id, so.place_of_supply_state, so.supply_kind, 'confirmed',
                 0, 0, 0, 0, 0, 0, 0, now(), ${MANAGER}, ${MANAGER}
            from sales_orders so
           where so.entity_id = ${e} and so.quote_id is null
             and so.id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}
           limit 1`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                   scheme, flow, owner_id, created_by)
          select ${project(e)}, ${e}, ${`DP${e.toString()}/PRJ/2098-99/0001`}, '2098-99', so.id, so.account_id,
                 so.site_id, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${MANAGER}, ${MANAGER}
            from sales_orders so where so.id = ${order(e)}`;
      }
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${assignment}, 1, ${project(1)}, ${ENGINEER}, ${MANAGER})`;
      // A solar panel on company 1's order, priced, so the print definer is seen to leave the price.
      const item = nextId();
      const rate = nextId();
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, almm_ref, specs_json)
        values (${item}, ${`DP-${inLetters(item.slice(-6))}`}, 'pack suite panel', 'solar_module', '8541', 'nos',
                true, 'pack suite listing', '{"wp": 540}'::jsonb)`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${rate}, ${item}, 0.00, '2090-01-01', 'pack suite')`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                 unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
        values (${nextId()}, 1, ${order(1)}, 1, ${item}, ${`DP-${inLetters(item.slice(-6))}`}, 'pack suite panel',
                'nos', 10, ${PRICE}, '8541', ${rate}, 0.00, ${PRICE}, 0, 0, 0, ${PRICE})`;
      // The customer's identity paper, filed with its last four digits.
      const [p] = await tx<{ account: string }[]>`
        select account_id::text as account from projects where id = ${project(1)}`;
      if (!p) throw new Error('no project');
      const paper = nextId();
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, account_id, created_by)
        values (${paper}, 1, 'customer_document', 'packs', ${`packs/${paper}`}, 'pack suite paper',
                'image/png', 1, ${'f'.repeat(64)}, 'ready', ${p.account}, ${MANAGER})`;
      await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
        values (${paper}, 1, ${p.account}, 'identity_proof', 'identity_proof', ${paper}, true, 'person',
                ${MANAGER})`;
      await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                               masked_file_id, created_by)
        values (${paper}, 1, ${p.account}, ${paper}, 'aadhaar', ${LAST4}, ${paper}, ${MANAGER})`;
      // A standard project with a flow and a gate no command could make.
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select ${standardOrder}, so.entity_id, 'DP1/SO/2098-99/0002', '2098-99', so.account_id,
                 so.account_type, so.site_id, so.tier_id, so.place_of_supply_state, so.supply_kind, 'confirmed',
                 0, 0, 0, 0, 0, 0, 0, now(), ${MANAGER}, ${MANAGER}
            from sales_orders so
           where so.entity_id = 1 and so.quote_id is null
             and so.id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}
           limit 1`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                 flow, owner_id, created_by)
        select ${standardProject}, 1, 'DP1/PRJ/2098-99/0002', '2098-99', so.id, so.account_id,
               'residential_rooftop', 'none', 'standard', ${MANAGER}, ${MANAGER}
          from sales_orders so where so.id = ${standardOrder}`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into subsidy_applications (id, entity_id, project_id, state, created_by)
        values (${standardApplication}, 1, ${standardProject}, 'portal_registration', ${MANAGER})`;
      await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position)
        values (${standardGate}, 1, ${standardApplication}, ${standardProject}, 'portal_registration', 1)`;
    }),
  );
  for (const e of [1, 2]) {
    const opened = await withRequestContext(manager(e), {}, async ({ tx }) => {
      const [row] = (await tx.execute(
        sql`select app.open_subsidy_flow(${project(e)}::uuid, ${application(e)}::uuid) as opened`,
      )) as unknown as { opened: boolean }[];
      return row?.opened;
    });
    if (opened !== true) throw new Error(`flow ${e.toString()} not opened`);
  }
});

afterAll(async () => {
  await removeFixture();
  await removeEntityMatrixFixture();
  await closeDb();
});

/** Thrown to roll a trial back once its statements ran. */
class RolledBack extends Error {
  constructor(readonly value: unknown) {
    super('rolled back');
  }
}

/** Runs `statement` as `principal` and rolls it back: its first row's first value, or the error. */
async function trial(principal: Principal, statement: SQL): Promise<unknown> {
  try {
    await withRequestContext(principal, {}, async ({ tx }) => {
      const rows = (await tx.execute(statement)) as unknown as Record<string, unknown>[];
      const first = rows[0];
      throw new RolledBack(first === undefined ? undefined : Object.values(first)[0]);
    });
    throw new Error('unreachable');
  } catch (e) {
    if (e instanceof RolledBack) return e.value;
    if (e instanceof Error && e.cause instanceof RolledBack) return e.cause.value;
    if (e instanceof Error) return e;
    throw e;
  }
}

/** Runs `statement` as `principal` and keeps it: its first row's first value. */
async function act(principal: Principal, statement: SQL): Promise<unknown> {
  return withRequestContext(principal, {}, async ({ tx }) => {
    const rows = (await tx.execute(statement)) as unknown as Record<string, unknown>[];
    const first = rows[0];
    return first === undefined ? undefined : Object.values(first)[0];
  });
}

type PgError = Error & { code?: string; constraint_name?: string };
const pgOf = (e: unknown): PgError | undefined =>
  e instanceof Error ? (e.cause instanceof Error ? e.cause : e) : undefined;
const codeOf = (e: unknown): string | undefined => pgOf(e)?.code;
const constraintOf = (e: unknown): string | undefined => pgOf(e)?.constraint_name;

/** A gate of company `e`'s flow. */
async function gateId(e: number, gate: string): Promise<string> {
  const rows = await asMigrator(
    (m) =>
      m<{ id: string }[]>`select id::text as id from subsidy_gates
        where application_id = ${application(e)} and gate = ${gate}`,
  );
  const found = rows[0]?.id;
  if (found === undefined) throw new Error(`no ${gate} gate`);
  return found;
}

/** Sets company `e`'s flow at `stage` (`cancelled` with its reason), every gate pending. */
async function setFlow(e: number, stage: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update subsidy_applications
                  set state = ${stage}, cancel_reason = ${stage === 'cancelled' ? 'pack suite' : null},
                      subsidy_credited_on = ${stage === 'completed' ? '2098-01-01' : null}
                where id = ${application(e)}`;
      await tx`update subsidy_gates
                  set state = 'pending', submitted_at = null, submitted_by = null, decided_at = null,
                      decided_by = null, rejection_reason = null
                where application_id = ${application(e)}`;
    }),
  );
}

const request = (gate: string, reason = 'prepared'): SQL =>
  sql`select app.request_discom_pack(${gate}::uuid, ${reason}) as id`;
const attach = (e: number, pack: string, file: string): SQL =>
  sql`select app.attach_discom_pack(${e}::smallint, ${pack}::uuid, ${file}::uuid) as attached`;
const forPrint = (pack: string): SQL =>
  sql`select app.discom_pack_for_print(${pack}::uuid) as pack`;

/** A file of company `e` as the migrator writes it: a pack's PDF unless `purpose` says otherwise. */
async function makeFile(
  e: number,
  options: { purpose?: string; status?: string } = {},
): Promise<string> {
  const file = nextId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${file}, ${e}, ${options.purpose ?? 'discom_pack_pdf'}, 'packs', ${`packs/${file}`},
              'pack suite pack', 'application/pdf', 1, ${'e'.repeat(64)}, ${options.status ?? 'ready'},
              ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
  return file;
}

/** A pack of company `e`'s portal registration gate, asked for by its manager. */
async function newPack(e = 1): Promise<string> {
  await setFlow(e, 'portal_registration');
  const pack = await act(manager(e), request(await gateId(e, 'portal_registration')));
  if (typeof pack !== 'string') throw new Error('no pack');
  return pack;
}

/** The suite's packs, and the suite's pack files, `principal` reads on a pool. */
async function visible(principal: Principal, reader: boolean): Promise<[number, number]> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const packs = (await tx.execute(
        sql`select 1 from discom_packs where project_id::text like ${like}`,
      )) as unknown as unknown[];
      const files = (await tx.execute(
        sql`select 1 from files where id::text like ${like} and purpose = 'discom_pack_pdf'`,
      )) as unknown as unknown[];
      return [packs.length, files.length];
    },
    { reader },
  );
}

describe('reads', () => {
  it('a pack and its file are the project’s readers’, on both pools, and nobody else’s', async () => {
    const pack = await newPack(1);
    // A pack's PDF no pack names yet, beside the one attached: read by nobody but the worker.
    await makeFile(1);
    const file = await makeFile(1);
    expect(await act(worker(1), attach(1, pack, file))).toBe(true);
    const otherPack = await newPack(2);
    expect(otherPack).toBeTypeOf('string');
    for (const reader of [false, true]) {
      // Company 1: one pack (its file); the manager, the engineer on it and the company's readers.
      expect(await visible(manager(1), reader)).toEqual([1, 1]);
      expect(await visible(engineer(1), reader)).toEqual([1, 1]);
      expect(await visible(actingAs('accounts', 1, STRANGER), reader)).toEqual([1, 1]);
      // An engineer on no project, a role without projects.read, another company's manager.
      expect(await visible(actingAs('field_engineer', 1, STRANGER), reader)).toEqual([0, 0]);
      expect(await visible(actingAs('tele_caller_cc', 1, STRANGER), reader)).toEqual([0, 0]);
      expect(await visible(manager(2), reader)).toEqual([1, 0]);
      // The pack names the customer and the site: never an agent (the orchestrator holds
      // projects.read with no customer grant, the chief holds both), never a voice session of
      // the project's own manager, and never a project reader without the customer read.
      expect(await visible(principalFor('agent:orchestrator', [1]), reader)).toEqual([0, 0]);
      expect(await visible(principalFor('agent:chief', [1]), reader)).toEqual([0, 0]);
      expect(await visible(voiceOf(manager(1)), reader)).toEqual([0, 0]);
      const noCustomer: Principal = {
        ...manager(1),
        permissions: manager(1).permissions.filter((g) => g.key !== 'crm.account.read'),
      };
      expect(await visible(noCustomer, reader)).toEqual([0, 0]);
    }
    // The worker reads every pack file of its company, attached or not.
    expect((await visible(worker(1), false))[1]).toBe(2);
    // With no request context, nothing.
    const [packs] = await withoutContext<{ n: number }>(
      sql`select count(*)::int as n from discom_packs where project_id::text like ${like}`,
    );
    expect(packs?.n).toBe(0);
  });
});

describe('writes', () => {
  it('no request role inserts, updates or removes a pack', async () => {
    const pack = await newPack(1);
    const gate = await gateId(1, 'portal_registration');
    const file = await makeFile(1);
    for (const who of [actingAs('executive', 1, MANAGER), manager(1), worker(1)]) {
      for (const statement of [
        sql`insert into discom_packs (id, entity_id, project_id, gate_id, gate, reason, requested_by)
            values (${newId()}, 1, ${project(1)}, ${gate}, 'portal_registration', 'prepared', ${MANAGER})
            returning id`,
        sql`update discom_packs set state = 'ready', file_id = ${file}, ready_at = now()
             where id = ${pack} returning id`,
        sql`delete from discom_packs where id = ${pack} returning id`,
      ]) {
        expect(codeOf(await trial(who, statement))).toBe('42501');
      }
    }
  });
});

describe('the request definer', () => {
  it('adds a pack for a person who writes the project, at the gate’s stage, in any state of the gate', async () => {
    await setFlow(1, 'portal_registration');
    const gate = await gateId(1, 'portal_registration');
    const pack = await trial(engineer(1), request(gate));
    expect(pack).toBeTypeOf('string');
    expect(await trial(manager(1), request(gate))).toBeTypeOf('string');
    // A pack for a sending is asked once the gate is sent.
    expect(codeOf(await trial(manager(1), request(gate, 'submitted')))).toBe('42501');
    expect(constraintOf(await trial(manager(1), request(gate, 'later')))).toBe(
      'discom_packs_reason_check',
    );
    // Another gate of the flow is not at its stage.
    expect(constraintOf(await trial(manager(1), request(await gateId(1, 'feasibility'))))).toBe(
      'subsidy_gate_not_at_stage',
    );
  });

  it('refuses an agent, the platform, a standard project, an ended flow and another company', async () => {
    await setFlow(1, 'portal_registration');
    const gate = await gateId(1, 'portal_registration');
    expect(codeOf(await trial(actingAs('agent:orchestrator', 1, STRANGER), request(gate)))).toBe(
      '42501',
    );
    expect(codeOf(await trial(worker(1), request(gate)))).toBe('42501');
    expect(constraintOf(await trial(manager(1), request(standardGate)))).toBe(
      'subsidy_flow_standard',
    );
    expect(codeOf(await trial(manager(2), request(gate)))).toBe('42501');
    expect(codeOf(await trial(actingAs('field_engineer', 1, STRANGER), request(gate)))).toBe(
      '42501',
    );
    expect(codeOf(await trial(actingAs('accounts', 1, STRANGER), request(gate)))).toBe('42501');
    for (const ended of ['cancelled', 'completed']) {
      await setFlow(1, ended);
      expect(constraintOf(await trial(manager(1), request(gate)))).toBe('discom_pack_flow_ended');
    }
  });
});

describe('the attach definer', () => {
  it('takes only the worker’s ready pack PDF of the pack’s company, once', async () => {
    const pack = await newPack(1);
    const file = await makeFile(1);
    // Only files.process.
    expect(codeOf(await trial(manager(1), attach(1, pack, file)))).toBe('42501');
    // The company must be the request's.
    expect(codeOf(await trial(worker(2), attach(1, pack, file)))).toBe('42501');
    // Another purpose, a file not ready, another company's file, and a pack of another company.
    expect(
      await trial(worker(1), attach(1, pack, await makeFile(1, { purpose: 'challan_pdf' }))),
    ).toBe(false);
    expect(await trial(worker(1), attach(1, pack, await makeFile(1, { status: 'pending' })))).toBe(
      false,
    );
    const elsewhere = await makeFile(2);
    expect(await trial(worker(1), attach(1, pack, elsewhere))).toBe(false);
    expect(
      await trial(
        principalFor('system:workers', [1, 2], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
        attach(2, pack, elsewhere),
      ),
    ).toBe(false);
    // Attached once; the same file again changes nothing; another file is refused.
    expect(await act(worker(1), attach(1, pack, file))).toBe(true);
    const ready = async () =>
      asMigrator(
        (m) =>
          m<{ state: string; file: string; at: Date }[]>`select state, file_id::text as file,
            ready_at as at from discom_packs where id = ${pack}`,
      );
    const before = await ready();
    expect(before[0]?.state).toBe('ready');
    expect(before[0]?.file).toBe(file);
    expect(await act(worker(1), attach(1, pack, file))).toBe(true);
    expect(await ready()).toEqual(before);
    expect(await trial(worker(1), attach(1, pack, await makeFile(1)))).toBe(false);
    // A file another pack names goes on no second pack.
    const second = await newPack(1);
    expect(await trial(worker(1), attach(1, second, file))).toBe(false);
  });
});

describe('the print definer', () => {
  it('is the worker’s, of its own company only', async () => {
    const pack = await newPack(1);
    expect(codeOf(await trial(manager(1), forPrint(pack)))).toBe('42501');
    expect(codeOf(await trial(actingAs('executive', 1, MANAGER), forPrint(pack)))).toBe('42501');
    expect(constraintOf(await trial(worker(2), forPrint(pack)))).toBe('discom_pack_missing');
    expect(await trial(worker(1), forPrint(pack))).toMatchObject({ id: pack, entityId: 1 });
  });

  it('carries no identity digit and no price, rate or cost', async () => {
    const pack = await newPack(1);
    const { requestedAt, ...rest } = (await trial(worker(1), forPrint(pack))) as Record<
      string,
      unknown
    >;
    // When it was asked for is a time to the microsecond, whose digits may be anything, as an
    // id's may: it is a time and nothing else, and the figures are looked for in all the rest.
    expect(requestedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?\+00:00$/);
    const json = JSON.stringify(rest);
    expect(json).toContain('pack suite panel');
    expect(withoutIds(rest)).not.toContain(LAST4);
    expect(withoutIds(rest)).not.toContain(PRICE.split('.')[0]);
    for (const word of ['price', 'rate', 'cost', 'value', 'amount', 'total', 'last4', 'kind']) {
      expect(json.toLowerCase()).not.toContain(`"${word}`);
    }
  });
});
