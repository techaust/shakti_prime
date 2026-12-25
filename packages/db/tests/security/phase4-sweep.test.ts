import {
  COST_PERMISSIONS,
  hasGrant,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type RoleKey,
  newId,
} from '@shakti/contracts';
import { getTableName, is, sql, type SQL } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as attendanceExpenses from '../../src/schema/attendance-expenses';
import * as discomPacks from '../../src/schema/discom-packs';
import * as documentCollection from '../../src/schema/document-collection';
import * as documents from '../../src/schema/documents';
import * as featureFlags from '../../src/schema/feature-flags';
import * as fieldJobs from '../../src/schema/field-jobs';
import * as handover from '../../src/schema/handover';
import * as loans from '../../src/schema/loans';
import * as mobileDevices from '../../src/schema/mobile-devices';
import * as projectQc from '../../src/schema/project-qc';
import * as projects from '../../src/schema/projects';
import * as schedule from '../../src/schema/schedule';
import * as subsidy from '../../src/schema/subsidy';
import * as visitOffers from '../../src/schema/visit-offers';
import {
  AGENT_MATRIX,
  OWN_COMPANY,
  OWN_CUSTOMER,
  PHASE5_RECORDS,
  REFUSED,
  SWEEP_POOLS,
  SWEEP_PUSH_TOKEN,
  SWEEP_RECORDS,
  SWEEP_VOICE_NOTES_BEFORE,
  addSweepRecords,
  argumentFor,
  asMigrator,
  asPrincipalOn,
  callDefiner,
  closeDb,
  createTestUser,
  definerShapes,
  definersNaming,
  didNothing,
  entityMatrixFixture,
  forbiddenFields,
  matrixId,
  observeTables,
  ownProject,
  principalFor,
  removeEntityMatrixFixture,
  sweepPrincipals,
  withoutContextOn,
  withoutGrants,
  type EntityMatrixFixture,
  type SweepDefinerShape,
  type SweepObserved,
  type SweepOutcome,
  type SweepPool,
  type SweepPrincipal,
  type SweepRecords,
  type SweepTable,
} from '../../src/testing/index';

// G4's isolation sweep over Phase 4's tables, views and definers under row security (SECURITY §11
// items 1 to 3, 7 and 8; docs/runs/phase4/g4-phase4-exit.md point 1). It reads, on both request
// pools, as every seeded role acting in company 1 as a person on nothing, every agent principal,
// the workers principal and voice sessions, and as a Field Engineer on one project of company 1.
// It holds four lines over every Phase 4 table: nothing of another company; a sensitive document,
// its file and an identity document's last four digits only with documents.sensitive.read; a cost
// line only with finance.cost.read, never by an agent; and a Field Engineer reads only their own
// projects' records. With no settings every table answers nothing and every definer refuses or
// answers nothing. The rows are the role × company matrix's fixture (entity-matrix-fixture.ts),
// which this file reuses rather than copies: in each company the owner's project (a Field
// Engineer, the fixture's second person, is on it) and a PM Surya Ghar project nobody else is on.
// Completeness guards fail when a Phase 4 table, a definer naming one, or a view is left out.

/** The Phase 4 schema modules (docs/03-roadmap-appendix/phase4.md §3), in slice order. */
const PHASE4_MODULES = {
  projects, // J1
  loans, // J2
  documents, // J3
  mobileDevices, // F1
  featureFlags, // F1
  subsidy, // J4
  schedule, // J5
  projectQc, // J6
  documentCollection, // J7
  visitOffers, // J9
  discomPacks, // J10
  fieldJobs, // F3
  attendanceExpenses, // F4
  handover, // J11
} as const;

/** The tables the modules declare, read through their exports. */
function moduleTables(): string[] {
  const names = new Set<string>();
  for (const module of Object.values(PHASE4_MODULES)) {
    for (const value of Object.values(module)) {
      if (is(value, PgTable)) names.add(getTableName(value));
    }
  }
  return [...names].sort();
}

// Each Phase 4 table's rule (`SweepTable`, packages/db/src/testing/sweep.ts): its `own` scope for a
// Field Engineer, its company column, its sensitive rows and whether it is a cost table.
const project = ownProject;
const COMPANY = OWN_COMPANY;
const CUSTOMER = OWN_CUSTOMER;
const employeeOf = (person: string) =>
  sql`x.employee_id in (select e.id from employees e where e.user_id = ${person}::uuid)`;

const TABLES: Readonly<Record<string, SweepTable>> = {
  // J1
  project_flow_templates: { own: COMPANY },
  projects: { own: project('id') },
  project_assignments: { own: project() },
  project_milestones: { own: project() },
  // J2
  lenders: { own: COMPANY },
  customer_loans: { own: CUSTOMER },
  // J3
  document_requirements: { own: COMPANY },
  documents: { own: CUSTOMER, sensitive: sql`x.sensitive` },
  identity_documents: { own: CUSTOMER, sensitive: sql`true` },
  // F1
  mobile_devices: {
    own: { kind: 'person', mine: (p) => sql`x.user_id = ${p}::uuid` },
    entity: null,
  },
  feature_flags: { own: COMPANY },
  // J4
  subsidy_applications: { own: project() },
  subsidy_gates: { own: project() },
  subsidy_gate_events: { own: project() },
  // J5
  crews: { own: COMPANY },
  crew_members: { own: COMPANY },
  schedule_slots: { own: project() },
  unavailability: { own: { kind: 'person', mine: (p) => sql`x.person_id = ${p}::uuid` } },
  // J6
  checklists: { own: COMPANY },
  qc_inspections: { own: project() },
  project_cost_lines: { own: project(), cost: true },
  // J7
  document_requests: { own: project() },
  // A queue line for whoever files (design §7.5): it holds no number and no picture. What an
  // identity paper hides is its masked copy, which the sensitive files' case reads below.
  document_intakes: { own: project() },
  document_settings: { own: COMPANY },
  // J9
  visit_offers: { own: project() },
  // J10
  discom_packs: { own: project() },
  // F3
  surveys: { own: project() },
  survey_photos: { own: project() },
  project_signatures: { own: project() },
  // F4
  attendance_sites: { own: COMPANY },
  attendance_events: { own: { kind: 'person', mine: employeeOf } },
  expense_claims: { own: { kind: 'person', mine: employeeOf } },
  expense_lines: {
    own: {
      kind: 'person',
      mine: (p) =>
        sql`x.claim_id in (select c.id from expense_claims c
                            where c.employee_id in (select e.id from employees e
                                                     where e.user_id = ${p}::uuid))`,
    },
  },
  // J11
  project_handovers: { own: project() },
  cmc_register: { own: project() },
};

/**
 * The Phase 4 file purposes only a person reads (`app.file_purpose_grant()` and their own
 * policies): a customer's signature, a DISCOM pack and a handover kit (each naming the customer),
 * and a person's own selfie and receipt. An agent reads a survey or quality photo, or a masked
 * customer document that is not sensitive, only as its project grants give (the matrix's rules);
 * a sensitive one never (the test above).
 */
const PEOPLE_ONLY_FILE_PURPOSES = [
  'signature',
  'discom_pack_pdf',
  'handover_kit_pdf',
  'attendance_selfie',
  'expense_receipt',
] as const;

let fx: EntityMatrixFixture;

/** A project's own records, which the definers' arguments name (none: a fresh id). */
interface ProjectRecords {
  project: string;
  account: string | null;
  order: string | null;
  slot: string | null;
  gate: string | null;
  cmc: string | null;
  intake: string | null;
  dispatch: string | null;
  /** A file filed on the project's customer, sensitive where one is. */
  file: string | null;
}
let records: { A: ProjectRecords; B: ProjectRecords };

