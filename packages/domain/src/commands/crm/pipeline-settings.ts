import {
  ArchiveStageInput,
  CreateStageInput,
  DomainError,
  newId,
  PipelineSettingsDto,
  PROTECTED_STAGE_KEYS,
  RECORDED_STAGE_EXIT_FIELDS,
  ReorderStagesInput,
  StageExitFieldSchema,
  StageSettingsDto,
  StageSettingsListDto,
  UpdatePipelineInput,
  UpdateStageInput,
  type StageExitField,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertConfigScope } from './config-scope';

/**
 * Pipelines and their stages, as an Executive shapes them on the pipelines settings page
 * (docs/03-roadmap-appendix/phase1.md §6.6, CRM-05, workshop CRM-1 and CRM-2). A stage is never deleted: an
 * archived stage keeps the leads that passed through it readable. Open stages come first in
 * position order, then Won and Lost, then archived stages; a lead enters at the first open stage.
 * `crm.pipeline.save` (`save-pipeline.ts`) does the work of all five at once, with the checks and
 * the writes of this file.
 */

export type PipelineRow = typeof schema.pipelines.$inferSelect;
export type StageRow = typeof schema.pipelineStages.$inferSelect;

const ps = schema.pipelineStages;

/**
 * The pipeline, read under the caller's policies, its scope checked, then locked. The scope is
 * checked before the lock because a lock reads under the update policy, which would hide a
 * pipeline out of scope as if it did not exist.
 */
export async function lockPipeline(ctx: CommandContext, pipelineId: string): Promise<PipelineRow> {
  const p = schema.pipelines;
  const [seen] = await ctx.tx
    .select({ entityId: p.entityId })
    .from(p)
    .where(eq(p.id, pipelineId))
    .limit(1);
  if (!seen) {
    throw new DomainError('not_found', `pipeline ${pipelineId} is not visible`, {
      reason: 'pipeline_missing',
    });
  }
  await assertConfigScope(ctx, seen.entityId);
  // No key update: the pipeline's id stays, so leads written meanwhile (whose foreign key takes a
  // key share lock) do not wait on a settings change.
  const [row] = await ctx.tx
    .select()
    .from(p)
    .where(eq(p.id, pipelineId))
    .limit(1)
    .for('no key update');
  if (!row) throw new DomainError('forbidden', `pipeline ${pipelineId} is outside write scope`);
  return row;
}

/**
 * Every stage of the pipeline, archived ones too, locked in position order. No key update, like
 * the pipeline: renaming or renumbering a stage never makes a lead written meanwhile wait.
 */
export async function lockStages(ctx: CommandContext, pipelineId: string): Promise<StageRow[]> {
  return ctx.tx
    .select()
    .from(ps)
    .where(eq(ps.pipelineId, pipelineId))
    .orderBy(asc(ps.position))
    .for('no key update');
}

/** The stage and its pipeline, both locked; an archived stage is not found. */
async function lockStage(
  ctx: CommandContext,
  stageId: string,
): Promise<{ stage: StageRow; stages: StageRow[] }> {
  const [seen] = await ctx.tx
    .select({ pipelineId: ps.pipelineId })
    .from(ps)
    .where(eq(ps.id, stageId))
    .limit(1);
  if (!seen) throw stageMissing(stageId);
  await lockPipeline(ctx, seen.pipelineId);
  const stages = await lockStages(ctx, seen.pipelineId);
  const stage = stages.find((s) => s.id === stageId);
  if (stage?.archivedAt !== null) throw stageMissing(stageId);
  return { stage, stages };
}

export function stageMissing(stageId: string): DomainError {
  return new DomainError('not_found', `stage ${stageId} is not available`, {
    reason: 'stage_unavailable',
  });
}

const ExitRules = z.object({ requiredFields: z.array(z.string()).optional() }).loose();

/** The fields a stage requires, as the catalogue names them; an unknown name is dropped. */
export function requiredFieldsOf(stage: Pick<StageRow, 'stageExitRulesJson'>): StageExitField[] {
  const parsed = ExitRules.safeParse(stage.stageExitRulesJson);
  const fields = parsed.success ? (parsed.data.requiredFields ?? []) : [];
  return fields.flatMap((f) => {
    const field = StageExitFieldSchema.safeParse(f);
    return field.success ? [field.data] : [];
  });
}

