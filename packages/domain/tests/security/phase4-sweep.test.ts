import {
  describeEventCatalogue,
  hasGrant,
  NoticePayloadSchema,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  entityMatrixFixture,
  forbiddenFields,
  isPersonOwn,
  removeEntityMatrixFixture,
  SWEEP_POOLS,
  asPrincipalOn,
  insertSweepPeople,
  sweepPrincipals,
  type EntityMatrixFixture,
  type SweepPrincipal,
} from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import { failureOf, runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readApprovalsQueue } from '../../src/queries/projects/approvals-queue';
import { getProjectCosts } from '../../src/queries/projects/cost-queries';
import { listDiscomPacks } from '../../src/queries/projects/discom-packs';
import { getProjectHandover } from '../../src/queries/projects/handover';
import { getProject } from '../../src/queries/projects/list-projects';
import {
  listContracts,
  listFinishedProjects,
  listProjectBoardPeople,
  readProjectBoard,
} from '../../src/queries/projects/project-board';
import { readProjectPapers } from '../../src/queries/projects/project-papers';
import { getProjectQc } from '../../src/queries/projects/qc-queries';
import {
  listCrews,
  listUnavailability,
  scheduleBoard,
  scheduleCounts,
  scheduleQueue,
  scheduleVisit,
} from '../../src/queries/projects/schedule-board';
import { readSoldProjects } from '../../src/queries/projects/sold';
import { getSubsidyFlow } from '../../src/queries/projects/subsidy';
import { listCustomerDocuments } from '../../src/queries/documents/documents';
import { fieldAppProfile } from '../../src/queries/field/me';
import { stockMove } from '../../src/stock/move';
import { SYNC_REGISTRY } from '../../src/sync/collections';
import { answerFailure } from '../../src/sync/conflicts';
import { stockFixture, onHand, type StockFixture } from '../stock/stock-fixture';
import {
  PEOPLE_ONLY_INPUTS,
  PLATFORM_INPUTS,
  RESTRICTED_INPUTS,
  VISIT_TOOL_INPUTS,
} from './command-inputs';

/**
 * G4's Phase 4 isolation sweep, the domain's part (docs/runs/phase4/g4-phase4-exit.md point 1;
 * SECURITY §11 items 1 to 3, 7 and 8): every Phase 4 command refused at the guard to every role,
 * agent, the workers principal and a voice session without its grant, and to a Field Engineer on
 * another project; the Phase 4 queries' answers read as each of them on both pools; the events,
 * audit values and notices the phase writes; and the short stock movement a phone's push answers
 * `stock_short` (point 2's fallback). The tables, views and definers are
 * packages/db/tests/security/phase4-sweep.test.ts's, the routes and collections
 * apps/web/tests/phase4-sweep.test.ts's. Agents and the workers principal against every command
 * for people only stay agent-refusals.test.ts's, which this sweep reads its inputs with.
 */

afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const byName = commands as Record<string, AnyCommand>;

/** The registry's Phase 4 commands: these prefixes, and the names below from other modules. */
const PHASE4_PREFIXES = [
  'projects.',
  'documents.',
  'field.',
  'crm.loan.',
  'crm.lender.',
  'hr.attendance.',
] as const;
const PHASE4_OTHERS = [
  // F1: the feature flags.
  'admin.flag.set',
  // F4: a person's expense claim from the phone, and the selfies' expiry.
  'finance.expense.claim.create',
  'finance.expense.claim.update',
  'finance.expense.claim.submit',
  'files.selfie.expire',
  // F3: a delivery's arrival on the site, with its photo.
  'inventory.dispatch.arrive',
  // J8: a pump's DCR certificate number, for the subsidy's documents.
  'inventory.serial.dcr_certificate.set',
] as const;

const PHASE4_COMMANDS: AnyCommand[] = Object.values(byName)
  .filter(
    (c) =>
      PHASE4_PREFIXES.some((p) => c.name.startsWith(p)) ||
      (PHASE4_OTHERS as readonly string[]).includes(c.name),
  )
  .sort((a, b) => a.name.localeCompare(b.name));