async function recordsOf(projectId: string): Promise<ProjectRecords> {
  return asMigrator(async (m) => {
    const [r] = await m<Omit<ProjectRecords, 'project'>[]>`
      select p.account_id::text as account, p.sales_order_id::text as "order",
             (select s.id::text from schedule_slots s where s.project_id = p.id limit 1) as slot,
             (select g.id::text from subsidy_gates g where g.project_id = p.id limit 1) as gate,
             (select c.id::text from cmc_register c where c.project_id = p.id limit 1) as cmc,
             (select i.id::text from document_intakes i where i.project_id = p.id limit 1) as intake,
             (select d.id::text from dispatches d where d.sales_order_id = p.sales_order_id
               limit 1) as dispatch,
             (select d.file_id::text from documents d
               where d.account_id = p.account_id and d.entity_id = p.entity_id
                 and d.file_id is not null
               order by d.sensitive desc limit 1) as file
        from projects p where p.id = ${projectId}`;
    if (r === undefined) throw new Error(`no project ${projectId}`);
    return { project: projectId, ...r };
  });
}
/** Company 1's two projects: the owner's (project A, the member engineer on it) and project B. */
let ids: {
  member: string;
  projectA: string;
  projectB: string;
  sensitiveFiles: string[];
  /** Company 1's salary sheet (HR4), which `app.salary_sheet_claims()` is called on. */
  sheet: string;
};

beforeAll(async () => {
  fx = await entityMatrixFixture();
  await addSweepRecords();
  // Somebody who left company 1 and can still sign in: whom `app.close_left_sign_ins()` is for.
  const gone = await createTestUser([{ entityId: 1, roleKey: 'store_manager' }]);
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on,
                                    created_by)
             values (${newId()}, 1, ${gone.id}, 'Gone', '2020-04-01', false, '2020-04-30', ${gone.id})`,
  );
  const per = (offset: number) =>
    `${fx.ownerId.slice(0, -4)}${((1 << 8) | offset).toString(16).padStart(4, '0')}`;
  const projectA = per(0x90);
  const projectB = per(0xd8);
  const sensitive = await asMigrator(
    (m) => m<{ file: string }[]>`
      select d.file_id::text as file from documents d
       where d.sensitive and d.file_id is not null
      union
      select i.masked_file_id::text from document_intakes i
       where i.sensitive and i.masked_file_id is not null`,
  );
  const [sheet] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select x.id::text as id from salary_sheets x
       where x.entity_id = 1 and x.created_by = ${fx.ownerId} limit 1`,
  );
  if (sheet === undefined) throw new Error('no salary sheet of company 1 in the fixture');
  ids = {
    member: fx.otherUserId,
    projectA,
    projectB,
    sensitiveFiles: sensitive.map((s) => s.file),
    sheet: sheet.id,
  };
  records = { A: await recordsOf(projectA), B: await recordsOf(projectB) };
});

afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const PRINCIPALS: SweepPrincipal[] = sweepPrincipals(1);

/** A Field Engineer of company 1 on the owner's project only (the fixture's second person). */
const memberEngineer = (): SweepPrincipal => {
  const engineer = PRINCIPALS.find((p) => p.label === 'field_engineer');
  if (engineer === undefined) throw new Error('no field engineer');
  return {
    label: 'field_engineer on project A',
    principal: { ...engineer.principal, id: ids.member },
  };
};

const holds = (principal: Principal, key: Parameters<typeof hasGrant>[1]) =>
  hasGrant(principal.permissions, key, 'own');
const isAgent = (principal: Principal) => principal.kind === 'agent';

describe('the sweep covers every Phase 4 table, definer and view (completeness guards)', () => {
  it('has a rule for every table a Phase 4 schema module declares', () => {
    expect(Object.keys(TABLES).sort()).toEqual(moduleTables());
  });

  it('lists every security-definer function that names a Phase 4 table, or it is closed to the request roles', async () => {
    const named = await definersNaming(Object.keys(TABLES));
    const open = named.filter((d) => d.app || d.reader).map((d) => d.fn);
    expect(open.filter((fn) => !(fn in DEFINERS))).toEqual([]);
    // One that names no Phase 4 table says so, and no other does.
    expect(
      Object.keys(DEFINERS).filter(
        (fn) => open.includes(fn) === (DEFINERS[fn]?.beside !== undefined),
      ),
    ).toEqual([]);
    const closed = named.filter((d) => !d.app && !d.reader).map((d) => d.fn);
    expect(closed.sort()).toEqual(Object.keys(CLOSED).sort());
  });

  it('lists every view in public (Phase 4 made none; a new one must join the sweep)', async () => {
    const views = await withoutContextOn<{ name: string }>(
      'app_user',
      sql`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('v', 'm') order by 1`,
    );
    expect(views.map((v) => v.name)).toEqual(Object.keys(VIEWS));
    for (const pool of SWEEP_POOLS) {
      for (const view of Object.keys(VIEWS)) {
        const [row] = await withoutContextOn<{ n: number }>(
          pool,
          sql`select count(*)::int as n from ${sql.identifier(view)}`,
        );
        expect({ view, pool, rows: row?.n }).toEqual({ view, pool, rows: 0 });
      }
    }
  });

  it('no agent principal holds documents.sensitive.read or finance.cost.read', () => {
    for (const [agent, grants] of Object.entries(AGENT_MATRIX)) {
      const keys = grants.map((g) => g.key);
      expect(keys.length, agent).toBeGreaterThan(0);
      expect(keys, agent).not.toContain('documents.sensitive.read');
      expect(keys, agent).not.toContain('finance.cost.read');
    }
  });
});

/**
 * Every view in public, with the phase whose sweep reads it. Phase 4 made none; each must answer
 * nothing with no settings.
 */
const VIEWS: Readonly<Record<string, { phase: number; of: string }>> = {
  // TC3's review queue of the Tally vouchers no payment links, `security_invoker` (G5's sweep).
  unlinked_vouchers: { phase: 5, of: 'TC3' },
};

/** What `who` sees of every Phase 4 table on `pool`, against the four lines. */
const observe = (who: SweepPrincipal, pool: SweepPool): Promise<SweepObserved[]> =>
  observeTables(who.principal, pool, TABLES);