export function toStageDto(row: StageRow): StageSettingsDto {
  return StageSettingsDto.parse({
    id: row.id,
    pipelineId: row.pipelineId,
    key: row.key,
    name: row.name,
    position: row.position,
    kind: row.kind,
    requiredFields: requiredFieldsOf(row),
    archived: row.archivedAt !== null,
  });
}

export function toPipelineDto(row: PipelineRow): PipelineSettingsDto {
  return PipelineSettingsDto.parse({
    id: row.id,
    entityId: row.entityId,
    key: row.key,
    name: row.name,
    segment: row.segment,
    lockHours: row.lockHours ?? WORKSHOP_DEFAULTS.opportunity.handoverLockHours,
    firstContactSlaMinutes: row.firstContactSlaMinutes,
    updatedAt: row.updatedAt.toISOString(),
  });
}

/** Two live stages of one pipeline never share a name, whatever its case. */
export function assertNameFree(
  stages: readonly Pick<StageRow, 'id' | 'name' | 'archivedAt'>[],
  name: string,
  except?: string,
): void {
  const taken = stages.some(
    (s) => s.archivedAt === null && s.id !== except && s.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) {
    throw new DomainError('validation_failed', 'another stage has this name', {
      reason: 'stage_name_taken',
    });
  }
}

/**
 * The order positions follow: live open stages, then live Won and Lost stages, then archived
 * stages, each group in its current order unless `open` gives the open stages' order.
 */
export function standardOrder(stages: readonly StageRow[], open?: readonly string[]): string[] {
  const live = stages.filter((s) => s.archivedAt === null);
  return [
    ...(open ?? live.filter((s) => s.kind === 'open').map((s) => s.id)),
    ...live.filter((s) => s.kind !== 'open').map((s) => s.id),
    ...stages.filter((s) => s.archivedAt !== null).map((s) => s.id),
  ];
}

/** A stage's place before and after a renumbering. */
interface StageMove {
  from: number;
  to: number;
}

/**
 * Writes positions 1..n in `order` and answers each stage whose position changed. Positions are
 * unique per pipeline, so the stages that move first step aside to negative positions and then
 * take their new ones.
 */
export async function renumber(
  ctx: CommandContext,
  stages: readonly StageRow[],
  order: readonly string[],
): Promise<Map<string, StageMove>> {
  const place = new Map(order.map((id, i) => [id, i + 1]));
  const moves = new Map(
    stages.flatMap((s) => {
      const to = place.get(s.id);
      return to === undefined || to === s.position ? [] : [[s.id, { from: s.position, to }]];
    }),
  );
  if (moves.size === 0) return moves;
  await ctx.tx.execute(
    sql`update pipeline_stages set position = -position - 1000
         where id = any(${`{${[...moves.keys()].join(',')}}`}::uuid[])`,
  );
  const values = sql.join(
    [...moves].map(([id, m]) => sql`(${id}::uuid, ${m.to}::int)`),
    sql`, `,
  );
  await ctx.tx.execute(
    sql`update pipeline_stages s set position = v.position, updated_by = ${ctx.principal.id}
          from (values ${values}) as v(id, position)
         where s.id = v.id`,
  );
  return moves;
}

/** Audits the stages that moved, but the one the caller audits itself, with its position. */
function auditMoves(
  ctx: CommandContext,
  moves: ReadonlyMap<string, StageMove>,
  /** The company of the pipeline, null for one shared by all, as each of its stages has it. */
  entityId: number | null,
  auditedByCaller?: string,
): void {
  for (const [id, m] of moves) {
    if (id === auditedByCaller) continue;
    ctx.audit({
      aggregateType: 'pipeline_stage',
      aggregateId: id,
      entityId,
      before: { position: m.from },
      after: { position: m.to },
    });
  }
}

async function reload(ctx: CommandContext, stageId: string): Promise<StageRow> {
  const [row] = await ctx.tx.select().from(ps).where(eq(ps.id, stageId)).limit(1);
  if (!row) throw new DomainError('internal', `stage ${stageId} vanished`);
  return row;
}