/**
 * A valid input for each Phase 4 command a service principal may call (not `peopleOnly`), beyond
 * those command-inputs.ts holds, with the agents and the workers principal expected to hold it.
 * The rest of the sweep refuses it to everyone else.
 */
const SERVICE_COMMANDS: Readonly<Record<string, { holders: readonly string[]; input?: unknown }>> =
  {
    'documents.intake.classify': { holders: ['system:workers'] },
    'documents.intake.mask': { holders: ['system:workers'] },
    'documents.intake.receive': { holders: ['system:workers'] },
    'documents.intake.scan': { holders: ['system:workers'] },
    'documents.request.deliver': { holders: ['system:workers'] },
    'files.selfie.expire': {
      holders: ['system:workers'],
      input: {
        entityId: 1,
        fileId: '01990000-0000-7000-8000-00000000f001',
        before: '2026-01-01T00:00:00.000Z',
      },
    },
    'projects.cmc.remind': { holders: ['system:workers'], input: { entityId: 1, after: null } },
    'projects.handover.kit.attach': {
      holders: ['system:workers'],
      input: {
        entityId: 1,
        handoverId: '01990000-0000-7000-8000-00000000f002',
        fileId: '01990000-0000-7000-8000-00000000f003',
      },
    },
    'projects.project.cancel_for_order': { holders: ['system:workers'] },
    'projects.project.draft': { holders: ['system:workers'] },
    // AG2: the Project Orchestrator raises a late step and proposes a visit.
    'projects.sla.alert': {
      holders: ['agent:orchestrator'],
      input: {
        entityId: 1,
        projectId: '01990000-0000-7000-8000-00000000f004',
        milestoneId: '01990000-0000-7000-8000-00000000f005',
      },
    },
    'projects.slot.propose': {
      holders: ['agent:orchestrator'],
      input: {
        entityId: 1,
        projectId: '01990000-0000-7000-8000-00000000f004',
        milestoneId: '01990000-0000-7000-8000-00000000f005',
        engineerId: '01990000-0000-7000-8000-00000000f007',
        startsAt: '2097-03-10T04:30:00.000Z',
        endsAt: '2097-03-10T05:30:00.000Z',
      },
    },
    'projects.subsidy.pack.attach': {
      holders: ['system:workers'],
      input: {
        entityId: 1,
        packId: '01990000-0000-7000-8000-00000000f006',
        fileId: '01990000-0000-7000-8000-00000000f003',
      },
    },
    // Approved leave on the visit schedule.
    'projects.unavailability.record_leave': { holders: ['system:workers'] },
    'projects.unavailability.record_person_leave': { holders: ['system:workers'] },
    'projects.unavailability.settle_leave': { holders: ['system:workers'] },
    // J9: the Concierge's visit tool, and the reminders run.
    'projects.visit.bind': { holders: ['agent:concierge'] },
    'projects.visit.offer': { holders: ['agent:concierge'] },
    'projects.visit.propose': { holders: ['agent:concierge'] },
    'projects.visit.remind': { holders: ['system:workers'] },
  };

function inputOf(name: string): unknown {
  return (
    SERVICE_COMMANDS[name]?.input ??
    PLATFORM_INPUTS[name] ??
    VISIT_TOOL_INPUTS[name] ??
    RESTRICTED_INPUTS[name] ??
    PEOPLE_ONLY_INPUTS[name]
  );
}

/** Whether the principal passes the command's guard for this input, as `runCommand` decides. */
function holds(principal: Principal, command: AnyCommand, input: unknown): boolean {
  const grants = principal.permissions;
  const parsed: unknown = command.input.parse(input);
  const own =
    typeof command.permission === 'string'
      ? hasGrant(grants, command.permission, command.minScope ?? 'own')
      : (() => {
          const needed = (
            command.permission as { of: (i: unknown) => { permission: PermissionKey } | null }
          ).of(parsed);
          return needed !== null && hasGrant(grants, needed.permission, 'own');
        })();
  const also = (command.alsoRequires ?? []).every((a) =>
    hasGrant(grants, a.permission, a.minScope),
  );
  const byInput = (command.alsoRequiresByInput?.of(parsed) ?? []).every((r) =>
    'anyOf' in r
      ? r.anyOf.some((a) => hasGrant(grants, a.permission, a.minScope))
      : hasGrant(grants, r.permission, r.minScope),
  );
  return own && also && byInput;
}

