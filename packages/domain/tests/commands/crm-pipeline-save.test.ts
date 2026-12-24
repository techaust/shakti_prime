import {
  newId,
  type ChangedThing,
  type DomainError,
  type PipelineSettingsViewDto,
  type Principal,
  type SavedStageInput,
  type SavePipelineInput,
  type StageExitField,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { moveOpportunityStage } from '../../src/commands/crm/move-opportunity-stage';
import {
  archiveStage,
  createStage,
  reorderStages,
  updatePipeline,
  updateStage,
} from '../../src/commands/crm/pipeline-settings';
import { savePipeline } from '../../src/commands/crm/save-pipeline';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { openLeadsByStage } from '../../src/queries/crm/open-leads';
import { listPipelineSettings } from '../../src/queries/crm/pipeline-settings';
import { pipelineMaker, stagesOf, type TestPipeline } from '../fixtures/pipelines';
import { heldCommand, meets } from '../held-command';

// `crm.pipeline.save` (docs/runs/phase7/vs-settings-work.md, point 2): a pipeline and its stages
// saved once, on the checks of the five commands it joins. Every test works on a pipeline it makes.

const pipelines = pipelineMaker();
const testPipeline = pipelines.make;
const SECOND = 'The second Executive';

let exec: Principal;
let second: Principal;
let execOne: Principal;
let execTwo: Principal;
let gm: Principal;
let caller: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const { id } = await createTestUser([{ entityId: 1, roleKey: 'executive' }], { name: SECOND });
  second = principalFor('executive', [1, 2, 3, 4], { id });
  execOne = await createTestPrincipal('executive', [1]);
  execTwo = await createTestPrincipal('executive', [2]);
  gm = await createTestPrincipal('general_manager', [1]);
  caller = await createTestPrincipal('tele_caller_cc', [1]);
});

afterAll(async () => {
  await pipelines.clean();
  await closeDb();
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}
const save = (principal: Principal, input: unknown) =>
  run(principal, savePipeline, input) as Promise<PipelineSettingsViewDto>;

function refusal(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (e: unknown) => e,
  );
}

type KeptStage = Extract<SavedStageInput, { removed: false }>;
const kept = (row: SavedStageInput | undefined): KeptStage => {
  if (row?.removed !== false) throw new Error('not a kept stage');
  return row;
};

/** A pipeline as the page reads it. */
async function viewOf(
  pipelineId: string,
  as: Principal = exec,
): Promise<PipelineSettingsViewDto | undefined> {
  const all = await asPrincipal(as, (ctx) => listPipelineSettings(ctx));
  return all.find((v) => v.pipeline.id === pipelineId);
}

/** The form as it opens: what the page shows, sent back with nothing changed. */
async function opened(pipelineId: string, as: Principal = exec): Promise<SavePipelineInput> {
  const view = await viewOf(pipelineId, as);
  if (view === undefined) throw new Error('the pipeline is not shown');
  const { name, lockHours, firstContactSlaMinutes } = view.pipeline;
  const stages = view.stages.map(({ id, name, requiredFields }) => ({ id, name, requiredFields }));
  return {
    pipelineId,
    opened: { name, lockHours, firstContactSlaMinutes, stages },
    name,
    lockHours,
    firstContactSlaMinutes,
    stages: stages.map((s) => ({ ...s, removed: false })),
  };
}

const added = (name: string, requiredFields: StageExitField[] = []): SavedStageInput => ({
  removed: false,
  id: null,
  name,
  requiredFields,
});
/** The rows with the stage `id` changed by `change`. */
const withRow = (
  form: SavePipelineInput,
  id: string,
  change: (row: KeptStage) => SavedStageInput,
): SavePipelineInput => ({
  ...form,
  stages: form.stages.map((s) => (s.id === id ? change(kept(s)) : s)),
});
const removed = (row: KeptStage): SavedStageInput => ({ removed: true, id: row.id ?? '' });
/** The rows in the order of `ids`, then the rest as they stand. */
const inOrder = (form: SavePipelineInput, ids: readonly string[]): SavePipelineInput => ({
  ...form,
  stages: [
    ...ids.flatMap((id) => form.stages.filter((s) => s.id === id)),
    ...form.stages.filter((s) => s.id === null || !ids.includes(s.id)),
  ],
});

/** The pipeline and every stage as the database holds them, to show that nothing was written. */
async function stored(pipelineId: string) {
  const [pipeline] = await asMigrator(
    (m) => m`select name, lock_hours, first_contact_sla_minutes, updated_at
               from pipelines where id = ${pipelineId}`,
  );
  return { pipeline, stages: await stagesOf(pipelineId) };
}