type PipelineChange = Partial<Pick<PipelineRow, 'name' | 'lockHours' | 'firstContactSlaMinutes'>>;

/** Writes what changed of the pipeline itself, with its one audit row; nothing when nothing did. */
export async function writePipeline(
  ctx: CommandContext,
  row: PipelineRow,
  change: PipelineChange,
): Promise<PipelineRow> {
  if (Object.keys(change).length === 0) return row;
  const p = schema.pipelines;
  const [updated] = await ctx.tx
    .update(p)
    .set({ ...change, updatedBy: ctx.principal.id })
    .where(eq(p.id, row.id))
    .returning();
  if (!updated) throw new DomainError('forbidden', `pipeline ${row.id} is outside write scope`);
  const before = Object.fromEntries(
    Object.keys(change).map((k) => [k, row[k as keyof typeof change]]),
  );
  ctx.audit({
    aggregateType: 'pipeline',
    aggregateId: row.id,
    entityId: row.entityId,
    before,
    after: change,
  });
  return updated;
}

/** `crm.pipeline.update`: a pipeline's name, lock hours and first-contact time limit. */
export const updatePipeline = defineCommand({
  name: 'crm.pipeline.update',
  permission: 'crm.config.write',
  minScope: 'all',
  input: UpdatePipelineInput,
  output: PipelineSettingsDto,
  auditFields: ['name', 'lockHours', 'firstContactSlaMinutes'],
  async handler(ctx, input) {
    const row = await lockPipeline(ctx, input.pipelineId);
    const change: PipelineChange = {};
    if (input.name !== undefined && input.name !== row.name) change.name = input.name;
    if (input.lockHours !== undefined && input.lockHours !== row.lockHours) {
      change.lockHours = input.lockHours;
    }
    if (
      input.firstContactSlaMinutes !== undefined &&
      input.firstContactSlaMinutes !== row.firstContactSlaMinutes
    ) {
      change.firstContactSlaMinutes = input.firstContactSlaMinutes;
    }
    return toPipelineDto(await writePipeline(ctx, row, change));
  },
});

/**
 * Adds an open stage at `position`, a place no stage of the pipeline has. The caller has checked
 * its name and its needs.
 */
export async function insertStage(
  ctx: CommandContext,
  pipeline: PipelineRow,
  stage: { name: string; position: number; requiredFields?: readonly StageExitField[] },
): Promise<StageRow> {
  const id = newId();
  const fields = stage.requiredFields ?? [];
  const [created] = await ctx.tx
    .insert(ps)
    .values({
      id,
      pipelineId: pipeline.id,
      entityId: pipeline.entityId,
      key: `custom_${id.slice(-12)}`,
      name: stage.name,
      position: stage.position,
      kind: 'open',
      stageExitRulesJson: fields.length === 0 ? {} : { requiredFields: fields },
      createdBy: ctx.principal.id,
    })
    .returning();
  if (!created) throw new DomainError('internal', 'stage insert returned no row');
  return created;
}

/** `crm.stage.create`: a stage added as the last open stage, before Won and Lost. */
export const createStage = defineCommand({
  name: 'crm.stage.create',
  permission: 'crm.config.write',
  minScope: 'all',
  input: CreateStageInput,
  output: StageSettingsDto,
  auditFields: ['name', 'position'],
  async handler(ctx, input) {
    const pipeline = await lockPipeline(ctx, input.pipelineId);
    const stages = await lockStages(ctx, pipeline.id);
    assertNameFree(stages, input.name);

    const last = stages.reduce((max, s) => Math.max(max, s.position), 0);
    const created = await insertStage(ctx, pipeline, { name: input.name, position: last + 1 });
    const openIds = stages
      .filter((s) => s.archivedAt === null && s.kind === 'open')
      .map((s) => s.id);
    const all = [...stages, created];
    const order = standardOrder(all, [...openIds, created.id]);
    const moves = await renumber(ctx, all, order);
    // The new stage is audited once, as created at the position it ends at.
    auditMoves(ctx, moves, pipeline.entityId, created.id);
    ctx.audit({
      aggregateType: 'pipeline_stage',
      aggregateId: created.id,
      entityId: pipeline.entityId,
      before: null,
      after: { name: input.name, position: order.indexOf(created.id) + 1 },
    });
    return toStageDto(await reload(ctx, created.id));
  },
});

