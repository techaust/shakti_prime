import {
  newId,
  type ChecklistDto,
  type CostLineDto,
  type Principal,
  type QcInspectionDto,
  type SignedOffQcDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
  tierId,
  withoutIds,
} from '@shakti/db/testing';
import { withRequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { addCostLine, reverseCostLine } from '../../src/commands/projects/cost-lines';
import { completeMilestone, holdProject } from '../../src/commands/projects/move-project';
import { publishChecklist } from '../../src/commands/projects/qc-checklist';
import { rejectQc, signoffQc, submitQc } from '../../src/commands/projects/qc-inspections';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listContractors, getProjectCosts } from '../../src/queries/projects/cost-queries';
import { listChecklists, getProjectQc } from '../../src/queries/projects/qc-queries';
import { openedVersion } from '../fixtures/opened';

// J6 QC checklists, inspections and project cost lines (docs/03-roadmap-appendix/phase4.md §7.3,
// PRD PRJ-05 and PRJ-02's QC step). Projects are made in company 2, with step keys no other suite
// uses; company 1 is the wrong one. Orders, customers and files are written with the migrator
// connection, with synthetic values.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000c6';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const PRICE_LIST = fixed(0x0001);
let serial = 0x0100;
const nextId = () => fixed((serial += 1));
const SEGMENT = 'commercial_epc';
/** The steps of this suite's projects; the first has the checklist. */
const STEP = 'jsix_check';
const AFTER = 'jsix_after';
const SHA = 'a'.repeat(64);

let manager: Principal;
let signer: Principal;
let engineer: Principal;
let stranger: Principal;
let executive: Principal;
let accounts: Principal;
let otherAccounts: Principal;
let otherManager: Principal;
let teamId: string;
let checklist: ChecklistDto;
let contractor: string;
let supplier: string;

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name = 'qc field_engineer')`;
      const projects = tx`select id from projects where id::text like ${`${P}%`}`;
      await tx`delete from project_cost_lines where project_id in (${projects})`;
      await tx`delete from qc_inspections where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${`${P}%`}`;
      await tx`delete from checklists where step_key like 'jsix_%'`;
      await tx`delete from document_requirements where step_key like 'jsix_%'`;
      await tx`delete from documents where account_id::text like ${`${P}%`}`;
      await tx`delete from files where id::text like ${`${P}%`}`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from vendors where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{ code?: string | undefined; reason?: unknown }> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason };
}

/** A project of company `entityId` on a dealer's confirmed order, its two steps open. */
async function makeProject(entityId = E): Promise<string> {
  const account = nextId();
  const order = nextId();
  const project = nextId();
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'qc suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`QC/SO/2098-99/${order.slice(-4)}`}, '2098-99', ${account}, 'farm',
                ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${owner}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                 flow, owner_id, created_by)
        values (${project}, ${entityId}, ${`QC${entityId.toString()}/PRJ/2098-99/${project.slice(-4)}`}, '2098-99',
                ${order}, ${account}, ${SEGMENT}, 'none', 'standard', ${entityId === E ? owner : otherManager.id},
                ${owner})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key) values
        (${nextId()}, ${entityId}, ${project}, 1, ${STEP}),
        (${nextId()}, ${entityId}, ${project}, 2, ${AFTER})`;
      if (entityId === E) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${nextId()}, ${entityId}, ${project}, ${engineer.id}, ${owner})`;
      }
    }),
  );
  return project;
}

/** A ready QC photo of company `entityId` uploaded by `who`, outside the upload flow. */
async function photo(who: Principal, entityId = E): Promise<string> {
  const id = nextId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
             values (${id}, ${entityId}, 'qc_photo', 'test', ${`qc/${id}`}, 'panels.jpg', 'image/jpeg', 1,
                     ${SHA}, 'ready', ${who.id})`,
  );
  return id;
}

/** The answers that fill the suite's checklist, with the given photo. */
const answers = (photoId: string) => [
  { key: 'earthing', value: true },
  { key: 'voltage', value: 231.5 },
  { key: 'panels', value: [photoId] },
];