async function attempt(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ).then(
    () => undefined,
    (e: unknown) => e,
  );
  return {
    error,
    code: (error as { code?: string } | undefined)?.code,
    stage: failureOf(error)?.stage,
  };
}

const PRINCIPALS: SweepPrincipal[] = sweepPrincipals(1);

describe('every Phase 4 command (completeness guards)', () => {
  it('has a valid input for each, and each service command its declared holders', () => {
    expect(PHASE4_COMMANDS.length).toBeGreaterThan(80);
    for (const command of PHASE4_COMMANDS) {
      const input = inputOf(command.name);
      expect({ name: command.name, valid: command.input.safeParse(input).success }).toEqual({
        name: command.name,
        valid: true,
      });
    }
    expect(
      PHASE4_COMMANDS.filter((c) => c.peopleOnly !== true)
        .map((c) => c.name)
        .sort(),
    ).toEqual(Object.keys(SERVICE_COMMANDS).sort());
  });

  it('gives each service command to its declared agents and the workers principal only', () => {
    // A voice session acts with its person's grants, and only a command for people refuses it
    // (SECURITY §3.4): it holds what its person's role holds, which the refusals below check.
    const services = PRINCIPALS.filter(
      (p) => !isPersonOwn(p.principal) && p.principal.kind !== 'voice_session',
    );
    for (const [name, { holders: declared }] of Object.entries(SERVICE_COMMANDS)) {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      const held = services
        .filter((p) => holds(p.principal, command, inputOf(name)))
        .map((p) => p.label);
      expect({ name, held }).toEqual({ name, held: [...declared].sort() });
    }
  });
});

describe('every Phase 4 command is refused at the guard without its grant', () => {
  for (const who of PRINCIPALS) {
    it(`${who.label}: each command it does not hold`, async () => {
      // A command for people only is refused to a service principal by agent-refusals.test.ts.
      const due = PHASE4_COMMANDS.filter(
        (c) =>
          (c.peopleOnly !== true || isPersonOwn(who.principal)) &&
          !holds(who.principal, c, inputOf(c.name)),
      );
      for (const command of due) {
        const { code, stage } = await attempt(who.principal, command, inputOf(command.name));
        expect({ name: command.name, code, stage }).toEqual({
          name: command.name,
          code: 'forbidden',
          stage: 'guard',
        });
      }
    });
  }
});

let fx: EntityMatrixFixture;

/** Company 1's project A (the owner's, the fixture's second person on it) and its records. */
interface ProjectA {
  project: string;
  account: string;
  site: string | null;
  order: string | null;
  milestone: string | null;
  slot: string | null;
  slotDay: string | null;
  survey: string | null;
  handover: string | null;
  dispatch: string | null;
  inspection: string | null;
}
let projectA: ProjectA;
/** Every id of project A's records, and of company 2's Phase 4 records. */
let projectAIds: string[];
let company2Ids: string[];
let sensitiveIds: string[];

const PHASE4_RECORD_TABLES = [
  'projects',
  'project_milestones',
  'schedule_slots',
  'surveys',
  'survey_photos',
  'project_signatures',
  'qc_inspections',
  'project_cost_lines',
  'project_handovers',
  'cmc_register',
  'subsidy_applications',
  'subsidy_gates',
  'discom_packs',
  'document_intakes',
  'documents',
  'identity_documents',
] as const;