describe.each(SWEEP_POOLS)('every Phase 4 table on the %s pool', (pool) => {
  it('answers nothing with no settings at all (fail closed)', async () => {
    for (const table of Object.keys(TABLES)) {
      const [row] = await withoutContextOn<{ n: number }>(
        pool,
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, rows: row?.n }).toEqual({ table, rows: 0 });
    }
  });

  it.each(PRINCIPALS.map((p) => [p.label, p] as const))(
    'as %s acting in company 1: nothing of another company, no sensitive document or cost line without its grant',
    async (_label, who) => {
      const problems: unknown[] = [];
      for (const seen of await observe(who, pool)) {
        const rule = TABLES[seen.table];
        if (seen.otherCompany !== 0) problems.push({ ...seen, line: 'another company' });
        const sensitiveOk =
          holds(who.principal, 'documents.sensitive.read') && !isAgent(who.principal);
        if (seen.sensitive !== 0 && !sensitiveOk) {
          problems.push({ ...seen, line: 'sensitive without documents.sensitive.read' });
        }
        const costOk = holds(who.principal, 'finance.cost.read') && !isAgent(who.principal);
        if (rule?.cost === true && seen.total !== 0 && !costOk) {
          problems.push({ ...seen, line: 'cost line without finance.cost.read' });
        }
      }
      expect(problems).toEqual([]);
    },
  );

  it.each([
    ['a Field Engineer on no project', () => PRINCIPALS.find((p) => p.label === 'field_engineer')],
    ['a Field Engineer on project A', memberEngineer],
    [
      'a Field Engineer in a voice session',
      () => PRINCIPALS.find((p) => p.label === 'voice:field_engineer'),
    ],
  ] as const)('%s reads only their own projects, customers and records', async (_label, of) => {
    const who = of();
    if (who === undefined) throw new Error('no such principal');
    const problems = (await observe(who, pool)).filter((s) => s.outsideOwn !== 0);
    expect(problems).toEqual([]);
  });

  it('the Field Engineer on project A reads project A and nothing of project B', async () => {
    const who = memberEngineer();
    const seen = await asPrincipalOn(who.principal, pool, async ({ tx }) => {
      const rows = (await tx.execute(sql`
        select (select count(*)::int from projects where id = ${ids.projectA}) as a,
               (select count(*)::int from projects where id = ${ids.projectB}) as b,
               (select count(*)::int from project_milestones where project_id = ${ids.projectA}) as "aSteps",
               (select count(*)::int from subsidy_gates where project_id = ${ids.projectB}) as "bGates",
               (select count(*)::int from cmc_register where project_id = ${ids.projectB}) as "bCmc",
               (select count(*)::int from discom_packs where project_id = ${ids.projectB}) as "bPacks"`)) as unknown as Record<
        string,
        number
      >[];
      return rows[0];
    });
    expect(seen).toEqual({ a: 1, b: 0, aSteps: 1, bGates: 0, bCmc: 0, bPacks: 0 });
  });

  it('a sensitive customer document’s file is read only with documents.sensitive.read, never by an agent', async () => {
    expect(ids.sensitiveFiles.length).toBeGreaterThan(0);
    const problems: unknown[] = [];
    for (const who of [...PRINCIPALS, memberEngineer()]) {
      const seen = await asPrincipalOn(who.principal, pool, async ({ tx }) => {
        const rows = (await tx.execute(sql`
          select count(*)::int as n from files
           where id::text = any(string_to_array(${ids.sensitiveFiles.join(',')}, ','))`)) as unknown as {
          n: number;
        }[];
        return rows[0]?.n ?? 0;
      });
      // The workers principal reads every upload's record to check and mask it (`files.process`,
      // ADR 0020): the record, never a document's row nor its last four digits.
      const ok =
        (holds(who.principal, 'documents.sensitive.read') && !isAgent(who.principal)) ||
        holds(who.principal, 'files.process');
      if (seen !== 0 && !ok) problems.push({ who: who.label, files: seen });
    }
    expect(problems).toEqual([]);
  });

  it('no agent reads a Phase 4 file only people read: a signature, a pack, a kit, a selfie, a receipt', async () => {
    const problems: unknown[] = [];
    for (const who of PRINCIPALS.filter((p) => isAgent(p.principal))) {
      const seen = await asPrincipalOn(who.principal, pool, async ({ tx }) => {
        const rows = (await tx.execute(sql`
          select purpose, count(*)::int as n from files
           where purpose = any(${`{${PEOPLE_ONLY_FILE_PURPOSES.join(',')}}`}::text[])
           group by purpose`)) as unknown as { purpose: string; n: number }[];
        return rows;
      });
      if (seen.length > 0) problems.push({ who: who.label, seen });
    }
    expect(problems).toEqual([]);
  });
});

describe('mobile_devices: the phones’ sync columns and their secrets', () => {
  it('app_user and app_reader read the sync columns and never a token, a hash or the push token', async () => {
    const rows = await withoutContextOn<{
      column: string;
      app: boolean;
      reader: boolean;
      update: boolean;
    }>(
      'app_user',
      sql`select a.attname as column,
                 has_column_privilege('app_user', 'mobile_devices', a.attname, 'SELECT') as app,
                 has_column_privilege('app_reader', 'mobile_devices', a.attname, 'SELECT') as reader,
                 has_column_privilege('app_user', 'mobile_devices', a.attname, 'UPDATE') as update
            from pg_attribute a
           where a.attrelid = 'public.mobile_devices'::regclass and a.attnum > 0
             and not a.attisdropped
           order by 1`,
    );
    const by = new Map(rows.map((r) => [r.column, r]));
    for (const column of [
      'last_synced_at',
      'sync_failures',
      'sync_failing_since',
      'photos_waiting',
      'oldest_photo_at',
      'commands_waiting',
      'status_reported_at',
    ]) {
      expect(by.get(column), column).toEqual({ column, app: true, reader: true, update: false });
    }
    for (const column of [
      'refresh_token_hash',
      'previous_refresh_token_hash',
      'refresh_family_id',
      'push_token',
    ]) {
      expect(by.get(column), column).toEqual({ column, app: false, reader: false, update: false });
    }
  });
});

// ---- definers ----------------------------------------------------------------------------------

/**
 * Every security-definer function a request role may call whose body names a Phase 4 table, with
 * what it is for. Each is called by the sweep with arguments naming company 1's records (by its
 * parameters' names), and must refuse or answer nothing with no settings, to a Field Engineer
 * on none of those records, to a person acting only in company 2, and (where `people`) to every
 * agent and voice session. A definer whose answer is the same to every caller (no record of a
 * project, customer or person in it) says so in `open`, with its reason.
 */
interface DefinerRule {
  /** The slice it came with, or what it is. */
  of: string;
  /** Read by people only: every agent and voice session is refused or answered nothing. */
  people?: true;
  /** With `people`: a person's voice session, which holds their grants, is answered too: the reason. */
  voice?: string;
  /** An answer that names no record: the reason it may answer anyone in the company. */
  open?: string;
  /**
   * A policy's helper that answers yes or no of a record of the request's companies (the policy
   * that calls it has already read the row's company): held across companies and with no
   * settings, with its reason.
   */
  helper?: string;
  /** SQLSTATEs other than `REFUSED` it may refuse with, each with its reason. */
  refusals?: Readonly<Record<string, string>>;
  /**
   * The control: whom it is for (a sweep principal's label, or `owner:<role>`, the fixture's owner
   * of company 1 in that role; the Executive by default; `onChat`, an agent bound to the sweep
   * customer's chat), answered a row of company 1's or writing one, or refused past its permission
   * check for the reason `refused` names (its SQLSTATE and message, never `REFUSED`, which the
   * check itself gives).
   */
  control?: { by?: string; onChat?: true; refused?: { code: string; message: RegExp } };
  /**
   * It asks for no permission, but answers of the caller's own records or of what they did: the
   * reason. A person who holds no permission is still answered; nobody else's rule changes.
   */
  noGrant?: string;
  /**
   * It answers a Field Engineer on a project or record that is not theirs too: the reason. The
   * other cases still hold it.
   */
  engineers?: string;
  /** It watches the whole group in one run, whichever companies it runs in: the reason. */
  group?: string;
  /** It names no Phase 4 table, so the completeness guard does not ask for it: why it is here. */
  beside?: string;
  /** Arguments by position, where the default by name and type does not reach its check. */
  args?: (records: SweepRecords) => Readonly<Record<number, SQL>>;
}
const uuid = (id: string): SQL => sql`${id}::uuid`;
/** When the sweep's visit starts (`sweep-records.ts`): tomorrow in India at ten. */
const VISIT_START: SQL = sql`((((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata') + interval '10 hours')`;