const submit = async (who: Principal, projectId: string, by: Principal = who) =>
  run<QcInspectionDto>(who, submitQc, {
    entityId: E,
    projectId,
    milestoneKey: STEP,
    checklistId: checklist.id,
    answers: answers(await photo(by)),
  });

async function eventsOf(aggregateId: string): Promise<{ type: string; payload: unknown }[]> {
  return asOutboxPublisher(
    (p) => p<{ type: string; payload: unknown }[]>`
      select type, payload_json as payload from outbox_events where aggregate_id = ${aggregateId} order by sequence`,
  );
}

async function auditOf(
  aggregateId: string,
): Promise<{ command: string; input: unknown; before: unknown; after: unknown }[]> {
  return asMigrator(
    (m) => m<{ command: string; input: unknown; before: unknown; after: unknown }[]>`
      select command, input_json as input, before_json as before, after_json as after
        from audit_logs where aggregate_id = ${aggregateId} order by created_at`,
  );
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'qc suite team');
  const person = async (
    role: 'project_manager' | 'field_engineer' | 'executive' | 'accounts',
    entityId = E,
  ) => {
    const user = await createTestUser([{ entityId, roleKey: role }], { name: `qc ${role}` });
    return principalFor(role, [entityId], { id: user.id });
  };
  manager = await person('project_manager');
  signer = await person('project_manager');
  engineer = await person('field_engineer');
  stranger = await person('field_engineer');
  executive = await person('executive');
  accounts = await person('accounts');
  otherAccounts = await person('accounts', OTHER);
  otherManager = await person('project_manager', OTHER);
  contractor = fixed(0x0002);
  supplier = fixed(0x0003);
  await asMigrator(async (m) => {
    await m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9300, '2090-01-01', now())`;
    await m`insert into vendors (id, name, kind, created_by) values
      (${contractor}, 'qc suite crew', 'contractor', ${executive.id}),
      (${supplier}, 'qc suite supplier', 'supplier', ${executive.id})`;
  });
  checklist = await run<ChecklistDto>(executive, publishChecklist, {
    entityId: E,
    segment: SEGMENT,
    stepKey: STEP,
    openedVersion: await openedVersion({ entityId: E, segment: SEGMENT, stepKey: STEP }),
    items: [
      { key: 'earthing', label: 'Earthing done', kind: 'yes_no' },
      { key: 'voltage', label: 'Output voltage', kind: 'number', min: 200, max: 250 },
      { key: 'panels', label: 'Panels from the front', kind: 'photo_required' },
    ],
  });
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

describe('projects.checklist.publish: versioned checklists per company, segment and step', () => {
  it('numbers each version after the newest and is for the Executive alone', async () => {
    expect(checklist).toMatchObject({ segment: SEGMENT, stepKey: STEP, entityId: E });
    const second = await run<ChecklistDto>(executive, publishChecklist, {
      entityId: E,
      segment: SEGMENT,
      stepKey: AFTER,
      openedVersion: await openedVersion({ entityId: E, segment: SEGMENT, stepKey: AFTER }),
      items: [{ key: 'tidy', label: 'Site left tidy', kind: 'yes_no' }],
    });
    const third = await run<ChecklistDto>(executive, publishChecklist, {
      entityId: E,
      segment: SEGMENT,
      stepKey: AFTER,
      openedVersion: second.version,
      items: [],
    });
    expect(third.version).toBe(second.version + 1);
    expect(await auditOf(third.id)).toEqual([
      expect.objectContaining({
        command: 'projects.checklist.publish',
        after: { segment: SEGMENT, stepKey: AFTER, version: third.version, items: [] },
      }),
    ]);
    for (const who of [manager, accounts, engineer]) {
      expect(
        await failure(who, publishChecklist, {
          entityId: E,
          segment: SEGMENT,
          stepKey: AFTER,
          openedVersion: third.version,
          items: [],
        }),
      ).toMatchObject({ code: 'forbidden' });
    }
    expect(
      await failure(executive, publishChecklist, {
        entityId: OTHER,
        segment: SEGMENT,
        stepKey: AFTER,
        openedVersion: 0,
        items: [],
      }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('refuses bounds on an item that is not a number', async () => {
    expect(
      await failure(executive, publishChecklist, {
        entityId: E,
        segment: SEGMENT,
        stepKey: STEP,
        openedVersion: checklist.version,
        items: [{ key: 'earthing', label: 'Earthing done', kind: 'yes_no', min: 1 }],
      }),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('lists each segment’s steps with their current checklist', async () => {
    const list = await asPrincipal(manager, (ctx) => listChecklists(ctx, { entityId: E }));
    const steps = list.segments.find((s) => s.segment === SEGMENT)?.steps ?? [];
    expect(steps.find((s) => s.key === STEP)?.current?.id).toBe(checklist.id);
    // The checklist taken off the step shows none.
    expect(steps.find((s) => s.key === AFTER)).toMatchObject({ current: null });
  });
});

describe('projects.qc.submit: a project’s filled checklist for its open step', () => {
  it('the engineer on the project submits it; the step waits for a sign-off', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    expect(inspection).toMatchObject({
      state: 'submitted',
      submittedBy: engineer.id,
      checklistId: checklist.id,
      checklistVersion: checklist.version,
      decidedBy: null,
    });
    const events = await eventsOf(inspection.id);
    expect(events.map((e) => e.type)).toEqual(['projects.qc.submitted']);
    expect(events[0]?.payload).toMatchObject({ projectId, milestoneId: inspection.milestoneId });
    const [row] = await auditOf(inspection.id);
    expect(row?.after).toEqual({
      milestoneKey: STEP,
      inspectionState: 'submitted',
      checklistVersion: checklist.version,
    });
    // One waits already.
    expect(
      await failure(engineer, submitQc, {
        entityId: E,
        projectId,
        milestoneKey: STEP,
        checklistId: checklist.id,
        answers: answers(await photo(engineer)),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'qc_already_submitted' });
    // The step is not done until the check is signed off.
    expect(
      await failure(engineer, completeMilestone, { entityId: E, projectId, milestoneKey: STEP }),
    ).toMatchObject({ code: 'validation_failed', reason: 'qc_not_signed_off' });
  });

  it('refuses missing or out-of-bounds answers, an old checklist and someone else’s photo', async () => {
    const projectId = await makeProject();
    const base = { entityId: E, projectId, milestoneKey: STEP, checklistId: checklist.id };
    const mine = await photo(engineer);
    expect(
      await failure(engineer, submitQc, { ...base, answers: answers(mine).slice(0, 2) }),
    ).toMatchObject({ code: 'validation_failed', reason: 'qc_answers_missing' });
    expect(
      await failure(engineer, submitQc, {
        ...base,
        answers: answers(mine).map((a) =>
          a.key === 'voltage' ? { key: 'voltage', value: 300 } : a,
        ),
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'qc_answers_missing' });
    expect(
      await failure(engineer, submitQc, { ...base, answers: answers(await photo(manager)) }),
    ).toMatchObject({ code: 'validation_failed', reason: 'qc_photo_missing' });
    expect(
      await failure(engineer, submitQc, { ...base, checklistId: newId(), answers: answers(mine) }),
    ).toMatchObject({ code: 'conflict', reason: 'qc_checklist_changed' });
    // A step with no checklist has nothing to submit.
    expect(
      await failure(engineer, submitQc, { ...base, milestoneKey: AFTER, answers: answers(mine) }),
    ).toMatchObject({ code: 'conflict', reason: 'qc_no_checklist' });
  });

  it('is refused to an engineer not on the project, an Accounts person and another company', async () => {
    const projectId = await makeProject();
    expect(
      await failure(stranger, submitQc, {
        entityId: E,
        projectId,
        milestoneKey: STEP,
        checklistId: checklist.id,
        answers: answers(await photo(stranger)),
      }),
    ).toMatchObject({ code: 'not_found', reason: 'project_missing' });
    expect(
      await failure(accounts, submitQc, {
        entityId: E,
        projectId,
        milestoneKey: STEP,
        checklistId: checklist.id,
        answers: answers(await photo(accounts)),
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(otherManager, submitQc, {
        entityId: E,
        projectId,
        milestoneKey: STEP,
        checklistId: checklist.id,
        answers: answers(await photo(otherManager, OTHER)),
      }),
    ).toMatchObject({ code: 'forbidden' });
    const agent = principalFor('agent:orchestrator', [E]);
    expect(
      await failure(agent, submitQc, {
        entityId: E,
        projectId,
        milestoneKey: STEP,
        checklistId: checklist.id,
        answers: answers(newId()),
      }),
    ).toMatchObject({ code: 'forbidden' });
  });
});

describe('projects.qc.signoff and .reject: decided by someone other than the submitter', () => {
  it('the submitter may not decide; another manager signs off, and the step can then be done', async () => {
    const projectId = await makeProject();
    const inspection = await submit(manager, projectId);
    const ref = { entityId: E, inspectionId: inspection.id };
    expect(await failure(manager, signoffQc, ref)).toMatchObject({
      code: 'forbidden',
      reason: 'qc_signer_is_submitter',
    });
    expect(await failure(manager, rejectQc, { ...ref, reason: 'Retake' })).toMatchObject({
      code: 'forbidden',
      reason: 'qc_signer_is_submitter',
    });
    // A Field Engineer holds no sign-off.
    expect(await failure(engineer, signoffQc, ref)).toMatchObject({ code: 'forbidden' });
    const signed = await run<QcInspectionDto>(signer, signoffQc, ref);
    expect(signed).toMatchObject({ state: 'signed_off', decidedBy: signer.id, rejectReason: null });
    expect((await eventsOf(inspection.id)).map((e) => e.type)).toEqual([
      'projects.qc.submitted',
      'projects.qc.signed_off',
    ]);
    // Decided once.
    expect(await failure(signer, rejectQc, { ...ref, reason: 'Too late' })).toMatchObject({
      code: 'conflict',
      reason: 'qc_inspection_transition_not_allowed',
    });
    await run(engineer, completeMilestone, { entityId: E, projectId, milestoneKey: STEP });
  });

  it('a turned-down check keeps its reason, and a new one is submitted for the step', async () => {
    const projectId = await makeProject();
    const first = await submit(engineer, projectId);
    const rejected = await run<QcInspectionDto>(manager, rejectQc, {
      entityId: E,
      inspectionId: first.id,
      reason: 'The earthing photo is blurred',
    });
    expect(rejected).toMatchObject({
      state: 'rejected',
      rejectReason: 'The earthing photo is blurred',
    });
    const [, row] = await auditOf(first.id);
    expect(row?.after).toEqual({
      milestoneKey: STEP,
      inspectionState: 'rejected',
      qcRejectReason: 'The earthing photo is blurred',
    });
    // The next check may name the photo of the one sent back (review L4).
    const kept = first.answers.find((a) => a.key === 'panels')?.value;
    if (!Array.isArray(kept)) throw new Error('no photo');
    const second = await run<QcInspectionDto>(engineer, submitQc, {
      entityId: E,
      projectId,
      milestoneKey: STEP,
      checklistId: checklist.id,
      answers: answers(kept[0] ?? ''),
    });
    expect(second.state).toBe('submitted');
    expect(second.answers.find((a) => a.key === 'panels')?.value).toEqual(kept);
    const qc = await asPrincipal(engineer, (ctx) => getProjectQc(ctx, { entityId: E, projectId }));
    expect(qc.steps.map((s) => [s.key, s.inspections.map((i) => i.state)])).toEqual([
      [STEP, ['submitted', 'rejected']],
    ]);
    expect(qc.people.map((p) => p.id).sort()).toEqual([engineer.id, manager.id].sort());
  });

  it('is refused for an inspection of another company, and not found to an engineer not on it', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    expect(
      await failure(otherManager, signoffQc, { entityId: E, inspectionId: inspection.id }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(otherManager, rejectQc, {
        entityId: E,
        inspectionId: inspection.id,
        reason: 'Retake',
      }),
    ).toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(stranger, (ctx) => getProjectQc(ctx, { entityId: E, projectId })),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('projects.qc.signoff with closeStep: signed off and its step done in one change', () => {
  const milestones = (projectId: string) =>
    asMigrator(
      (m) => m<{ id: string; key: string; state: string; done_by: string | null }[]>`
        select id, key, state, done_by from project_milestones
         where project_id = ${projectId} order by position`,
    );
  const closing = (inspection: QcInspectionDto) => ({
    entityId: E,
    inspectionId: inspection.id,
    closeStep: true,
  });

  it('closes the open step as the signer, each part with its own audit row and event', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    const signed = await run<SignedOffQcDto>(signer, signoffQc, closing(inspection));
    expect(signed).toMatchObject({
      state: 'signed_off',
      stepClosed: true,
      stepNeeds: null,
      missingPapers: [],
    });
    const [step, after] = await milestones(projectId);
    expect(step).toMatchObject({ key: STEP, state: 'done', done_by: signer.id });
    expect(after).toMatchObject({ key: AFTER, state: 'open' });
    expect((await auditOf(inspection.id)).at(-1)).toMatchObject({
      command: 'projects.qc.signoff',
      after: { milestoneKey: STEP, inspectionState: 'signed_off', qcRejectReason: null },
    });
    // The newest of each: the suite's ids are the same on every run, and the trail keeps them all.
    expect((await auditOf(step?.id ?? '')).at(-1)).toMatchObject({
      command: 'projects.milestone.complete',
      before: { milestoneKey: STEP, milestoneState: 'open' },
      after: { milestoneKey: STEP, milestoneState: 'done' },
    });
    expect((await eventsOf(projectId)).at(-1)).toMatchObject({
      type: 'projects.project.milestone_completed',
      payload: { milestoneId: step?.id },
    });
  });

  it('without closeStep signs off alone, as before', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    const signed = await run<SignedOffQcDto>(signer, signoffQc, {
      entityId: E,
      inspectionId: inspection.id,
    });
    expect(signed).toMatchObject({ state: 'signed_off', stepClosed: false, stepNeeds: null });
    expect((await milestones(projectId))[0]?.state).toBe('open');
  });

  it('a paper missing: signs off alone and names it; an earlier step or a hold too', async () => {
    const requirement = nextId();
    await asMigrator(
      (m) => m`insert into document_requirements
          (id, entity_id, flow, step_key, requirement_key, mandatory, accepted_kinds, position)
        values (${requirement}, ${E}, 'standard', ${STEP}, 'agreement', true, '{agreement}', 1)`,
    );
    try {
      const projectId = await makeProject();
      const inspection = await submit(engineer, projectId);
      expect(await run<SignedOffQcDto>(signer, signoffQc, closing(inspection))).toMatchObject({
        state: 'signed_off',
        stepClosed: false,
        stepNeeds: 'papers',
        missingPapers: ['agreement'],
      });
      expect((await milestones(projectId))[0]?.state).toBe('open');
    } finally {
      await asMigrator((m) => m`delete from document_requirements where id = ${requirement}`);
    }

    // The check of a later step, while the one before it is open.
    const early = await makeProject();
    const inspection = await submit(engineer, early);
    await asMigrator(
      (m) => m`update project_milestones set position = 3
                where project_id = ${early} and key = ${STEP}`,
    );
    expect(await run<SignedOffQcDto>(signer, signoffQc, closing(inspection))).toMatchObject({
      state: 'signed_off',
      stepClosed: false,
      stepNeeds: 'earlier_step',
    });

    const held = await makeProject();
    const waiting = await submit(engineer, held);
    await run(manager, holdProject, { entityId: E, projectId: held, reason: 'Heavy rain' });
    expect(await run<SignedOffQcDto>(signer, signoffQc, closing(waiting))).toMatchObject({
      state: 'signed_off',
      stepClosed: false,
      stepNeeds: 'project',
    });
  });

  it('a signer who may not write the project signs off alone', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    const onlySigns: Principal = {
      ...signer,
      permissions: signer.permissions.filter((g) => g.key !== 'projects.write'),
    };
    expect(await run<SignedOffQcDto>(onlySigns, signoffQc, closing(inspection))).toMatchObject({
      state: 'signed_off',
      stepClosed: false,
      stepNeeds: 'permission',
    });
    expect((await milestones(projectId))[0]?.state).toBe('open');
  });

  it('the submitter, an engineer and another company are refused, and nothing is written', async () => {
    const projectId = await makeProject();
    const inspection = await submit(manager, projectId);
    expect(await failure(manager, signoffQc, closing(inspection))).toMatchObject({
      code: 'forbidden',
      reason: 'qc_signer_is_submitter',
    });
    expect(await failure(engineer, signoffQc, closing(inspection))).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(otherManager, signoffQc, closing(inspection))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(otherManager, signoffQc, { ...closing(inspection), entityId: OTHER }),
    ).toMatchObject({ code: 'not_found', reason: 'qc_inspection_missing' });
    expect((await milestones(projectId))[0]?.state).toBe('open');
  });

  it('a step that cannot be closed after all leaves the check unsigned', async () => {
    const projectId = await makeProject();
    const inspection = await submit(engineer, projectId);
    // The step's own command fails: its update is refused by the database.
    await asMigrator((m) =>
      m.unsafe(`
        create function public.jsix_refuse() returns trigger language plpgsql as
          $f$ begin raise exception 'refused' using errcode = '23514'; end $f$;
        create trigger jsix_refuse before update on public.project_milestones for each row
          when (new.project_id = '${projectId}' and new.state = 'done')
          execute function public.jsix_refuse();`),
    );
    try {
      expect((await failure(signer, signoffQc, closing(inspection))).code).toBeDefined();
    } finally {
      await asMigrator((m) => m.unsafe('drop function public.jsix_refuse() cascade'));
    }
    const qc = await asPrincipal(manager, (ctx) => getProjectQc(ctx, { entityId: E, projectId }));
    expect(qc.steps[0]?.inspections[0]).toMatchObject({ state: 'submitted', decidedBy: null });
    expect((await auditOf(inspection.id)).map((a) => a.command)).toEqual(['projects.qc.submit']);
    expect((await milestones(projectId))[0]?.state).toBe('open');
  });
});

describe('projects.cost.add and .reverse: restricted charges on a project', () => {
  const add = (who: Principal, projectId: string, extra: Record<string, unknown> = {}) =>
    run<CostLineDto>(who, addCostLine, {
      entityId: E,
      projectId,
      kind: 'labour',
      quantity: '2.5',
      rate: '1200.00',
      note: 'Two and a half days of fitters',
      ...extra,
    });

  it('the Executive adds a charge; its amount is the quantity times the rate', async () => {
    const projectId = await makeProject();
    const line = await add(executive, projectId);
    expect(line).toMatchObject({
      kind: 'labour',
      quantity: '2.500',
      rate: '1200.00',
      amount: '3000.00',
      reversesId: null,
      createdBy: executive.id,
    });
    // No value leaves in an event or the audit trail: the row names the line and its kind.
    expect(await eventsOf(line.id)).toEqual([]);
    const rows = await auditOf(line.id);
    expect(rows).toEqual([
      {
        command: 'projects.cost.add',
        input: { entityId: E, projectId, kind: 'labour', vendorId: null },
        before: null,
        after: { costKind: 'labour' },
      },
    ]);
    expect(withoutIds(rows)).not.toMatch(/1200|3000|2\.5|fitters/);
  });

  it('a contractor’s charge names an active contractor', async () => {
    const projectId = await makeProject();
    const line = await add(executive, projectId, {
      kind: 'contractor',
      vendorId: contractor,
      quantity: '1',
      rate: '45000.00',
    });
    expect(line).toMatchObject({ vendorId: contractor, vendorName: 'qc suite crew' });
    expect(
      await failure(executive, addCostLine, {
        entityId: E,
        projectId,
        kind: 'contractor',
        vendorId: supplier,
        quantity: '1',
        rate: '100.00',
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'cost_vendor_not_contractor' });
    expect(
      await failure(executive, addCostLine, {
        entityId: E,
        projectId,
        kind: 'labour',
        vendorId: contractor,
        quantity: '1',
        rate: '100.00',
      }),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('a correction is a reversal, once; the total adds the lines up', async () => {
    const projectId = await makeProject();
    const line = await add(executive, projectId);
    await add(executive, projectId, { quantity: '1', rate: '850.00', note: null });
    const reversal = await run<CostLineDto>(executive, reverseCostLine, {
      entityId: E,
      lineId: line.id,
      note: 'Entered against the wrong project',
    });
    expect(reversal).toMatchObject({
      reversesId: line.id,
      kind: 'labour',
      quantity: '-2.500',
      rate: '1200.00',
      amount: '-3000.00',
    });
    expect(await auditOf(reversal.id)).toEqual([
      expect.objectContaining({
        input: { entityId: E, lineId: line.id },
        after: { costKind: 'labour', reversedLineId: line.id },
      }),
    ]);
    expect(
      await failure(executive, reverseCostLine, { entityId: E, lineId: line.id }),
    ).toMatchObject({ code: 'conflict', reason: 'cost_line_reversed' });
    expect(
      await failure(executive, reverseCostLine, { entityId: E, lineId: reversal.id }),
    ).toMatchObject({ code: 'conflict', reason: 'cost_line_is_reversal' });
    const costs = await asPrincipal(executive, (ctx) =>
      getProjectCosts(ctx, { entityId: E, projectId }),
    );
    expect(costs.total).toBe('850.00');
    expect(costs.lines.find((l) => l.id === line.id)?.reversedById).toBe(reversal.id);
    // Accounts reads the lines with finance.cost.read.
    const read = await asPrincipal(accounts, (ctx) =>
      getProjectCosts(ctx, { entityId: E, projectId }),
    );
    expect(read.lines).toHaveLength(3);
  });

  it('Accounts adds a charge and reverses it (question 1 (a): projects.cost.write)', async () => {
    const projectId = await makeProject();
    const line = await add(accounts, projectId);
    expect(line).toMatchObject({ amount: '3000.00', createdBy: accounts.id });
    const reversal = await run<CostLineDto>(accounts, reverseCostLine, {
      entityId: E,
      lineId: line.id,
      note: null,
    });
    expect(reversal).toMatchObject({
      reversesId: line.id,
      amount: '-3000.00',
      createdBy: accounts.id,
    });
    const costs = await asPrincipal(accounts, (ctx) =>
      getProjectCosts(ctx, { entityId: E, projectId }),
    );
    expect(costs.total).toBe('0.00');
  });

  it('is refused without finance.cost.read, without projects.cost.write, to agents and for another company', async () => {
    const projectId = await makeProject();
    const input = { entityId: E, projectId, kind: 'labour', quantity: '1', rate: '100.00' };
    // The Project Manager and the Field Engineer write the project but hold neither cost grant
    // (docs/07-security.md §3.2); an Accounts person of another company acts for no company here.
    for (const who of [manager, engineer, otherAccounts]) {
      expect(await failure(who, addCostLine, input)).toMatchObject({ code: 'forbidden' });
    }
    // A grant edited onto the Project Manager's role is not enough without finance.cost.read.
    const managerWithWrite: Principal = {
      ...manager,
      permissions: [...manager.permissions, { key: 'projects.cost.write', scope: 'entity' }],
    };
    expect(await failure(managerWithWrite, addCostLine, input)).toMatchObject({
      code: 'forbidden',
    });
    for (const agent of ['agent:orchestrator', 'agent:chief'] as const) {
      expect(await failure(principalFor(agent, [E]), addCostLine, input)).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(await failure(executive, addCostLine, { ...input, entityId: OTHER })).toMatchObject({
      code: 'forbidden',
    });
    const line = await add(executive, projectId);
    expect(
      await failure(executive, reverseCostLine, { entityId: OTHER, lineId: line.id }),
    ).toMatchObject({ code: 'forbidden' });
    for (const who of [manager, engineer, otherAccounts]) {
      expect(await failure(who, reverseCostLine, { entityId: E, lineId: line.id })).toMatchObject({
        code: 'forbidden',
      });
    }
  });
});

describe('the Costs tab on a long project (review M1)', () => {
  it('shows the newest lines, counts and adds up every line, and marks a reversal beyond the shown ones', async () => {
    const projectId = await makeProject();
    const first = await run<CostLineDto>(executive, addCostLine, {
      entityId: E,
      projectId,
      kind: 'labour',
      quantity: '1',
      rate: '700.00',
    });
    // 501 older lines of ₹10 written outside the commands, and the first line's reversal dated
    // before all of them, so it is not among the lines shown.
    const reversal = nextId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount,
                   created_at, created_by)
          select (${P} || lpad(to_hex(4096 + g), 4, '0'))::uuid, ${E}, ${projectId}, 'other_direct', 1, 10.00,
                 10.00, now() - interval '1 day' + g * interval '1 second', ${executive.id}
            from generate_series(1, 501) g`;
        await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount,
                   reverses_id, created_at, created_by)
          values (${reversal}, ${E}, ${projectId}, 'labour', -1, 700.00, -700.00, ${first.id},
                  now() - interval '2 days', ${executive.id})`;
      }),
    );
    const costs = await asPrincipal(executive, (ctx) =>
      getProjectCosts(ctx, { entityId: E, projectId }),
    );
    expect(costs.lineCount).toBe(503);
    expect(costs.lines).toHaveLength(500);
    // ₹700 − ₹700 + 501 × ₹10, over every line, not only those shown.
    expect(costs.total).toBe('5010.00');
    // Newest first: the first line leads, marked reversed by a line not shown.
    expect(costs.lines[0]?.id).toBe(first.id);
    expect(costs.lines[0]?.reversedById).toBe(reversal);
    expect(costs.lines.some((l) => l.id === reversal)).toBe(false);
  });
});

describe('cost values reach no reader without finance.cost.read', () => {
  it('the Costs tab and the contractor list are refused before anything is read', async () => {
    const projectId = await makeProject();
    for (const who of [manager, engineer, principalFor('agent:chief', [E])]) {
      await expect(
        asPrincipal(who, (ctx) => getProjectCosts(ctx, { entityId: E, projectId })),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        asPrincipal(who, (ctx) => listContractors(ctx, { entityId: E })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    const list = await asPrincipal(executive, (ctx) => listContractors(ctx, { entityId: E }));
    expect(list.contractors.map((c) => c.id)).toContain(contractor);
    expect(list.contractors.map((c) => c.id)).not.toContain(supplier);
  });

  it('an Executive speaking to Talk to Shakti reads none, on either pool', async () => {
    const projectId = await makeProject();
    await run(executive, addCostLine, {
      entityId: E,
      projectId,
      kind: 'labour',
      quantity: '1',
      rate: '100.00',
    });
    const voice = voiceSessionPrincipal(executive, newId(), [E]);
    if (!voice) throw new Error('no voice principal');
    await expect(
      asPrincipal(voice, (ctx) => getProjectCosts(ctx, { entityId: E, projectId })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    for (const reader of [false, true]) {
      const seen = await withRequestContext(
        voice,
        {},
        async ({ tx }) =>
          (await tx.execute(
            sql`select count(*)::int as n from project_cost_lines where project_id = ${projectId}`,
          )) as unknown as { n: number }[],
        { reader },
      );
      expect(seen[0]?.n).toBe(0);
    }
    // The Executive's own reader pool reads it.
    const own = await withRequestContext(
      executive,
      {},
      async ({ tx }) =>
        (await tx.execute(
          sql`select count(*)::int as n from project_cost_lines where project_id = ${projectId}`,
        )) as unknown as { n: number }[],
      { reader: true },
    );
    expect(own[0]?.n).toBe(1);
  });
});