beforeAll(async () => {
  fx = await entityMatrixFixture();
  await insertSweepPeople(PRINCIPALS);
  const per = (e: number, offset: number) =>
    `${fx.ownerId.slice(0, -4)}${((e << 8) | offset).toString(16).padStart(4, '0')}`;
  const project = per(1, 0x90);
  await asMigrator(async (m) => {
    const [a] = await m<Omit<ProjectA, 'project'>[]>`
      select p.account_id::text as account, p.site_id::text as site,
             p.sales_order_id::text as "order",
             (select x.id::text from project_milestones x where x.project_id = p.id
               order by x.position limit 1) as milestone,
             (select x.id::text from schedule_slots x where x.project_id = p.id limit 1) as slot,
             (select to_char(x.starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD')
                from schedule_slots x where x.project_id = p.id limit 1) as "slotDay",
             (select x.id::text from surveys x where x.project_id = p.id limit 1) as survey,
             (select x.id::text from project_handovers x where x.project_id = p.id limit 1)
               as handover,
             (select x.id::text from dispatches x where x.sales_order_id = p.sales_order_id
               limit 1) as dispatch,
             (select x.id::text from qc_inspections x where x.project_id = p.id limit 1)
               as inspection
        from projects p where p.id = ${project}`;
    if (a === undefined) throw new Error('no project A');
    projectA = { project, ...a };
    const like = `${fx.ownerId.slice(0, -4)}%`;
    const ofA: string[] = [];
    const of2: string[] = [];
    for (const table of PHASE4_RECORD_TABLES) {
      const byProject = table !== 'documents' && table !== 'identity_documents';
      if (byProject) {
        const column = table === 'projects' ? 'id' : 'project_id';
        const rows = await m<{ id: string }[]>`
          select id::text from ${m(table)} where ${m(column)} = ${project}`;
        ofA.push(...rows.map((r) => r.id));
      }
      const rows = await m<{ id: string }[]>`
        select id::text from ${m(table)} where entity_id = 2 and id::text like ${like}`;
      of2.push(...rows.map((r) => r.id));
    }
    projectAIds = ofA;
    company2Ids = of2;
    const sensitive = await m<{ id: string }[]>`
      select d.id::text from documents d where d.sensitive and d.id::text like ${like}
      union select d.file_id::text from documents d
       where d.sensitive and d.file_id is not null and d.id::text like ${like}
      union select i.id::text from document_intakes i
       where i.sensitive and i.id::text like ${like}`;
    sensitiveIds = sensitive.map((s) => s.id);
  });
});

/** The id fields a Phase 4 input names, set to project A's records. */
function onProjectA(input: unknown): Record<string, unknown> | undefined {
  if (input === null || typeof input !== 'object') return undefined;
  const ids: Readonly<Record<string, string | null>> = {
    projectId: projectA.project,
    milestoneId: projectA.milestone,
    slotId: projectA.slot,
    surveyId: projectA.survey,
    handoverId: projectA.handover,
    dispatchId: projectA.dispatch,
    inspectionId: projectA.inspection,
  };
  const out: Record<string, unknown> = { ...(input as Record<string, unknown>) };
  let named = false;
  for (const [key, value] of Object.entries(ids)) {
    if (key in out && value !== null) {
      out[key] = value;
      named = true;
    }
  }
  if (!named) return undefined;
  if ('entityId' in out) out.entityId = 1;
  if ('accountId' in out) out.accountId = projectA.account;
  return out;
}

describe("a Field Engineer on another project is refused every Phase 4 command on project A's records", () => {
  it('reaches none of them past the guard: not found or refused, never run', async () => {
    const engineer = PRINCIPALS.find((p) => p.label === 'field_engineer');
    if (engineer === undefined) throw new Error('no field engineer');
    const tried: string[] = [];
    for (const command of PHASE4_COMMANDS) {
      const input = onProjectA(inputOf(command.name));
      if (input === undefined || !command.input.safeParse(input).success) continue;
      if (!holds(engineer.principal, command, input)) continue;
      tried.push(command.name);
      const { code, stage } = await attempt(engineer.principal, command, input);
      expect({ name: command.name, refused: code === 'forbidden' || code === 'not_found' }).toEqual(
        { name: command.name, refused: true },
      );
      expect({ name: command.name, stage }).not.toEqual({ name: command.name, stage: 'input' });
    }
    // The steps, the survey and its photos, the quality check, the visit done, the handover's
    // signature and the delivery's arrival, each on project A's own records.
    expect(tried).toEqual(
      expect.arrayContaining([
        'projects.milestone.complete',
        'projects.survey.save',
        'projects.qc.submit',
        'projects.slot.done',
      ]),
    );
  });
});