/**
 * The definers that name a Phase 4 table and that no request role may call, so no call of the sweep
 * reaches them: why each checks no caller of its own. The guard above fails when one is opened to a
 * request role, and when a new one is not here.
 */
const CLOSED: Readonly<Record<string, string>> = {
  'app.discom_pack_records(uuid)':
    'J10: a gate’s records, for the pack’s printer and its preview, which check their callers',
  'app.erase_privacy_people(smallint,uuid,uuid,uuid[],uuid[],uuid[],uuid[],uuid[])':
    'DP1: a part of app.erase_privacy_subject(), which checks its caller',
  'app.erase_privacy_projects(smallint,uuid[],uuid[],uuid[],uuid[],uuid[],uuid[],uuid[],uuid[],uuid[],uuid[])':
    'DP1: a part of app.erase_privacy_subject(), which checks its caller',
  'app.files_held(smallint)':
    'the files’ hourly sweep: whether a legal hold is on, for the definers that check their caller',
  'app.files_named(uuid[])':
    'the files’ hourly sweep: the files a record names, for the definers that check their caller',
  'app.goes_on_visits(uuid)':
    'HR1: a part of the definers of a leave’s time away, which check their caller',
  'app.handover_certificate_file(uuid,text)':
    'J11: a certificate’s file, for the kit’s printer and its gaps, which check their callers',
  'app.job_costs_backfill(uuid[])': 'FN6: run once, by its migration',
  'app.may_open_project_papers(uuid)':
    'J10, J11: the check itself, which the preview and the gaps ask of their caller',
  'app.order_loan_gate_now(uuid)':
    'vs-stock: a loan’s answer, for app.order_loan_gate() and app.dispatch_waits_on_accounts(), which check their callers',
  'app.on_visit_board(uuid)':
    'HR1: a part of the definers of a leave’s time away, which check their caller',
  'app.sync_leave_unavailability(smallint,uuid[])':
    'HR1: a part of the definers of a leave’s time away, which check their caller',
};