/** Only details a lead carries today may be required, so no lead is held by one nobody can fill in. */
export function assertRecorded(fields: readonly StageExitField[]): void {
  const recorded: readonly string[] = RECORDED_STAGE_EXIT_FIELDS;
  if (fields.some((f) => !recorded.includes(f))) {
    throw new DomainError('validation_failed', 'a lead does not carry this detail yet', {
      reason: 'stage_field_not_recorded',
    });
  }
}

/** What an edit writes of one stage, and its audit row's before and after. */
export interface StageEdit {
  set: Partial<Pick<StageRow, 'name' | 'stageExitRulesJson'>>;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

const NO_EDIT: StageEdit = { set: {}, before: {}, after: {} };

/** Two edits of one stage, of different things, written and audited as one. */
export function bothEdits(a: StageEdit, b: StageEdit): StageEdit {
  return {
    set: { ...a.set, ...b.set },
    before: { ...a.before, ...b.before },
    after: { ...a.after, ...b.after },
  };
}

/** The stage's new name, which the caller has found free; empty when it keeps the one it has. */
export function nameEdit(stage: StageRow, name: string): StageEdit {
  if (name === stage.name) return NO_EDIT;
  return { set: { name }, before: { name: stage.name }, after: { name } };
}

/** The stage's new details to ask for: refused for a closing stage and for one no lead carries. */
export function requiredFieldsEdit(
  stage: StageRow,
  requiredFields: readonly StageExitField[],
): StageEdit {
  if (stage.kind !== 'open') {
    throw new DomainError('validation_failed', 'a closing stage has no exit rules', {
      reason: 'stage_closing',
    });
  }
  assertRecorded(requiredFields);
  const current = requiredFieldsOf(stage);
  if (current.join(',') === requiredFields.join(',')) return NO_EDIT;
  const rules = ExitRules.safeParse(stage.stageExitRulesJson);
  return {
    set: { stageExitRulesJson: { ...(rules.success ? rules.data : {}), requiredFields } },
    before: { requiredFields: current },
    after: { requiredFields },
  };
}

export async function writeStage(
  ctx: CommandContext,
  stage: StageRow,
  set: Partial<Pick<StageRow, 'name' | 'stageExitRulesJson' | 'archivedAt'>>,
): Promise<StageRow> {
  const [updated] = await ctx.tx
    .update(ps)
    .set({ ...set, updatedBy: ctx.principal.id })
    .where(eq(ps.id, stage.id))
    .returning();
  if (!updated) throw new DomainError('forbidden', `stage ${stage.id} is outside write scope`);
  return updated;
}

/**
 * `crm.stage.update`: a stage's name, and the details a lead must have before it leaves an open
 * stage (`requiredFieldsEdit`).
 */
export const updateStage = defineCommand({
  name: 'crm.stage.update',
  permission: 'crm.config.write',
  minScope: 'all',
  input: UpdateStageInput,
  output: StageSettingsDto,
  auditFields: ['name', 'requiredFields'],
  async handler(ctx, input) {
    const { stage, stages } = await lockStage(ctx, input.stageId);
    const name = input.name ?? stage.name;
    if (name !== stage.name) assertNameFree(stages, name, stage.id);
    const edit = bothEdits(
      nameEdit(stage, name),
      input.requiredFields === undefined
        ? NO_EDIT
        : requiredFieldsEdit(stage, input.requiredFields),
    );
    if (Object.keys(edit.set).length === 0) return toStageDto(stage);

    const updated = await writeStage(ctx, stage, edit.set);
    ctx.audit({
      aggregateType: 'pipeline_stage',
      aggregateId: stage.id,
      entityId: stage.entityId,
      before: edit.before,
      after: edit.after,
    });
    return toStageDto(updated);
  },
});

/** `crm.stage.reorder`: the pipeline's open stages in a new order, every one of them once. */
export const reorderStages = defineCommand({
  name: 'crm.stage.reorder',
  permission: 'crm.config.write',
  minScope: 'all',
  input: ReorderStagesInput,
  output: StageSettingsListDto,
  auditFields: ['position'],
  async handler(ctx, input) {
    const pipeline = await lockPipeline(ctx, input.pipelineId);
    const stages = await lockStages(ctx, pipeline.id);
    const open = stages.filter((s) => s.archivedAt === null && s.kind === 'open').map((s) => s.id);
    const same =
      open.length === input.stageIds.length && input.stageIds.every((id) => open.includes(id));
    if (!same) {
      throw new DomainError('validation_failed', 'the order must name every open stage once', {
        reason: 'stage_order_mismatch',
      });
    }
    const moves = await renumber(ctx, stages, standardOrder(stages, input.stageIds));
    auditMoves(ctx, moves, pipeline.entityId);
    const rows = await ctx.tx
      .select()
      .from(ps)
      .where(and(eq(ps.pipelineId, pipeline.id)))
      .orderBy(asc(ps.position));
    return StageSettingsListDto.parse({
      pipelineId: pipeline.id,
      stages: rows.filter((r) => r.archivedAt === null).map(toStageDto),
    });
  },
});

/**
 * Whether the stage itself may go: not one every pipeline keeps (`PROTECTED_STAGE_KEYS`), not the
 * first open stage, where new leads enter, and not Won or Lost, since winning and losing need them.
 */
export function assertRemovable(stage: StageRow, firstOpenId: string | undefined): void {
  if (stage.kind !== 'open') {
    throw new DomainError('validation_failed', 'Won and Lost stages stay', {
      reason: 'stage_closing',
    });
  }
  const kept: readonly string[] = PROTECTED_STAGE_KEYS;
  if (kept.includes(stage.key)) {
    throw new DomainError('validation_failed', 'every pipeline keeps this stage', {
      reason: 'stage_protected',
    });
  }
  if (firstOpenId === stage.id) {
    throw new DomainError('validation_failed', 'new leads enter at the first open stage', {
      reason: 'stage_first_open',
    });
  }
}

/**
 * Archives the stage, refused while it holds open or nurture leads (answered for every lead by
 * `app.stage_has_open_leads()`). The stage is locked for update before its leads are counted: a
 * lead written into it meanwhile takes a key share lock through its foreign key, so it waits for
 * the archive to finish, and a lead already written is counted.
 */
export async function removeStage(ctx: CommandContext, stage: StageRow): Promise<StageRow> {
  await ctx.tx.select({ id: ps.id }).from(ps).where(eq(ps.id, stage.id)).for('update');
  const held = (await ctx.tx.execute(
    sql`select app.stage_has_open_leads(${stage.id}::uuid) as held`,
  )) as unknown as { held: boolean }[];
  if (held[0]?.held !== false) {
    throw new DomainError('validation_failed', 'the stage still holds open leads', {
      reason: 'stage_has_open_leads',
    });
  }
  return writeStage(ctx, stage, { archivedAt: ctx.now });
}

/** `crm.stage.archive`: an open stage leaves the board (`assertRemovable`, `removeStage`). */
export const archiveStage = defineCommand({
  name: 'crm.stage.archive',
  permission: 'crm.config.write',
  minScope: 'all',
  input: ArchiveStageInput,
  output: StageSettingsDto,
  auditFields: ['archivedAt', 'position'],
  async handler(ctx, input) {
    const { stage, stages } = await lockStage(ctx, input.stageId);
    const firstOpen = stages.find((s) => s.archivedAt === null && s.kind === 'open');
    assertRemovable(stage, firstOpen?.id);
    const updated = await removeStage(ctx, stage);
    // Archived stages follow the live ones, so the live positions stay a plain sequence. The
    // archived stage is audited once, with its archiving and its place at the end.
    const rows = stages.map((s) => (s.id === stage.id ? updated : s));
    const order = standardOrder(rows);
    const moves = await renumber(ctx, rows, order);
    auditMoves(ctx, moves, stage.entityId, stage.id);
    ctx.audit({
      aggregateType: 'pipeline_stage',
      aggregateId: stage.id,
      entityId: stage.entityId,
      before: { archivedAt: null, position: stage.position },
      after: { archivedAt: ctx.now.toISOString(), position: order.indexOf(stage.id) + 1 },
    });
    return toStageDto(await reload(ctx, stage.id));
  },
});