async function leadIn(p: TestPipeline, state: 'open' | 'nurture' | 'lost', entityId = 2) {
  const account = newId();
  const lead = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by) values (${account}, 'farm', 'Held stage', ${exec.id})`;
    await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
            values (${newId()}, ${account}, ${entityId}, ${exec.id}, ${exec.id})`;
    await m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, state, created_by)
            values (${lead}, ${entityId}, ${account}, ${p.id}, ${p.stages.contacted}, ${exec.id}, ${state}, ${exec.id})`;
  });
  return lead;
}

describe('who may save a pipeline', () => {
  it('nobody without crm.config.write, and no agent', async () => {
    const p = await testPipeline(1);
    const form = { ...(await opened(p.id)), name: 'Not theirs' };
    const before = await stored(p.id);
    for (const principal of [gm, caller, principalFor('agent:triage', [1])]) {
      const error = await refusal(save(principal, form));
      expect(error).toMatchObject({ code: 'forbidden' });
      expect(failureOf(error)?.stage).toBe('guard');
    }
    expect(await stored(p.id)).toEqual(before);
  });

  it("nobody outside the pipeline's company, who learns nothing of it", async () => {
    const p = await testPipeline(2);
    const form = { ...(await opened(p.id, execTwo)), name: 'Company two' };
    const before = await stored(p.id);
    const theirs = await refusal(save(execOne, form));
    expect(theirs).toMatchObject({ code: 'not_found', details: { reason: 'pipeline_missing' } });
    const nobodys = await refusal(save(execOne, { ...form, pipelineId: newId() }));
    expect(nobodys).toMatchObject({ code: 'not_found', details: { reason: 'pipeline_missing' } });
    expect(await stored(p.id)).toEqual(before);
    // The company itself changes it.
    expect(await save(execTwo, form)).toMatchObject({
      pipeline: { entityId: 2, name: 'Company two' },
    });
  });

  it('nobody acting for one company on a pipeline shared by all', async () => {
    const p = await testPipeline();
    const form = { ...(await opened(p.id)), name: 'Shared by all' };
    const before = await stored(p.id);
    const refused = { code: 'forbidden', details: { reason: 'config_group_scope' } };
    expect(await refusal(save(execOne, form))).toMatchObject(refused);
    // An Executive of every company, with one company chosen at the top of the page.
    const narrowed = withRequestContext(exec, { entityIds: [1] }, (context) =>
      runCommand(savePipeline, { context, audit, outbox }, form),
    );
    expect(await refusal(narrowed)).toMatchObject(refused);
    expect(await stored(p.id)).toEqual(before);
    expect(await save(exec, form)).toMatchObject({ pipeline: { name: 'Shared by all' } });
  });
});

describe('one save', () => {
  it('writes names, times, needs, a new stage, a removed one and the order, and answers what the page then reads', async () => {
    const p = await testPipeline();
    const s = p.stages;
    let form = inOrder(await opened(p.id), [s.new, s.quoted, s.contacted, s.qualified]);
    form = withRow(form, s.contacted, removed);
    form = withRow(form, s.qualified, (r) => ({
      ...r,
      name: 'Ready',
      requiredFields: ['village'],
    }));
    form = withRow(form, s.won, (r) => ({ ...r, name: 'Sold' }));
    form.stages.splice(1, 0, added('Site survey', ['pin', 'site']));
    const recorded = memoryAuditSink();
    const answer = await asPrincipal(exec, (context) =>
      runCommand(
        savePipeline,
        { context, audit: recorded, outbox },
        { ...form, name: 'Pumps north', lockHours: 72, firstContactSlaMinutes: 30 },
      ),
    );

    expect(answer).toEqual(await viewOf(p.id));
    expect(answer.pipeline).toMatchObject({
      name: 'Pumps north',
      lockHours: 72,
      firstContactSlaMinutes: 30,
    });
    expect(answer.stages.map((x) => [x.name, x.position, x.requiredFields])).toEqual([
      ['New', 1, []],
      ['Site survey', 2, ['pin', 'site']],
      ['Quoted', 3, []],
      ['Ready', 4, ['village']],
      ['Sold', 5, []],
      ['Lost', 6, []],
    ]);
    const survey = answer.stages[1]?.id;
    expect((await stagesOf(p.id)).at(-1)).toMatchObject({
      id: s.contacted,
      position: 7,
      archived: true,
    });

    // One row for each thing that changed, with only what changed of it.
    const rows = recorded.records.map((r) => [r.aggregateId, r.entityId, r.before, r.after]);
    expect(rows).toHaveLength(6);
    expect(rows).toEqual(
      expect.arrayContaining([
        [
          p.id,
          null,
          { name: 'Test pipeline', lockHours: null, firstContactSlaMinutes: null },
          { name: 'Pumps north', lockHours: 72, firstContactSlaMinutes: 30 },
        ],
        [survey, null, null, { name: 'Site survey', requiredFields: ['pin', 'site'], position: 2 }],
        [s.quoted, null, { position: 4 }, { position: 3 }],
        [
          s.qualified,
          null,
          { name: 'Qualified', requiredFields: [], position: 3 },
          { name: 'Ready', requiredFields: ['village'], position: 4 },
        ],
        [
          s.contacted,
          null,
          { archivedAt: null, position: 2 },
          { archivedAt: expect.any(String) as string, position: 7 },
        ],
        [s.won, null, { name: 'Won' }, { name: 'Sold' }],
      ]),
    );
    // New and Lost stand where they stood, so they have none.
    expect(rows.map(([id]) => id)).not.toContain(s.new);
    expect(rows.map(([id]) => id)).not.toContain(s.lost);
    for (const r of recorded.records) {
      expect(r.command).toBe('crm.pipeline.save');
      expect(r.input).toMatchObject({ pipelineId: p.id, name: 'Pumps north' });
      expect(r.input).not.toHaveProperty('opened');
    }
  });

  it("changes a company's own pipeline in that company's name", async () => {
    const p = await testPipeline(1);
    const form = await opened(p.id, execOne);
    form.stages.splice(4, 0, added('Site survey'));
    const recorded = memoryAuditSink();
    await asPrincipal(execOne, (context) =>
      runCommand(savePipeline, { context, audit: recorded, outbox }, form),
    );
    expect(recorded.records.map((r) => r.entityId)).toEqual([1, 1, 1]);
    const [row] = await asMigrator(
      (m) => m<{ entity_id: number; key: string; created_by: string }[]>`
        select entity_id, key, created_by from pipeline_stages
         where pipeline_id = ${p.id} and name = 'Site survey'`,
    );
    expect(row).toMatchObject({ entity_id: 1, created_by: execOne.id });
    expect(row?.key).toMatch(/^custom_/);
  });

  it('writes nothing when nothing changed, not even the time limit a pipeline takes from the default', async () => {
    const p = await testPipeline();
    const before = await stored(p.id);
    expect(before.pipeline).toMatchObject({ lock_hours: null });
    const recorded = memoryAuditSink();
    const answer = await asPrincipal(exec, async (context) =>
      runCommand(savePipeline, { context, audit: recorded, outbox }, await opened(p.id)),
    );
    expect(answer).toEqual(await viewOf(p.id));
    expect(await stored(p.id)).toEqual(before);
    expect(recorded.records.map((r) => r.aggregateId)).toEqual([null]);
    // A new name leaves the default where it is.
    await save(exec, { ...(await opened(p.id)), name: 'Named again' });
    expect((await stored(p.id)).pipeline).toMatchObject({ name: 'Named again', lock_hours: null });
  });

  it('judges names by how the pipeline ends: two swapped, and one taken from a removed stage', async () => {
    const p = await testPipeline();
    const s = p.stages;
    let form = await opened(p.id);
    form = withRow(form, s.qualified, (r) => ({ ...r, name: 'Quoted' }));
    form = withRow(form, s.quoted, (r) => ({ ...r, name: 'qualified' }));
    form = withRow(form, s.contacted, removed);
    form.stages.splice(4, 0, added('Contacted'));
    const answer = await save(exec, form);
    expect(answer.stages.map((x) => x.name)).toEqual([
      'New',
      'Quoted',
      'qualified',
      'Contacted',
      'Won',
      'Lost',
    ]);
  });

  it('removes the first stage once another stands before it', async () => {
    const p = await testPipeline();
    const s = p.stages;
    await run(exec, reorderStages, {
      pipelineId: p.id,
      stageIds: [s.contacted, s.new, s.qualified, s.quoted],
    });
    const form = withRow(await opened(p.id), s.contacted, removed);
    expect(await refusal(save(exec, form))).toMatchObject({
      details: { reason: 'stage_first_open' },
    });
    const answer = await save(exec, inOrder(form, [s.new, s.contacted]));
    expect(answer.stages[0]).toMatchObject({ id: s.new, position: 1 });
  });

  it('keeps what the form does not show of a stage it changes', async () => {
    const p = await testPipeline();
    const s = p.stages;
    await asMigrator(async (m) => {
      // A detail leads do not carry yet, asked for before the check was made, and another rule.
      await m`update pipeline_stages set stage_exit_rules_json = '{"requiredFields": ["stateCode"], "note": 1}'
               where id = ${s.contacted}`;
      await m`update pipeline_stages set stage_exit_rules_json = '{"note": 2}' where id = ${s.new}`;
    });
    let form = withRow(await opened(p.id), s.contacted, (r) => ({ ...r, name: 'Rung' }));
    form = withRow(form, s.new, (r) => ({ ...r, requiredFields: ['source'] }));
    await save(exec, form);
    const rows = await stagesOf(p.id);
    expect(rows.find((r) => r.id === s.contacted)).toMatchObject({
      name: 'Rung',
      rules: { requiredFields: ['stateCode'], note: 1 },
    });
    expect(rows.find((r) => r.id === s.new)?.rules).toEqual({
      requiredFields: ['source'],
      note: 2,
    });
  });

  it('acts once when the button is pressed twice', async () => {
    const p = await testPipeline();
    const form = await opened(p.id);
    form.stages.splice(4, 0, added('Site survey'));
    const idempotencyKey = newId();
    const press = () =>
      asPrincipal(exec, (context) =>
        runCommand(savePipeline, { context, audit, outbox, idempotencyKey }, form),
      );
    const [one, two] = await Promise.all([press(), press()]);
    expect(two).toEqual(one);
    expect((await stagesOf(p.id)).filter((x) => x.name === 'Site survey')).toHaveLength(1);
    // The same form sent again as a new save is about a pipeline that has changed since.
    expect(await refusal(save(exec, form))).toMatchObject({ code: 'conflict' });
  });
});

describe('what the five commands refuse, the save refuses, and saves nothing', () => {
  const cases: {
    name: string;
    reason: string;
    field: string;
    change: (form: SavePipelineInput, p: TestPipeline) => SavePipelineInput;
    before?: (p: TestPipeline) => Promise<unknown>;
  }[] = [
    {
      name: 'a name another stage has, whatever its case',
      reason: 'stage_name_taken',
      field: 'stages.1.name',
      change: (f, p) => withRow(f, p.stages.contacted, (r) => ({ ...r, name: 'QUOTED' })),
    },
    {
      name: 'a new stage with a name in use',
      reason: 'stage_name_taken',
      field: 'stages.4.name',
      change: (f) => ({ ...f, stages: f.stages.toSpliced(4, 0, added('won')) }),
    },
    {
      name: 'two new stages of one name',
      reason: 'stage_name_taken',
      field: 'stages.4.name',
      change: (f) => ({
        ...f,
        stages: f.stages.toSpliced(4, 0, added('Site survey'), added('site survey')),
      }),
    },
    {
      name: 'details asked of Won',
      reason: 'stage_closing',
      field: 'stages.4.requiredFields',
      change: (f, p) => withRow(f, p.stages.won, (r) => ({ ...r, requiredFields: ['village'] })),
    },
    {
      name: 'a detail leads do not carry',
      reason: 'stage_field_not_recorded',
      field: 'stages.0.requiredFields',
      change: (f, p) => withRow(f, p.stages.new, (r) => ({ ...r, requiredFields: ['stateCode'] })),
    },
    {
      name: 'such a detail on a new stage',
      reason: 'stage_field_not_recorded',
      field: 'stages.1.requiredFields',
      change: (f) => ({
        ...f,
        stages: f.stages.toSpliced(1, 0, added('Site survey', ['stateCode'])),
      }),
    },
    {
      name: 'Lost removed',
      reason: 'stage_closing',
      field: 'stages.5',
      change: (f, p) => withRow(f, p.stages.lost, removed),
    },
    {
      name: 'a stage every pipeline keeps, removed',
      reason: 'stage_protected',
      field: 'stages.2',
      change: (f, p) => withRow(f, p.stages.qualified, removed),
    },
    {
      name: 'the first stage removed',
      reason: 'stage_first_open',
      field: 'stages.0',
      change: (f, p) =>
        withRow(inOrder(f, [p.stages.contacted, p.stages.new]), p.stages.contacted, removed),
    },
    {
      name: 'a stage removed that holds an open lead of any company',
      reason: 'stage_has_open_leads',
      field: 'stages.1',
      before: (p) => leadIn(p, 'open'),
      change: (f, p) => withRow(f, p.stages.contacted, removed),
    },
    {
      name: 'a stage removed that holds a lead set to follow up later',
      reason: 'stage_has_open_leads',
      field: 'stages.1',
      before: (p) => leadIn(p, 'nurture'),
      change: (f, p) => withRow(f, p.stages.contacted, removed),
    },
    {
      name: 'a stage left out',
      reason: 'stage_order_mismatch',
      field: 'stages',
      change: (f) => ({ ...f, stages: f.stages.toSpliced(1, 1) }),
    },
    {
      name: 'Won before an open stage',
      reason: 'stage_order_mismatch',
      field: 'stages',
      change: (f, p) => inOrder(f, [p.stages.new, p.stages.won]),
    },
    {
      name: 'Lost before Won',
      reason: 'stage_order_mismatch',
      field: 'stages',
      change: (f, p) =>
        inOrder(f, [
          p.stages.new,
          p.stages.contacted,
          p.stages.qualified,
          p.stages.quoted,
          p.stages.lost,
        ]),
    },
  ];

  it.each(cases)('$name', async ({ reason, field, change, before }) => {
    const p = await testPipeline();
    await before?.(p);
    // Everything else of the form is a change the command would take.
    let form = withRow(await opened(p.id), p.stages.quoted, (r) => ({ ...r, name: 'Quoted' }));
    form = { ...change(form, p), name: 'Never saved', lockHours: 5 };
    const untouched = await stored(p.id);
    const requestId = newId();
    const error = await refusal(
      withRequestContext(exec, { requestId }, (context) =>
        runCommand(savePipeline, { context, audit, outbox }, form),
      ),
    );
    expect(error).toMatchObject({
      code: 'validation_failed',
      details: { reason, issues: [{ path: field, message: reason }] },
    });
    expect(await stored(p.id)).toEqual(untouched);
    const [rows] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs where request_id = ${requestId}`,
    );
    expect(rows?.n).toBe(0);
  });

  it("a stage of another pipeline, removed or renamed, answered like one that doesn't exist", async () => {
    const p = await testPipeline();
    const other = await testPipeline(2);
    const form = await opened(p.id);
    const missing = { code: 'not_found', details: { reason: 'stage_unavailable' } };
    for (const id of [other.stages.contacted, newId()]) {
      const rows: SavedStageInput[] = [
        { removed: true, id },
        { removed: false, id, name: 'Not here', requiredFields: [] },
      ];
      for (const row of rows) {
        const input = { ...form, stages: form.stages.toSpliced(1, 0, row) };
        expect(await refusal(save(exec, input))).toMatchObject(missing);
      }
    }
    expect((await stagesOf(other.id)).map((x) => [x.name, x.archived])).toContainEqual([
      'Contacted',
      false,
    ]);
  });

  it('a name, a time or a list outside its range, before anything is read', async () => {
    const p = await testPipeline();
    const form = await opened(p.id);
    for (const input of [
      { ...form, name: 'x' },
      { ...form, lockHours: 0 },
      { ...form, lockHours: 721 },
      { ...form, firstContactSlaMinutes: 0 },
      { ...form, stages: [] },
      { ...form, stages: [...form.stages, form.stages[1]] },
      withRow(form, p.stages.new, (r) => ({ ...r, name: ' ' })),
      withRow(form, p.stages.new, (r) => ({ ...r, requiredFields: ['pin', 'pin'] })),
    ]) {
      const error = await refusal(save(exec, input));
      expect(error).toMatchObject({ code: 'validation_failed' });
      expect(failureOf(error)?.stage).toBe('input');
    }
  });

  it('a removed stage still holding leads leaves the other changes unsaved, and is removed once they are closed', async () => {
    const p = await testPipeline();
    const lead = await leadIn(p, 'open');
    let form = withRow(await opened(p.id), p.stages.contacted, removed);
    form = withRow(form, p.stages.new, (r) => ({ ...r, name: 'Fresh' }));
    expect(await refusal(save(exec, form))).toMatchObject({
      details: { reason: 'stage_has_open_leads' },
    });
    expect((await viewOf(p.id))?.stages.map((x) => x.name)).toEqual([
      'New',
      'Contacted',
      'Qualified',
      'Quoted',
      'Won',
      'Lost',
    ]);
    await asMigrator((m) => m`update opportunities set state = 'lost' where id = ${lead}`);
    expect((await save(exec, form)).stages.map((x) => x.name)).toEqual([
      'Fresh',
      'Qualified',
      'Quoted',
      'Won',
      'Lost',
    ]);
  });

  it('for a lead the page counts, and for one of a company the page cannot count', async () => {
    const p = await testPipeline();
    await leadIn(p, 'nurture', 2);
    const count = (as: Principal) =>
      asPrincipal(as, (ctx) =>
        openLeadsByStage(ctx, { pipelineIds: [p.id], states: ['open', 'nurture'] }),
      );
    expect(await count(exec)).toEqual([
      { entityId: 2, pipelineId: p.id, stageId: p.stages.contacted, leads: 1 },
    ]);
    expect(await count(execOne)).toEqual([]);
    const own = await testPipeline(1);
    await leadIn(own, 'open', 2);
    expect(await count(execOne)).toEqual([]);
    const form = withRow(await opened(own.id, execOne), own.stages.contacted, removed);
    expect(await refusal(save(execOne, form))).toMatchObject({
      details: { reason: 'stage_has_open_leads' },
    });
  });
});