/** Keys that carry a cost: none of them reaches anyone without `finance.cost.read`. */
const COST_KEYS = ['rate', 'unitCost', 'cost', 'costs', 'totalCost', 'margin', 'avgCost'] as const;

/** Every `lastFour` list in an answer that is not empty: an identity number's last digits. */
function lastFours(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((x, i) => lastFours(x, `${path}[${String(i)}]`));
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, x]) => {
    const at = path === '' ? k : `${path}.${k}`;
    if (k === 'lastFour' && Array.isArray(x) && x.length > 0) return [at];
    return lastFours(x, at);
  });
}

type ReadCtx = RequestContext;

/**
 * The one place a Phase 4 read names another company's record by design (J5): a visit's conflict
 * with the same person's visit in another company, by its id and time alone, its project number
 * null (`ScheduleConflictDto`, `app.schedule_busy()`). Anything else of company 2 is a leak.
 */
function otherCompanysVisit(answer: unknown, path: string): boolean {
  const match = /^(.*\.conflicts\[\d+\])\.slotId$/.exec(path);
  if (match?.[1] === undefined) return false;
  let at: unknown = answer;
  for (const part of match[1].split(/\.|\[|\]/).filter((p) => p !== '')) {
    at = (at as Record<string, unknown> | undefined)?.[part];
  }
  return (at as { projectNo?: unknown } | undefined)?.projectNo === null;
}