const DEFINERS: Readonly<Record<string, DefinerRule>> = {
  'app.agent_note_reversal(smallint,text,uuid,timestamp with time zone)': {
    of: 'AU1',
    people: true,
    noGrant: 'a person undid the record, by a command that checked their grant for it',
    engineers: 'whoever undid the record notes it, on any project',
    control: { by: 'owner:executive' },
    args: () => ({
      1: sql`'crm.task.create'`,
      2: uuid(SWEEP_RECORDS.undoneTask),
      3: sql`now() - interval '1 day'`,
    }),
  },
  'app.anonymise_stale_leads(smallint,integer,uuid[],uuid[])': {
    of: 'the clean-up of old customers, which takes and holds the papers filed for them',
    control: { by: 'system:workers' },
    // No lead named: a run that finds nobody is still written down.
    args: () => ({ 1: sql`24`, 2: sql`'{}'::uuid[]`, 3: sql`'{}'::uuid[]` }),
  },
  'app.attach_discom_pack(smallint,uuid,uuid)': {
    of: 'J10, the render worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(matrixId(1, 0xdd)), 2: uuid(matrixId(1, 0xdc)) }),
  },
  'app.attach_handover_kit(smallint,uuid,uuid)': {
    of: 'J11, the render worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(matrixId(1, 0xdc)), 2: uuid(SWEEP_RECORDS.kitFile) }),
  },
  // It asks for a check-in of the caller's own, and nothing of the project.
  'app.attendance_open_visit(smallint,uuid,timestamp with time zone)': {
    of: 'F4',
    control: { by: 'owner:field_engineer' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.project), 2: sql`now()` }),
  },
  'app.cancel_order_project(smallint,uuid,text,timestamp with time zone)': {
    of: 'J1',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.cancelledOrderProject) }),
  },
  'app.cancel_visits_of_ended_project(smallint,uuid)': {
    of: 'fu-visits-end',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /the project has not ended/ },
    },
  },
  'app.cmc_reminders_run(smallint,date,integer,uuid,integer)': {
    of: 'J11',
    control: { by: 'system:workers' },
    args: () => ({ 3: sql`null::uuid` }),
  },
  'app.create_project(uuid,smallint,uuid,text,text,text,text,uuid,jsonb,boolean)': {
    of: 'J1',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /the order is not confirmed/ },
    },
    args: () => ({ 7: sql`null::uuid` }),
  },
  'app.discom_pack_for_print(uuid)': {
    of: 'J10',
    people: true,
    control: { by: 'system:workers', refused: { code: '23514', message: /DISCOM pack not found/ } },
  },
  // What a pack or a kit would lack, named to the people who could open it.
  'app.discom_pack_preview(uuid)': {
    of: 'J10',
    people: true,
    control: { by: 'owner:project_manager' },
    // Project A is a standard project with no gate; project B is company 1's PM Surya Ghar one.
    args: () => ({ 0: sql`${records.B.gate}::uuid` }),
  },
  'app.dispatch_arrive(uuid,uuid)': {
    of: 'F3',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.arriving), 1: uuid(matrixId(1, 0xc8)) }),
    refusals: {
      '23514':
        'a delivery it cannot read is missing to it (the stock rule answers dispatch_missing)',
    },
  },
  'app.document_intake_classified(uuid,text,numeric,text,text,uuid,numeric)': {
    of: 'J7',
    control: {
      by: 'system:workers',
      refused: { code: '40001', message: /the document moved meanwhile/ },
    },
  },
  'app.document_intake_facts(uuid)': { of: 'J7', control: { by: 'system:workers' } },
  'app.document_intake_file_by_person(uuid,text,text,uuid)': {
    of: 'J7',
    people: true,
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /only a clean, masked copy is filed/ },
    },
  },
  'app.document_intake_masked(uuid,uuid,text,text,text,integer,text)': {
    of: 'J7',
    control: {
      by: 'system:workers',
      refused: { code: '40001', message: /the document moved meanwhile/ },
    },
  },
  'app.document_intake_receive(uuid)': {
    of: 'J7',
    control: { by: 'system:workers' },
    args: () => ({ 0: uuid(matrixId(1, 0xd1)) }),
  },
  'app.document_intake_reject(uuid,text)': {
    of: 'J7',
    people: true,
    control: { by: 'owner:project_manager' },
  },
  'app.document_intake_scanned(uuid,boolean)': {
    of: 'J7',
    control: {
      by: 'system:workers',
      refused: { code: '40001', message: /the document moved meanwhile/ },
    },
  },
  'app.documents_missing(smallint,uuid,uuid,text,text)': {
    of: 'J3',
    args: () => ({
      1: uuid(SWEEP_RECORDS.account),
      2: uuid(SWEEP_RECORDS.project),
      3: sql`'standard'`,
    }),
  },
  'app.documents_request_check(uuid)': { of: 'J7' },
  'app.documents_request_deliver(uuid,jsonb)': {
    of: 'J7',
    control: {
      by: 'system:workers',
      refused: { code: '23514', message: /a request takes the list as its one value/ },
    },
  },
  'app.erase_privacy_subject(smallint,uuid)': {
    of: 'DP1, and what an erasure left waiting for an order',
    control: {
      by: 'owner:executive',
      refused: { code: 'P0002', message: /privacy request .* not found/ },
    },
  },
  'app.drop_voice_note(smallint,uuid)': {
    of: 'the voice notes’ hourly sweep',
    beside: 'it writes that a customer’s voice note is removed',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.voiceNoteFile) }),
  },
  'app.expense_claim_cost_entries(uuid)': {
    of: 'FN5',
    control: { by: 'owner:accounts' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.approvedClaim) }),
  },
  'app.expense_claimants(uuid[])': {
    of: 'FN5',
    args: () => ({ 0: sql`array[${uuid(SWEEP_RECORDS.approvedClaim)}]` }),
  },
  'app.expense_reimburse_month(smallint,date)': {
    of: 'FN5',
    control: { by: 'owner:accounts' },
    // The approved claim is of 1989, so this month's run would pay it; a journey may have made
    // last month's.
    args: () => ({ 1: sql`'1990-01-31'::date` }),
  },
  'app.close_left_sign_ins(smallint,integer)': {
    of: 'the closing of the sign-ins of people who left, their phones included',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`1` }),
  },
  'app.field_alert_counts(timestamp with time zone,integer)': {
    of: 'G4, the jobs check',
    group: 'the hourly check’s phones, uploads and reminders, with platform.jobs.check:all',
    control: { by: 'system:workers' },
  },
  'app.file_is_filed(uuid)': {
    of: 'J3',
    helper:
      'whether a file of the company is filed, for the files policy (its uploader reads it until then)',
  },
  'app.file_is_sensitive(uuid)': {
    of: 'J3',
    helper:
      'whether a file of the company was filed as an identity or bank paper, for the files policy',
  },
  'app.forget_phone_push_tokens(smallint,text[])': {
    of: 'F5, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${SWEEP_PUSH_TOKEN}::text]` }),
  },
  'app.handover_kit_for_print(uuid)': {
    of: 'J11',
    people: true,
    control: {
      by: 'system:workers',
      refused: { code: '23514', message: /not visible to the printer/ },
    },
  },
  'app.handover_kit_gaps(uuid)': {
    of: 'J11',
    people: true,
    control: { by: 'owner:project_manager' },
  },
  'app.import_vendors_undo(smallint,uuid,uuid[])': {
    of: 'U1; it asks whether a project cost line names a vendor, and answers two counts and ids of the vendors it was given',
    people: true,
    control: { by: 'owner:executive' },
    args: () => ({
      1: uuid(SWEEP_RECORDS.vendorsImport),
      2: sql`array[${uuid(SWEEP_RECORDS.importedVendor)}]`,
    }),
  },
  'app.job_dispatches(uuid[])': {
    of: 'F3',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: sql`array[${uuid(SWEEP_RECORDS.project)}]` }),
  },
  'app.merge_customers(uuid,uuid,uuid,smallint,uuid)': {
    of: 'D1, the customer merge, which moves projects and papers too',
    people: true,
    control: { by: 'owner:executive' },
    // The sweep's customer, with its orders, projects and payments, into the fixture's.
    args: () => ({
      1: uuid(matrixId(1, 0x02)),
      2: uuid(SWEEP_RECORDS.account),
      4: sql`null::uuid`,
    }),
  },
  'app.phone_last_person(uuid)': {
    of: 'fu-phone-empty, a phone two people used',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.sharedPhone) }),
  },
  'app.phones_emptied_with_another(uuid)': {
    of: 'fu-phone-empty, a phone emptied with a colleague’s sign-in',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.engineer) }),
  },
  'app.next_document_no(smallint,text,text,text)': {
    of: 'the numbering',
    open: 'the next number of a series, read by whoever issues one in the company',
    control: { by: 'owner:project_manager' },
    args: () => ({ 1: sql`'project'`, 2: sql`'2098-99'`, 3: sql`'G4C'` }),
  },
  // AG3 names `projects.read` (a grant, not the table): the Executives and GMs a briefing goes to.
  'app.notice_briefing_people(smallint)': {
    of: 'AG3, the notify worker',
    control: { by: 'system:workers' },
  },
  'app.notice_cmc_people(smallint,uuid)': {
    of: 'J11, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.cmc) }),
  },
  'app.notice_dispatch_project_people(smallint,uuid)': {
    of: 'F5, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.delivery) }),
  },
  'app.notice_emptied_phone_people(smallint,uuid)': {
    of: 'fu-phone-empty, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.lostPhone) }),
  },
  'app.notice_loan_owner(smallint,uuid)': {
    of: 'J2, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.rejectedLoan) }),
  },
  'app.notice_phone_targets(smallint,uuid[])': {
    of: 'F5, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.person)}]` }),
  },
  'app.notice_project_people(smallint,uuid)': {
    of: 'J1, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.unvisitedProject) }),
  },
  'app.notice_site_missing_people(smallint,uuid)': {
    of: 'F4, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.unvisitedProject) }),
  },
  'app.notice_qc_submitter(smallint,uuid)': {
    of: 'F5, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.rejectedCheck) }),
  },
  'app.notice_visit_cancel_people(smallint,uuid,uuid)': {
    of: 'fu-visit-cancelled, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.unvisitedProject), 2: sql`null::uuid` }),
  },
  'app.notice_sla_people(smallint,uuid)': {
    of: 'AG2, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.alert) }),
  },
  'app.notice_visit_change_people(smallint,uuid,uuid[],uuid[],timestamp with time zone,uuid)': {
    of: 'vs-visits, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({
      1: uuid(SWEEP_RECORDS.visit),
      2: sql`array[${uuid(SWEEP_RECORDS.engineer)}]`,
      3: sql`'{}'::uuid[]`,
      4: sql`now()`,
      5: uuid(SWEEP_RECORDS.visit),
    }),
  },
  'app.notice_visit_people(smallint,uuid)': {
    of: 'F5, the notify worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.visit) }),
  },
  'app.people_not_going(smallint,uuid[])': {
    of: 'vs-visits, who can go on no visit any more, or not yet',
    control: { by: 'owner:project_manager' },
    // An id of nobody: whoever it names goes on no visit.
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.visit)}]` }),
  },
  'app.open_subsidy_flow(uuid,uuid)': {
    of: 'J4',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /a standard project has no subsidy flow/ },
    },
  },
  'app.hold_visit_project(smallint,uuid)': {
    of: 'fu-visits-end',
    control: { by: 'owner:project_manager' },
  },
  'app.hold_visit_reply_project(uuid)': {
    of: 'fu-visits-end',
    people: true,
    control: { by: 'owner:executive' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.endedReply) }),
  },
  'app.order_cancelled_project(smallint,uuid)': {
    of: 'J1',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.cancelledOrder) }),
  },
  'app.order_loan_gate(uuid)': {
    of: 'J2',
    beside: 'it answers by app.order_loan_gate_now(), which reads the loan',
  },
  'app.package_labels_due(text,timestamp with time zone,integer)': {
    of: 'the files’ hourly sweep',
    beside: 'it answers where a company’s package labels past their days are kept',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 0: sql`'matrix'`, 2: sql`50` }),
  },
  'app.package_labels_gone(smallint,uuid[],timestamp with time zone)': {
    of: 'the files’ hourly sweep',
    beside: 'it writes that a company’s package labels are deleted',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.labelSheet)}]` }),
  },
  'app.privacy_export_records(smallint,uuid,uuid)': {
    of: 'DP1',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.privacyRequest), 2: uuid(SWEEP_RECORDS.privacyFile) }),
  },
  'app.project_contacts(uuid[])': { of: 'F3' },
  'app.project_customers(uuid[])': { of: 'J1' },
  'app.project_dcr_problems(uuid)': { of: 'J8', args: () => ({ 0: uuid(ids.projectB) }) },
  'app.project_handover_serials(uuid)': {
    of: 'J11',
    args: () => ({ 0: uuid(SWEEP_RECORDS.project) }),
  },
  'app.project_is_mine(uuid)': {
    of: 'J1',
    noGrant: 'whether a project is the caller’s own, which each policy asks beside its grant',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.project) }),
  },
  'app.project_milestone_sends(uuid)': {
    of: 'J11',
    args: () => ({ 0: uuid(SWEEP_RECORDS.project) }),
  },
  'app.project_missing_documents(uuid,text)': {
    of: 'J1, J3',
    args: () => ({ 0: uuid(SWEEP_RECORDS.project) }),
  },
  'app.project_order_facts(smallint,uuid)': { of: 'J1', control: { by: 'system:workers' } },
  'app.project_qc_signed_off(uuid,text)': {
    of: 'J6',
    args: () => ({ 0: uuid(SWEEP_RECORDS.project), 1: sql`'no_checklist'` }),
  },
  // The record search's projects, by their number. The control is the fixture's owner, who has a
  // person's `principals` row (as for HR4's month below).
  'app.project_search_ids(text,real,integer)': {
    of: 'the record search',
    people: true,
    control: { by: 'owner:executive' },
    args: (r) => ({
      0: sql`${`MX1/PRJ/2098-99/000${r.project === ids.projectA ? '1' : '2'}`}::text`,
      1: sql`null::real`,
    }),
  },
  'app.project_changed_by(uuid,text,text[])': {
    of: 'the project screens',
    people: true,
    // No change of the matrix project is recorded, so the control is refused past its checks.
    control: {
      by: 'owner:project_manager',
      refused: { code: '22023', message: /unknown part of a project/ },
    },
    args: () => ({ 1: sql`'neither'`, 2: sql`array['ownerId']` }),
  },
  'app.projects_goods(uuid[])': { of: 'the project screens' },
  // The matrix project's survey has its site photo, so a project with no photo is asked about.
  'app.projects_missing_documents(uuid[])': {
    of: 'the project screens',
    args: () => ({ 0: sql`array[${uuid(SWEEP_RECORDS.project)}]` }),
  },
  'app.project_sla_alert_record(uuid,smallint,uuid,uuid,integer,integer)': {
    of: 'AG2',
    control: { by: 'owner:project_manager' },
    args: () => ({ 2: uuid(SWEEP_RECORDS.unvisitedProject), 3: uuid(SWEEP_RECORDS.unvisitedStep) }),
  },
  'app.recon_link(jsonb)': {
    of: 'TC3',
    control: {
      by: 'owner:accounts',
      refused: { code: '40001', message: /a person links a voucher waiting in the review queue/ },
    },
    args: () => ({
      0: sql`${JSON.stringify({ voucherId: matrixId(1, 0xc1), method: 'manual' })}::jsonb`,
    }),
  },
  'app.recon_ref_order(smallint,text,uuid)': {
    of: 'TC3',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`'sales_order'`, 2: uuid(SWEEP_RECORDS.order) }),
  },
  'app.record_project_handover(uuid,text,integer,timestamp with time zone)': {
    of: 'J11',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /not at its handover/ },
    },
    args: () => ({ 1: sql`'handover'` }),
  },
  'app.renew_cmc(uuid,integer,date)': {
    of: 'J11',
    control: { by: 'owner:project_manager' },
    args: () => ({ 0: uuid(matrixId(1, 0xdd)) }),
  },
  'app.request_discom_pack(uuid,text)': {
    of: 'J10',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /the subsidy flow has ended/ },
    },
    args: () => ({ 0: uuid(matrixId(1, 0xda)), 1: sql`'prepared'` }),
  },
  'app.request_handover_kit(smallint,uuid,timestamp with time zone)': {
    of: 'J11',
    control: {
      by: 'owner:project_manager',
      refused: { code: '23514', message: /the project has no handover/ },
    },
  },
  // HR4's month for the CA: the attendance it counts and the claims a version took, read only by a
  // person with `hr.export` in the company (`app.salary_sheet_caller()`), never an agent or a voice
  // session. The control is the fixture's owner: `app.request_is_person()` reads a person's own
  // principal row, which a sweep principal's fresh id has not.
  'app.salary_sheet_attendance(smallint,date)': {
    of: 'HR4',
    people: true,
    control: { by: 'owner:executive' },
    args: () => ({ 1: sql`'2098-02-28'::date` }),
  },
  'app.salary_sheet_claims(uuid)': {
    of: 'HR4',
    people: true,
    control: { by: 'owner:executive' },
    // A sheet that is not there is refused as its check refuses, so the call names company 1's.
    args: () => ({ 0: sql`${ids.sheet}::uuid` }),
  },
  'app.record_leave_unavailability(smallint,uuid)': {
    of: "J5, HR1's approved leave",
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(PHASE5_RECORDS.approvedLeave) }),
  },
  'app.retired_files_due(text,timestamp with time zone,integer)': {
    of: 'the files’ hourly sweep',
    beside: 'it answers where a company’s replaced proof pages and guides are kept',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 0: sql`'matrix'`, 2: sql`50` }),
  },
  'app.retired_files_gone(smallint,uuid[],timestamp with time zone)': {
    of: 'the files’ hourly sweep',
    beside: 'it writes that a company’s replaced file is deleted',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.retiredFile)}]` }),
  },
  'app.record_person_leave_unavailability(smallint,uuid,uuid)': {
    of: "J5, HR1's approved leave",
    control: { by: 'system:workers' },
    // The staff record or the person, exactly one of the two.
    args: () => ({ 1: uuid(PHASE5_RECORDS.managedEmployee), 2: sql`null::uuid` }),
  },
  'app.settle_leave_unavailability(smallint)': {
    of: "J5, HR1's approved leave",
    control: { by: 'system:workers' },
  },
  'app.leave_meeting_visit(smallint,uuid[],timestamp with time zone,timestamp with time zone)': {
    of: "J5, HR1's approved leave",
    // A visit on the fixture's day of approved leave.
    args: () => ({
      1: sql`array[${uuid(PHASE5_RECORDS.otherUser)}]`,
      2: sql`'2098-02-02T04:00:00Z'::timestamptz`,
      3: sql`'2098-02-02T06:00:00Z'::timestamptz`,
    }),
  },
  'app.leave_under_way(smallint)': { of: "J5, HR1's approved leave" },
  'app.person_leave_companies(uuid)': {
    of: "J5, HR1's approved leave",
    group: 'company ids alone: a visit of one company moves the person’s leave in each',
    control: { by: 'system:workers' },
    args: () => ({ 0: uuid(PHASE5_RECORDS.otherUser) }),
  },
  'app.visit_only_people(smallint,uuid[])': {
    of: "J5, HR1's approved leave",
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.visit)}]` }),
  },
  'app.schedule_busy(uuid[],timestamp with time zone,timestamp with time zone)': {
    of: 'J5',
    args: () => ({
      0: sql`array[${uuid(SWEEP_RECORDS.person)}]`,
      1: sql`now()`,
      2: sql`now() + interval '3 days'`,
    }),
  },
  'app.schedule_site_points(uuid[])': { of: 'J5' },
  'app.slot_assign_people(uuid)': { of: 'F3', args: () => ({ 0: uuid(SWEEP_RECORDS.visit) }) },
  'app.status_summary(uuid)': {
    of: 'J1, the STATUS reply',
    control: { by: 'system:workers' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.thread) }),
  },
  'app.subsidy_module_lines(uuid)': { of: 'J4', args: () => ({ 0: uuid(SWEEP_RECORDS.project) }) },
  'app.sync_project_sites(uuid[])': { of: 'F2' },
  'app.unmerge_customers(uuid)': {
    of: 'D1, the undoing of a customer merge',
    people: true,
    control: { by: 'owner:executive' },
    // The fixture's own merge of company 1.
    args: () => ({ 0: uuid(matrixId(1, 0x25)) }),
  },
  'app.visit_booked_by(smallint,uuid,timestamp with time zone)': {
    of: 'vs-visits, the visit worker',
    control: { by: 'system:workers' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.visit), 2: VISIT_START }),
  },
  'app.visit_booked_check(smallint,uuid)': {
    of: 'vs-visits',
    people: true,
    control: { by: 'owner:project_manager' },
  },
  'app.visit_cancel_check(smallint,uuid,uuid)': {
    of: 'fu-visit-cancelled',
    people: true,
    control: { by: 'owner:project_manager' },
  },
  'app.visit_messages_told(smallint,uuid,uuid[])': {
    of: 'fu-visit-cancelled, the visit worker',
    control: { by: 'system:workers' },
    args: () => ({
      1: uuid(SWEEP_RECORDS.project),
      2: sql`array[${uuid(SWEEP_RECORDS.visit)}]`,
    }),
  },
  'app.visits_of_leave(smallint,uuid[])': {
    of: "vs-visits, HR1's approved leave",
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.awayOverVisit)}]` }),
  },
  'app.visit_offer_bind(uuid,uuid)': {
    of: 'J9',
    control: {
      by: 'agent:concierge',
      refused: { code: '23514', message: /not the assistant's on this chat/ },
    },
  },
  'app.visit_offer_busy(uuid,timestamp with time zone,timestamp with time zone)': {
    of: 'J9',
    control: { by: 'agent:concierge', onChat: true },
    args: () => ({
      0: uuid(SWEEP_RECORDS.unvisitedProject),
      1: sql`now()`,
      2: sql`now() + interval '3 days'`,
    }),
  },
  'app.visit_offer_choose(uuid,uuid,integer,text)': {
    of: 'J9',
    control: {
      by: 'agent:concierge',
      refused: { code: '23514', message: /the offer is not of the chat/ },
    },
  },
  'app.visit_pick_bind(uuid,uuid)': {
    of: 'fu-visits-end',
    control: {
      by: 'agent:concierge',
      refused: { code: '23514', message: /not the assistant's on this chat/ },
    },
  },
  'app.visit_project_open(uuid,uuid)': {
    of: 'J9',
    control: { by: 'agent:concierge', onChat: true },
    args: () => ({ 0: uuid(SWEEP_RECORDS.unvisitedProject), 1: sql`null::uuid` }),
  },
  'app.visit_projects()': { of: 'J9', control: { by: 'agent:concierge', onChat: true } },
  'app.visit_reminders_due(smallint,timestamp with time zone,uuid,integer)': {
    of: 'J9',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`null::timestamptz`, 2: sql`null::uuid`, 3: sql`50` }),
  },
  'app.visit_replies_of_ended_projects(uuid[])': {
    of: 'fu-visits-end',
    people: true,
    control: { by: 'owner:executive' },
    args: () => ({ 0: sql`array[${uuid(SWEEP_RECORDS.endedReply)}]` }),
  },
  'app.voice_notes_due(timestamp with time zone,integer)': {
    of: 'the voice notes’ hourly sweep',
    beside: 'it answers where a company’s customers’ voice notes are kept',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 0: sql`${SWEEP_VOICE_NOTES_BEFORE}::timestamptz`, 1: sql`50` }),
  },
  'app.unused_files_due(text,timestamp with time zone,integer)': {
    of: 'the files’ hourly sweep',
    beside: 'it answers where the photos no record names are kept',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 0: sql`'matrix'`, 2: sql`50` }),
  },
  'app.unused_files_gone(smallint,uuid[],timestamp with time zone)': {
    of: 'the files’ hourly sweep',
    beside: 'it writes that the photos no record names are deleted',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`array[${uuid(SWEEP_RECORDS.droppedPhoto)}]` }),
  },
  'app.whatsapp_listen_scope_ok(smallint,uuid)': {
    of: 'whether the caller may hear a chat’s voice notes',
    beside: 'a customer’s voice, by the chat’s own row security (it runs as its caller)',
    people: true,
    control: { by: 'owner:executive' },
    args: () => ({ 1: uuid(SWEEP_RECORDS.thread) }),
  },
  // Talk to Shakti's start reads the stop switch from `feature_flags` alone, no record of a project.
  // Its control reaches the check of the limits, past the grant, the person and the companies.
  'app.voice_session_open(uuid,smallint[],text,boolean,integer,integer,integer)': {
    of: 'V2, with the stop switch',
    people: true,
    control: {
      by: 'owner:executive',
      refused: { code: '23514', message: /a session, its mode, the recording answer/ },
    },
    args: () => ({ 1: sql`'{1}'::smallint[]`, 2: sql`'ask'`, 6: sql`0` }),
  },
  'app.whatsapp_milestone_subject(smallint,text,text,uuid,uuid,uuid)': {
    of: 'S3, J9, J11',
    control: { by: 'system:workers' },
    args: () => ({ 1: sql`'installed'`, 3: uuid(SWEEP_RECORDS.project), 5: sql`null::uuid` }),
  },
  'app.whatsapp_note_video(uuid)': {
    of: 'a customer’s video, which is not kept',
    beside: 'it writes on a customer’s message',
    people: true,
    control: { by: 'system:workers' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.video) }),
  },
  'app.whatsapp_queue_milestone(smallint,text,text,uuid,uuid,jsonb,uuid,uuid,timestamp with time zone,text,timestamp with time zone[])':
    { of: 'S3, J9, J11', control: { by: 'system:workers' } },
  'app.whatsapp_send_extras(uuid)': {
    of: 'S3, and the visit a message is about (fu-visit-cancelled)',
    control: { by: 'system:workers' },
    args: () => ({ 0: uuid(SWEEP_RECORDS.outboundMessage) }),
  },
};

/** The arguments a definer is called with: company 1's records of one of its projects. */
const recordsFor = (record: ProjectRecords): SweepRecords => ({ ...record, person: fx.ownerId });

/** Each parameter's argument for `record`: its rule's own where it names one, else by name. */
function argsFor(shape: SweepDefinerShape, record: ProjectRecords): { args: SQL[] } {
  const records = recordsFor(record);
  const own = DEFINERS[shape.fn]?.args?.(records) ?? {};
  return { args: shape.params.map((p, i) => own[i] ?? argumentFor(p, records)) };
}

/** A control principal: a sweep principal by label, or the fixture's owner in a role. */
function controlPrincipal(by: string): Principal {
  if (by.startsWith('owner:')) {
    return principalFor(by.slice('owner:'.length) as RoleKey, [1], { id: fx.ownerId });
  }
  const who = PRINCIPALS.find((p) => p.label === by);
  if (who === undefined) throw new Error(`no ${by}`);
  // A writer names its actor, so the workers are the seeded principal.
  return by === 'system:workers'
    ? { ...who.principal, id: SYSTEM_WORKERS_PRINCIPAL_ID }
    : who.principal;
}

/**
 * A call that is no answer and wrote nothing: refused for a missing permission or company (`REFUSED`), or for a
 * reason its rule names; any other error is a problem, since the definer's check may not have been
 * reached.
 */
const refusedOrNothing = (rule: DefinerRule, outcome: SweepOutcome): boolean =>
  outcome.kind === 'answered'
    ? didNothing(outcome)
    : outcome.code === REFUSED || rule.refusals?.[outcome.code] !== undefined;

/** The definer's control: `callDefiner` as whom it is for, or as `as` makes of them. */
function callControl(
  shape: SweepDefinerShape,
  rule: DefinerRule,
  as: (principal: Principal) => Principal = (principal) => principal,
): Promise<SweepOutcome> {
  return callDefiner(
    shape,
    as(controlPrincipal(rule.control?.by ?? 'executive')),
    'app_user',
    recordsFor(records.A),
    {
      ...argsFor(shape, records.A),
      ...(rule.control?.onChat === true ? { agentThreadId: SWEEP_RECORDS.thread } : {}),
    },
  );
}

describe('every definer naming a Phase 4 table refuses or answers nothing to whoever may not read', () => {
  let shapes: SweepDefinerShape[];
  beforeAll(async () => {
    shapes = await definerShapes(Object.keys(DEFINERS));
    expect(shapes.map((s) => s.fn).sort()).toEqual(Object.keys(DEFINERS).sort());
  });

  const leaks = async (
    who: Principal | null,
    record: ProjectRecords,
    which: (rule: DefinerRule) => boolean = (rule) => rule.helper === undefined,
  ) => {
    const found: { fn: string; pool: SweepPool; outcome: SweepOutcome }[] = [];
    for (const shape of shapes) {
      const rule = DEFINERS[shape.fn];
      if (rule === undefined || rule.open !== undefined || !which(rule)) continue;
      for (const pool of shape.reader ? SWEEP_POOLS : (['app_user'] as const)) {
        const outcome = await callDefiner(
          shape,
          who,
          pool,
          recordsFor(record),
          argsFor(shape, record),
        );
        if (!refusedOrNothing(rule, outcome)) found.push({ fn: shape.fn, pool, outcome });
      }
    }
    return found;
  };

  /** The rules an engineer on neither record is held to. */
  const notTheirs = (rule: DefinerRule): boolean =>
    rule.helper === undefined && rule.engineers === undefined;

  // An answer of nothing from the control would make every refusal below say nothing, since a
  // definer without its check may answer nothing too.
  it('answers its control: the principal it is for is answered a row, or writes one, or is refused past its check', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const rule = DEFINERS[shape.fn];
      if (rule === undefined) continue;
      const outcome = await callControl(shape, rule);
      const expected = rule.control?.refused;
      const ok =
        expected === undefined
          ? outcome.kind === 'answered' && !didNothing(outcome)
          : expected.code !== REFUSED &&
            outcome.kind === 'error' &&
            outcome.code === expected.code &&
            expected.message.test(outcome.message);
      if (!ok) found.push({ fn: shape.fn, by: rule.control?.by, outcome });
    }
    expect(found).toEqual([]);
  });

  it('to its control’s own principal once they hold no permission', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const rule = DEFINERS[shape.fn];
      if (rule === undefined || rule.open !== undefined || rule.helper !== undefined) continue;
      const outcome = await callControl(shape, rule, withoutGrants);
      // The reason a rule gives for asking none is held too: the call must still be answered.
      if (refusedOrNothing(rule, outcome) !== (rule.noGrant === undefined)) {
        found.push({ fn: shape.fn, noGrant: rule.noGrant, outcome });
      }
    }
    expect(found).toEqual([]);
  });

  it('to its control’s own principal acting only in company 2', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const rule = DEFINERS[shape.fn];
      // A control refused past its check is refused alike for a record of another company.
      if (rule === undefined || rule.control?.refused !== undefined) continue;
      const outcome = await callControl(shape, rule, (p) => ({ ...p, entityIds: [2] }));
      if (refusedOrNothing(rule, outcome) !== (rule.group === undefined)) {
        found.push({ fn: shape.fn, group: rule.group, outcome });
      }
    }
    expect(found).toEqual([]);
  });

  it('with no settings at all', async () => {
    expect(await leaks(null, records.A, () => true)).toEqual([]);
  });

  it('to a Field Engineer on no project, for project A', async () => {
    const engineer = PRINCIPALS.find((p) => p.label === 'field_engineer');
    if (engineer === undefined) throw new Error('no field engineer');
    expect(await leaks(engineer.principal, records.A, notTheirs)).toEqual([]);
  });

  it('to the Field Engineer on project A, for project B', async () => {
    expect(await leaks(memberEngineer().principal, records.B, notTheirs)).toEqual([]);
    // Each reason given for answering an engineer is held too: the call must still be answered.
    const answered = await leaks(
      memberEngineer().principal,
      records.B,
      (r) => r.engineers !== undefined,
    );
    expect([...new Set(answered.map((a) => a.fn))].sort()).toEqual(
      Object.keys(DEFINERS)
        .filter((fn) => DEFINERS[fn]?.engineers !== undefined)
        .sort(),
    );
  });

  it('to a Project Manager acting only in company 2, for company 1’s project', async () => {
    const manager = sweepPrincipals(2).find((p) => p.label === 'project_manager');
    if (manager === undefined) throw new Error('no project manager');
    expect(await leaks(manager.principal, records.A, () => true)).toEqual([]);
  });

  it('to every agent and voice session, for a definer people alone read', async () => {
    const found: unknown[] = [];
    const answeredToVoice = new Set<string>();
    for (const who of PRINCIPALS.filter(
      (p) => p.principal.kind === 'agent' || p.principal.kind === 'voice_session',
    )) {
      const seen = await leaks(who.principal, records.A, (r) => r.people === true);
      const excused = (fn: string): boolean =>
        who.principal.kind === 'voice_session' && DEFINERS[fn]?.voice !== undefined;
      for (const { fn } of seen) if (excused(fn)) answeredToVoice.add(fn);
      const leaked = seen.filter((s) => !excused(s.fn));
      if (leaked.length > 0) found.push({ who: who.label, seen: leaked });
    }
    expect(found).toEqual([]);
    // Each reason given for answering a voice session is held too: one must still be answered.
    expect([...answeredToVoice].sort()).toEqual(
      Object.keys(DEFINERS)
        .filter((fn) => DEFINERS[fn]?.voice !== undefined)
        .sort(),
    );
  });

  it('answers no cost or identity digits to anyone without its grant', async () => {
    const found: unknown[] = [];
    const costKeys = [
      'cost',
      'unitCost',
      'unitCostPaise',
      'costPaise',
      'rate',
      'margin',
      'valuePaise',
    ];
    for (const who of PRINCIPALS) {
      if (holds(who.principal, 'finance.cost.read') && !isAgent(who.principal)) continue;
      for (const shape of shapes) {
        const rule = DEFINERS[shape.fn];
        if (rule === undefined || rule.open !== undefined) continue;
        const outcome = await callDefiner(
          shape,
          who.principal,
          'app_user',
          recordsFor(records.A),
          argsFor(shape, records.A),
        );
        if (outcome.kind !== 'answered') continue;
        const keys = forbiddenFields(outcome.answer, {
          keys: [
            ...costKeys,
            ...(holds(who.principal, 'documents.sensitive.read') ? [] : ['last4', 'lastFour']),
          ],
        });
        if (keys.length > 0) found.push({ who: who.label, fn: shape.fn, keys });
      }
    }
    expect(found).toEqual([]);
  });

  it('builds each voice session as voiceSessionPrincipal() does: no cost permission', () => {
    for (const who of PRINCIPALS.filter((p) => p.principal.kind === 'voice_session')) {
      const keys = who.principal.permissions.map((g) => g.key);
      expect(keys.length, who.label).toBeGreaterThan(0);
      for (const cost of COST_PERMISSIONS) expect(keys, who.label).not.toContain(cost);
    }
  });
});