describe('two people at once', () => {
  const changedMeanwhile = {
    code: 'conflict',
    details: { reason: 'pipeline_changed_meanwhile' },
  };

  it.each<{
    name: string;
    things: ChangedThing[];
    command: AnyCommand;
    input: (p: TestPipeline) => unknown;
  }>([
    {
      name: 'its name',
      things: [{ how: 'changed', field: 'name' }],
      command: updatePipeline,
      input: (p) => ({ pipelineId: p.id, name: 'Renamed' }),
    },
    {
      name: 'its lock hours',
      things: [{ how: 'changed', field: 'lockHours' }],
      command: updatePipeline,
      input: (p) => ({ pipelineId: p.id, lockHours: 12 }),
    },
    {
      name: 'its time limit',
      things: [{ how: 'changed', field: 'firstContactSlaMinutes' }],
      command: updatePipeline,
      input: (p) => ({ pipelineId: p.id, firstContactSlaMinutes: 20 }),
    },
    {
      name: "a stage's name",
      things: [{ how: 'changed', name: 'Quoted' }],
      command: updateStage,
      input: (p) => ({ stageId: p.stages.quoted, name: 'Price given' }),
    },
    {
      name: "a stage's needs",
      things: [{ how: 'changed', name: 'Quoted' }],
      command: updateStage,
      input: (p) => ({ stageId: p.stages.quoted, requiredFields: ['pin'] }),
    },
    {
      name: 'the order',
      things: [{ how: 'order' }],
      command: reorderStages,
      input: (p) => ({
        pipelineId: p.id,
        stageIds: [p.stages.new, p.stages.contacted, p.stages.quoted, p.stages.qualified],
      }),
    },
    {
      name: 'a stage more',
      things: [{ how: 'added', name: 'Site survey' }],
      command: createStage,
      input: (p) => ({ pipelineId: p.id, name: 'Site survey' }),
    },
    {
      name: 'a stage less',
      things: [{ how: 'removed', name: 'Contacted' }],
      command: archiveStage,
      input: (p) => ({ stageId: p.stages.contacted }),
    },
  ])('a form opened before another Executive changed $name is refused', async (other) => {
    const p = await testPipeline();
    const form = withRow(await opened(p.id), p.stages.new, (r) => ({ ...r, name: 'Fresh' }));
    await run(second, other.command, other.input(p));
    const before = await stored(p.id);
    const refused = (await refusal(save(exec, form))) as DomainError;
    expect(refused).toMatchObject(changedMeanwhile);
    // Who changed it and what, for the page to say.
    expect(refused.details?.changed).toEqual({ by: [SECOND], self: false, things: other.things });
    expect(await stored(p.id)).toEqual(before);
    // Opened again, the same change goes in.
    const again = withRow(await opened(p.id), p.stages.new, (r) => ({ ...r, name: 'Fresh' }));
    expect((await save(exec, again)).stages[0]?.name).toBe('Fresh');
  });

  it('two saves of one form: the second waits, then is told', async () => {
    const p = await testPipeline();
    const form = await opened(p.id);
    const first = await heldCommand<PipelineSettingsViewDto>(second, savePipeline, {
      ...form,
      name: 'The first',
    });
    const met = await meets(first, () => save(exec, { ...form, name: 'The second' }));
    expect(met).toMatchObject({ waited: true, refused: 'pipeline_changed_meanwhile' });
    expect((await viewOf(p.id))?.pipeline.name).toBe('The first');
  });

  it('a save and a change of one stage: the second waits, then is told', async () => {
    const p = await testPipeline();
    const form = { ...(await opened(p.id)), name: 'The second' };
    const first = await heldCommand(second, updateStage, {
      stageId: p.stages.quoted,
      name: 'Price given',
    });
    const met = await meets(first, () => save(exec, form));
    expect(met).toMatchObject({ waited: true, refused: 'pipeline_changed_meanwhile' });
  });
});