/** The Phase 4 reads of company 1, each on project A where it names a project. */
const QUERIES: Readonly<Record<string, (ctx: ReadCtx) => Promise<unknown>>> = {
  'projects.project.get': (ctx) => getProject(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.board.list': (ctx) => readProjectBoard(ctx, { view: 'going', entityId: 1, limit: 100 }),
  'projects.finished.list': (ctx) => listFinishedProjects(ctx, { entityId: 1 }),
  'projects.board.people': (ctx) => listProjectBoardPeople(ctx),
  'projects.papers.list': (ctx) =>
    readProjectPapers(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.sold.read': (ctx) => readSoldProjects(ctx, { entityId: 1, orderId: projectA.order }),
  'projects.qc.get': (ctx) => getProjectQc(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.cost.list': (ctx) => getProjectCosts(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.subsidy.get': (ctx) =>
    getSubsidyFlow(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.handover.get': (ctx) =>
    getProjectHandover(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.contracts.list': (ctx) => listContracts(ctx, { entityId: 1, state: 'active' }),
  'projects.subsidy.packs': (ctx) =>
    listDiscomPacks(ctx, { entityId: 1, projectId: projectA.project }),
  'projects.schedule.board': (ctx) =>
    scheduleBoard(ctx, {
      entityId: 1,
      firstDay: projectA.slotDay ?? '2098-01-05',
      days: 7,
    }),
  'projects.schedule.queue': (ctx) => scheduleQueue(ctx, { entityId: 1 }),
  'projects.slot.get': (ctx) =>
    scheduleVisit(ctx, { entityId: 1, slotId: projectA.slot ?? projectA.project }),
  'projects.schedule.counts': (ctx) => scheduleCounts(ctx),
  'projects.crews.list': (ctx) => listCrews(ctx, { entityId: 1 }),
  'projects.unavailability.list': (ctx) => listUnavailability(ctx, { entityId: 1 }),
  'documents.customer.list': (ctx) =>
    listCustomerDocuments(ctx, { entityId: 1, accountId: projectA.account }),
  // Every company of the caller, so another company's row would show.
  'projects.approvals': (ctx) => readApprovalsQueue(ctx, {}),
  'projects.approvals.waiting': (ctx) => readApprovalsQueue(ctx, { side: 'waiting' }),
  'field.me': (ctx) => fieldAppProfile(ctx),
};

/** A Field Engineer of company 1 on project A: the fixture's second person. */
const memberEngineer = (): SweepPrincipal => {
  const engineer = PRINCIPALS.find((p) => p.label === 'field_engineer');
  if (engineer === undefined) throw new Error('no field engineer');
  return {
    label: 'field_engineer on project A',
    principal: { ...engineer.principal, id: fx.otherUserId },
  };
};

const read = async (who: SweepPrincipal, pool: (typeof SWEEP_POOLS)[number], name: string) => {
  const query = QUERIES[name];
  if (query === undefined) throw new Error(name);
  return asPrincipalOn(who.principal, pool, (ctx) => query(ctx)).then(
    (answer) => ({ answer: JSON.parse(JSON.stringify(answer ?? null)) as unknown }),
    (e: unknown) => ({ refused: (e as { code?: string }).code ?? 'internal', error: e }),
  );
};

describe('the Phase 4 reads, as every principal on both pools', () => {
  for (const pool of SWEEP_POOLS) {
    it(`no cost, identity digit, sensitive document or other company's record without its grant (${pool})`, async () => {
      for (const who of [...PRINCIPALS, memberEngineer()]) {
        const cost = hasGrant(who.principal.permissions, 'finance.cost.read', 'own');
        const sensitive = hasGrant(who.principal.permissions, 'documents.sensitive.read', 'own');
        for (const name of Object.keys(QUERIES)) {
          const result = await read(who, pool, name);
          if (!('answer' in result)) {
            // A refusal answers nothing; an internal failure would hide a leak.
            expect({ who: who.label, name, refused: result.refused }).not.toEqual({
              who: who.label,
              name,
              refused: 'internal',
            });
            continue;
          }
          const found = [
            ...forbiddenFields(result.answer, {
              keys: cost ? [] : COST_KEYS,
              texts: [...company2Ids, ...(sensitive ? [] : sensitiveIds)],
            }).filter((path) => !otherCompanysVisit(result.answer, path)),
            ...(sensitive ? [] : lastFours(result.answer)),
          ];
          expect({ who: who.label, name, found }).toEqual({ who: who.label, name, found: [] });
          if (name === 'projects.cost.list')
            expect({ who: who.label, cost }).toEqual({ who: who.label, cost: true });
        }
      }
    });

    it(`a Field Engineer reads nothing of a project they are not on (${pool})`, async () => {
      const fresh = PRINCIPALS.find((p) => p.label === 'field_engineer');
      if (fresh === undefined) throw new Error('no field engineer');
      for (const name of Object.keys(QUERIES)) {
        const result = await read(fresh, pool, name);
        if (!('answer' in result)) continue;
        expect({ name, found: forbiddenFields(result.answer, { texts: projectAIds }) }).toEqual({
          name,
          found: [],
        });
      }
    });
  }

  it('reads what each grant gives, so the lines above are not empty (positive controls)', async () => {
    const as = (label: string) => {
      const who = PRINCIPALS.find((p) => p.label === label);
      if (who === undefined) throw new Error(label);
      return who;
    };
    const costs = await read(as('accounts'), 'app_user', 'projects.cost.list');
    expect(
      forbiddenFields('answer' in costs ? costs.answer : null, { keys: ['rate'] }),
    ).not.toEqual([]);
    const documents = await read(as('project_manager'), 'app_user', 'documents.customer.list');
    expect(lastFours('answer' in documents ? documents.answer : null)).not.toEqual([]);
    for (const name of ['projects.project.get', 'projects.board.list', 'projects.papers.list']) {
      const member = await read(memberEngineer(), 'app_user', name);
      expect(
        forbiddenFields('answer' in member ? member.answer : null, { texts: [projectA.project] }),
        name,
      ).not.toEqual([]);
    }
  });
});

describe('what Phase 4 writes beside its records: events, audit values and notices', () => {
  const PHASE4_NAMES = new Set(PHASE4_COMMANDS.map((c) => c.name));
  const IDENTITY_KEYS = ['lastFour', 'last4', 'aadhaar', 'aadhaarNumber', 'idNumber'] as const;
  const PERSONAL_KEYS = ['name', 'customerName', 'phone', 'mobile', 'email', 'address'] as const;

  it('no Phase 4 event carries a cost, an identity number or a person’s details', () => {
    const events = describeEventCatalogue().events.filter((e) =>
      e.emittedBy.some((name) => PHASE4_NAMES.has(name)),
    );
    expect(events.length).toBeGreaterThan(20);
    for (const event of events) {
      const found = forbiddenFields(event.payload, {
        keys: [...COST_KEYS, ...IDENTITY_KEYS, ...PERSONAL_KEYS],
      });
      expect({ type: event.type, found }).toEqual({ type: event.type, found: [] });
    }
  });

  it('no Phase 4 command records an identity number in its audit values, nor a cost unless it needs finance.cost.read', () => {
    for (const command of PHASE4_COMMANDS) {
      const costGated =
        command.permission === 'finance.cost.read' ||
        (command.alsoRequires ?? []).some((a) => a.permission === 'finance.cost.read');
      const found = forbiddenFields(Object.fromEntries(command.auditFields.map((f) => [f, true])), {
        keys: [...IDENTITY_KEYS, ...(costGated ? [] : COST_KEYS)],
      });
      expect({ name: command.name, found }).toEqual({ name: command.name, found: [] });
    }
  });

  it('a notice carries ids and codes only', () => {
    const found = forbiddenFields(z.toJSONSchema(NoticePayloadSchema), {
      keys: [...COST_KEYS, ...IDENTITY_KEYS, ...PERSONAL_KEYS],
    });
    expect(found).toEqual([]);
  });
});

/**
 * Point 2's short stock movement, one level down (the lead's answer 1): no command a phone pushes
 * moves stock on `main`, so a real refusal of `app.stock_move()` for want of stock is answered
 * through F2's `answerFailure()` with the `stock` rule, as a push would answer it. The end-to-end
 * case waits for the first pushable stock command (exit-gate-actions).
 */
describe('a movement the stock cannot cover is answered stock_short (point 2, the fallback)', () => {
  let stock: StockFixture;
  let manager: Principal;

  beforeAll(async () => {
    const found = PRINCIPALS.find((p) => p.label === 'inventory_manager');
    if (found === undefined) throw new Error('no inventory manager');
    manager = found.principal;
    stock = await stockFixture(fx.ownerId);
  });

  it('answers the ledger’s own stock_insufficient as stock_short, and moves nothing', async () => {
    const before = await onHand(1, stock.binB, stock.cable);
    const error: unknown = await asPrincipal(manager, ({ tx }) =>
      stockMove(tx, [
        {
          reason: 'adjust_loss',
          entityId: 1,
          itemId: stock.cable,
          fromBinId: stock.binB,
          qty: '999999',
        },
      ]),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'stock_insufficient' } });
    expect(answerFailure(error, 'stock', true)).toEqual({
      status: 'conflict',
      reason: 'stock_short',
    });
    // The rule decides it: under any other rule the same refusal is the person's to read.
    expect(answerFailure(error, 'none', true)).toEqual({
      status: 'rejected',
      code: 'conflict',
      reason: 'stock_insufficient',
    });
    expect(await onHand(1, stock.binB, stock.cable)).toBe(before);
  });

  it('no collection a phone pushes to follows the stock rule yet: the end-to-end case waits', () => {
    const stockRules = SYNC_REGISTRY.flatMap((c) =>
      c.commands
        .filter((s) => (s.conflict ?? c.conflict) === 'stock')
        .map((s) => `${c.collection}:${s.command.name}`),
    );
    // When this fails, the first pushable stock command has come: point 2's case moves to
    // apps/web/tests/sync-exit.test.ts and its row in exit-gate-actions closes.
    expect(stockRules).toEqual([]);
  });
});
