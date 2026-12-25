import {
  DomainError,
  PipelineSettingsViewDto,
  SavePipelineInput,
  type ChangedThing,
  type SavedStageInput,
} from '@shakti/contracts';
import { changedMeanwhile, changedRows, lastChangers } from '../../command/changed-meanwhile';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import {
  assertNameFree,
  assertRemovable,
  assertRecorded,
  bothEdits,
  insertStage,
  lockPipeline,
  lockStages,
  nameEdit,
  removeStage,
  renumber,
  requiredFieldsEdit,
  requiredFieldsOf,
  stageMissing,
  standardOrder,
  toPipelineDto,
  toStageDto,
  writePipeline,
  writeStage,
  type PipelineRow,
  type StageEdit,
  type StageRow,
} from './pipeline-settings';

/**
 * Runs a check and says where in the form its refusal belongs (`stages.2.name`), so the page
 * marks that row: a save of ten rows refused with a sentence alone would not say which.
 */
async function at<T>(path: string, check: () => T | Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (error) {
    if (!(error instanceof DomainError) || error.code !== 'validation_failed') throw error;
    const issues = [{ path, message: error.details?.reason }];
    throw new DomainError(error.code, error.message, { ...error.details, issues });
  }
}

/**
 * The pipeline and its live stages must be what the person's form showed when it was opened; if
 * not, the refusal says who changed what, as far as the audit trail tells the caller.
 */
async function assertAsOpened(
  ctx: CommandContext,
  opened: SavePipelineInput['opened'],
  pipeline: PipelineRow,
  live: readonly StageRow[],
): Promise<void> {
  const now = toPipelineDto(pipeline);
  const fields = (['name', 'lockHours', 'firstContactSlaMinutes'] as const).filter(
    (field) => opened[field] !== now[field],
  );
  const stages = live.map((s) => ({ id: s.id, name: s.name, requiredFields: requiredFieldsOf(s) }));
  const things: ChangedThing[] = [
    ...fields.map((field) => ({ how: 'changed' as const, field })),
    ...changedRows(opened.stages, stages, {
      id: (s) => s.id,
      same: (a, b) => a.name === b.name && a.requiredFields.join() === b.requiredFields.join(),
      called: (s) => ({ name: s.name }),
    }),
  ];
  if (things.length === 0) return;
  const shown = new Map(opened.stages.map((s) => [s.id, s]));
  const changed = stages.flatMap(({ id, name, requiredFields }) => {
    const then = shown.get(id);
    if (then === undefined) return [];
    return [
      ...(then.name === name ? [] : [{ ids: [id], fields: ['name'] }]),
      ...(then.requiredFields.join() === requiredFields.join()
        ? []
        : [{ ids: [id], fields: ['requiredFields'] }]),
    ];
  });
  const gone = [...shown.keys()].filter((id) => !live.some((s) => s.id === id));
  const by = [
    ...live.map((s) => (shown.has(s.id) ? null : s.createdBy)),
    ...(await lastChangers(
      ctx,
      'pipeline',
      fields.map((field) => ({ ids: [pipeline.id], fields: [field] })),
    )),
    ...(await lastChangers(ctx, 'pipeline_stage', [
      ...changed,
      ...gone.map((id) => ({ ids: [id], fields: ['archivedAt'] })),
      ...(things.some((thing) => thing.how === 'order')
        ? [{ ids: live.map((s) => s.id), fields: ['position'] }]
        : []),
    ])),
  ];
  throw await changedMeanwhile(ctx, 'pipeline_changed_meanwhile', by, things);
}

/** Every live stage once, the open and the new ones first, then Won and Lost where they stood. */
function assertOrder(rows: SavePipelineInput['stages'], live: readonly StageRow[]): void {
  const byId = new Map(live.map((s) => [s.id, s]));
  const kindOf = (row: SavedStageInput) => (row.id === null ? 'open' : byId.get(row.id)?.kind);
  const closing = live.filter((s) => s.kind !== 'open').map((s) => s.id);
  const tail = rows.slice(rows.length - closing.length);
  const whole = rows.filter((r) => r.id !== null).length === live.length;
  if (
    !whole ||
    !tail.every((r, i) => r.id === closing[i]) ||
    rows.filter((r) => kindOf(r) !== 'open').length !== closing.length
  ) {
    throw new DomainError('validation_failed', 'the form must hold every stage once, in order', {
      reason: 'stage_order_mismatch',
    });
  }
}

/** What the form asks of the stages, once every check it can fail by itself has passed. */
interface StagePlan {
  /** The stages kept with a new name or new needs, by id. */
  edits: Map<string, StageEdit>;
  /** The stages to remove, each with its place in the form. */
  leaving: { stage: StageRow; path: string }[];
}

/**
 * The form's rows against the live stages. Names, and which stage is first, are judged by how the
 * pipeline ends, so two stages may swap names, and the first may go once another stands before it.
 */