describe('a lead entering a stage while the save removes it', () => {
  const newLead = (p: TestPipeline) => ({
    entityId: 1,
    pipelineKey: p.key,
    contact: { name: 'Stage lock customer', phone: testPhone() },
    account: { type: 'farm' },
  });
  const stageOfLead = async (id: string) => {
    const [row] = await asMigrator(
      (m) => m<{ stage: string }[]>`select stage_id as stage from opportunities where id = ${id}`,
    );
    return row?.stage;
  };
  const moveTo = (p: TestPipeline, id: string) => ({
    entityId: 1,
    opportunityId: id,
    stageId: p.stages.contacted,
  });

  it('waits for the save, then finds no such stage', async () => {
    const p = await testPipeline();
    const { id } = (await run(caller, createLead, newLead(p))) as { id: string };
    const form = withRow(await opened(p.id), p.stages.contacted, removed);
    const met = await meets(await heldCommand(exec, savePipeline, form), () =>
      run(caller, moveOpportunityStage, moveTo(p, id)),
    );
    expect(met).toMatchObject({ waited: true, refused: 'stage_missing' });
    expect(await stageOfLead(id)).toBe(p.stages.new);
  });

  it('is waited for, and the save is refused', async () => {
    const p = await testPipeline();
    const { id } = (await run(caller, createLead, newLead(p))) as { id: string };
    const form = withRow(await opened(p.id), p.stages.contacted, removed);
    const met = await meets(await heldCommand(caller, moveOpportunityStage, moveTo(p, id)), () =>
      save(exec, { ...form, name: 'Never saved' }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'stage_has_open_leads' });
    expect((await viewOf(p.id))?.pipeline.name).toBe('Test pipeline');
  });

  it('as a new lead, when the stage new leads enter is moved and removed in one save', async () => {
    const p = await testPipeline();
    const s = p.stages;
    await run(exec, reorderStages, {
      pipelineId: p.id,
      stageIds: [s.contacted, s.new, s.qualified, s.quoted],
    });
    const form = withRow(inOrder(await opened(p.id), [s.new, s.contacted]), s.contacted, removed);
    const met = await meets(await heldCommand<{ id: string }>(caller, createLead, newLead(p)), () =>
      save(exec, form),
    );
    expect(met).toMatchObject({ waited: true, refused: 'stage_has_open_leads' });

    // The other way round, the new lead waits and enters the stage that is first then.
    await asMigrator((m) => m`delete from opportunities where id = ${met.held.id}`);
    const after = await meets(await heldCommand(exec, savePipeline, form), () =>
      run(caller, createLead, newLead(p)),
    );
    expect(after).toMatchObject({ waited: true, refused: undefined });
    expect(await stageOfLead((after.other as { id: string }).id)).toBe(s.new);
  });
});

describe('a save and the five commands run in turn', () => {
  /** A repeatable run of numbers from 0 to 1, so a failure comes back with its seed. */
  function numbers(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state / 2_147_483_648;
    };
  }
  const FIELDS: StageExitField[] = ['site', 'village', 'pin', 'source', 'pumpDepthFt'];

  /** A change of the form, by the places of its rows, so two pipelines take the same one. */
  function draw(next: () => number, rows: number) {
    const pick = (n: number) => Math.floor(next() * n);
    const open = rows - 2;
    return {
      name: next() < 0.5 ? 'Changed pipeline' : undefined,
      lockHours: next() < 0.5 ? 1 + pick(720) : undefined,
      limit: next() < 0.5 ? (next() < 0.3 ? null : 1 + pick(500)) : undefined,
      renamed: Array.from({ length: rows }, (_, i) =>
        next() < 0.3 ? (next() < 0.1 ? 'won' : `Stage ${String(i)}`) : undefined,
      ),
      needs: Array.from({ length: rows }, (_, i) =>
        next() < (i < open ? 0.3 : 0.03) ? FIELDS.filter(() => next() < 0.4) : undefined,
      ),
      removed: Array.from({ length: open }, () => next() < 0.15),
      added: Array.from({ length: pick(3) }, (_, i) => `Added ${String(i)}`),
      /** The places of the open rows and the new ones, in the order they end in. */
      weights: Array.from({ length: open + 2 }, () => (next() < 0.5 ? 0 : next())),
    };
  }

  /** The live pipeline without its ids, and what is archived. */
  async function shape(pipelineId: string) {
    const view = await viewOf(pipelineId);
    if (view === undefined) throw new Error('the pipeline is not shown');
    return {
      pipeline: { ...view.pipeline, id: '', key: '', updatedAt: '' },
      stages: view.stages.map((s) => ({
        ...s,
        id: '',
        pipelineId: '',
        key: s.key.startsWith('custom_') ? 'custom' : s.key,
      })),
      // Their order among themselves shows nowhere, so it may differ.
      archived: (await stagesOf(pipelineId))
        .filter((s) => s.archived)
        .map((s) => s.name)
        .sort(),
    };
  }

  it('end at the same pipeline, or are both refused', async () => {
    let refused = 0;
    let saved = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const [one, five] = [await testPipeline(), await testPipeline()];
      // Two stages of its own beside the standard six, so there is something to remove.
      for (const p of [one, five]) {
        for (const name of ['Visit booked', 'Visit done']) {
          await run(exec, createStage, { pipelineId: p.id, name });
        }
      }
      const form = await opened(one.id);
      const change = draw(numbers(seed), form.stages.length);
      const open = form.stages.length - 2;

      const row = (i: number): SavedStageInput => {
        const s = kept(form.stages[i]);
        if (change.removed[i] === true) return removed(s);
        const fields = change.needs[i] ?? s.requiredFields;
        return { ...s, name: change.renamed[i] ?? s.name, requiredFields: fields };
      };
      const places = Array.from({ length: open + change.added.length }, (_, i) => i).sort(
        (a, b) => (change.weights[a] ?? 0) - (change.weights[b] ?? 0),
      );
      const input: SavePipelineInput = {
        ...form,
        name: change.name ?? form.name,
        lockHours: change.lockHours ?? form.lockHours,
        firstContactSlaMinutes:
          change.limit === undefined ? form.firstContactSlaMinutes : change.limit,
        stages: [
          ...places.map((i) => (i < open ? row(i) : added(change.added[i - open] ?? ''))),
          row(open),
          row(open + 1),
        ],
      };
      const once = await refusal(save(exec, input));

      const theirs = (await opened(five.id)).stages.map((s) => s.id ?? '');
      const turn = async () => {
        const times = {
          ...(change.name === undefined ? {} : { name: change.name }),
          ...(change.lockHours === undefined ? {} : { lockHours: change.lockHours }),
          ...(change.limit === undefined ? {} : { firstContactSlaMinutes: change.limit }),
        };
        if (Object.keys(times).length > 0) {
          await run(exec, updatePipeline, { pipelineId: five.id, ...times });
        }
        const made: string[] = [];
        for (const name of change.added) {
          const stage = await run(exec, createStage, { pipelineId: five.id, name });
          made.push((stage as { id: string }).id);
        }
        await run(exec, reorderStages, {
          pipelineId: five.id,
          stageIds: places.map((i) => (i < open ? theirs[i] : made[i - open])),
        });
        for (const [i, stageId] of theirs.entries()) {
          if (change.removed[i] === true) await run(exec, archiveStage, { stageId });
        }
        for (const [i, stageId] of theirs.entries()) {
          if (change.removed[i] === true) continue;
          const before = kept(form.stages[i]);
          const name = change.renamed[i];
          const fields = change.needs[i];
          const edit = {
            ...(name === undefined || name === before.name ? {} : { name }),
            ...(fields === undefined || fields.join() === before.requiredFields.join()
              ? {}
              : { requiredFields: fields }),
          };
          if (Object.keys(edit).length > 0) await run(exec, updateStage, { stageId, ...edit });
        }
      };
      const inTurn = await refusal(turn());

      expect({ seed, refused: once !== undefined }).toEqual({
        seed,
        refused: inTurn !== undefined,
      });
      if (once === undefined) {
        saved += 1;
        expect({ seed, ...(await shape(one.id)) }).toEqual({ seed, ...(await shape(five.id)) });
      } else {
        refused += 1;
        expect(once, String(seed)).toMatchObject({ code: 'validation_failed' });
      }
    }
    // Both outcomes were met often enough to say something.
    expect(saved).toBeGreaterThan(8);
    expect(refused).toBeGreaterThan(5);
  });
});