async function planStages(
  rows: SavePipelineInput['stages'],
  live: readonly StageRow[],
): Promise<StagePlan> {
  const byId = new Map(live.map((s) => [s.id, s]));
  for (const { id } of rows) if (id !== null && !byId.has(id)) throw stageMissing(id);
  await at('stages', () => {
    assertOrder(rows, live);
  });

  const plan: StagePlan = { edits: new Map(), leaving: [] };
  /** How the pipeline ends: a row's id, or its place while it has none. */
  const ending = rows.flatMap((row, i) =>
    row.removed ? [] : [{ id: row.id ?? String(i), name: row.name, archivedAt: null }],
  );
  for (const [i, row] of rows.entries()) {
    const path = `stages.${String(i)}`;
    const stage = row.id === null ? undefined : byId.get(row.id);
    if (row.removed) {
      if (stage === undefined) continue;
      await at(path, () => {
        assertRemovable(stage, rows[0]?.id ?? undefined);
      });
      plan.leaving.push({ stage, path });
      continue;
    }
    if (row.name !== stage?.name) {
      await at(`${path}.name`, () => {
        assertNameFree(ending, row.name, row.id ?? String(i));
      });
    }
    if (stage === undefined) {
      await at(`${path}.requiredFields`, () => {
        assertRecorded(row.requiredFields);
      });
      continue;
    }
    let edit = nameEdit(stage, row.name);
    if (row.requiredFields.join(',') !== requiredFieldsOf(stage).join(',')) {
      const needs = await at(`${path}.requiredFields`, () =>
        requiredFieldsEdit(stage, row.requiredFields),
      );
      edit = bothEdits(edit, needs);
    }
    if (Object.keys(edit.set).length > 0) plan.edits.set(stage.id, edit);
  }
  return plan;
}

/** Writes the plan and the new stages, and audits each stage that changed once, with all of it. */
async function writeStages(
  ctx: CommandContext,
  pipeline: PipelineRow,
  stages: readonly StageRow[],
  rows: SavePipelineInput['stages'],
  plan: StagePlan,
): Promise<StageRow[]> {
  const after = new Map(stages.map((s) => [s.id, s]));
  const changes = new Map<
    string,
    { before: Record<string, unknown> | null; after: Record<string, unknown> }
  >();
  for (const { stage, path } of plan.leaving) {
    after.set(stage.id, await at(path, () => removeStage(ctx, stage)));
    changes.set(stage.id, {
      before: { archivedAt: null },
      after: { archivedAt: ctx.now.toISOString() },
    });
  }
  for (const [id, edit] of plan.edits) {
    const stage = after.get(id);
    if (stage === undefined) continue;
    after.set(id, await writeStage(ctx, stage, edit.set));
    changes.set(id, { before: edit.before, after: edit.after });
  }
  const openIds: string[] = [];
  let last = stages.reduce((max, s) => Math.max(max, s.position), 0);
  for (const row of rows) {
    if (row.removed) continue;
    if (row.id !== null) {
      if (after.get(row.id)?.kind === 'open') openIds.push(row.id);
      continue;
    }
    last += 1;
    const { name, requiredFields } = row;
    const stage = await insertStage(ctx, pipeline, { name, requiredFields, position: last });
    after.set(stage.id, stage);
    openIds.push(stage.id);
    changes.set(stage.id, {
      before: null,
      after: requiredFields.length === 0 ? { name } : { name, requiredFields },
    });
  }

  const all = [...after.values()];
  const order = standardOrder(all, openIds);
  const moves = await renumber(ctx, all, order);
  const saved = order.flatMap((id, i) => {
    const stage = after.get(id);
    return stage === undefined ? [] : [{ ...stage, position: i + 1 }];
  });
  for (const { id, position } of saved) {
    const change = changes.get(id);
    const move = moves.get(id);
    const isNew = change?.before === null;
    if (change === undefined && move === undefined) continue;
    ctx.audit({
      aggregateType: 'pipeline_stage',
      aggregateId: id,
      entityId: pipeline.entityId,
      before: isNew
        ? null
        : { ...change?.before, ...(move === undefined ? {} : { position: move.from }) },
      after: { ...change?.after, ...(isNew || move !== undefined ? { position } : {}) },
    });
  }
  return saved;
}

/**
 * `crm.pipeline.save`: a pipeline's name and times, its stages' names, needs and order, new stages
 * and removed ones, saved at once or not at all, with the checks and the writes of the five
 * commands that change one thing each (`pipeline-settings.ts`).
 *
 * The form's `opened` must be the pipeline as it is under the lock, so what another Executive
 * saved meanwhile is never overwritten (`pipeline_changed_meanwhile`).
 */
export const savePipeline = defineCommand({
  name: 'crm.pipeline.save',
  permission: 'crm.config.write',
  minScope: 'all',
  peopleOnly: true,
  input: SavePipelineInput,
  output: PipelineSettingsViewDto,
  auditFields: [
    'name',
    'lockHours',
    'firstContactSlaMinutes',
    'requiredFields',
    'position',
    'archivedAt',
  ],
  // Without `opened`: each row's `before` says what it was for the things that changed.
  auditInput: ({ pipelineId, name, lockHours, firstContactSlaMinutes, stages }) => ({
    pipelineId,
    name,
    lockHours,
    firstContactSlaMinutes,
    stages,
  }),
  async handler(ctx, input) {
    const pipeline = await lockPipeline(ctx, input.pipelineId);
    const stages = await lockStages(ctx, pipeline.id);
    const live = stages.filter((s) => s.archivedAt === null);
    await assertAsOpened(ctx, input.opened, pipeline, live);
    const plan = await planStages(input.stages, live);

    // Compared with what the form showed: a pipeline without lock hours of its own shows the
    // default, and a save that left it alone does not write it.
    const shown = toPipelineDto(pipeline);
    const { name, lockHours, firstContactSlaMinutes } = input;
    const saved = await writePipeline(ctx, pipeline, {
      ...(name === shown.name ? {} : { name }),
      ...(lockHours === shown.lockHours ? {} : { lockHours }),
      ...(firstContactSlaMinutes === shown.firstContactSlaMinutes
        ? {}
        : { firstContactSlaMinutes }),
    });
    const rows = await writeStages(ctx, pipeline, stages, input.stages, plan);
    return {
      pipeline: toPipelineDto(saved),
      stages: rows.filter((s) => s.archivedAt === null).map(toStageDto),
    };
  },
});
