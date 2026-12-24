import {
  DocumentRequirementDto,
  DomainError,
  newId,
  SetDocumentRequirementInput,
  type ChangedThing,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import {
  changedMeanwhile,
  changedRows,
  lastChangers,
  lockSetting,
} from '../../command/changed-meanwhile';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { toRequirementDto } from '../../queries/documents/documents';
import { assertEntityInScope } from '../imports/shared';

/** The last place a step has (`document_requirements_position_check`). */
const REQUIREMENT_PLACES = 99;

type RequirementRow = typeof schema.documentRequirements.$inferSelect;
type RequirementRule = Pick<RequirementRow, 'mandatory' | 'acceptedKinds' | 'active'>;

/** A step's requirements in their order, held for this save. */
async function lockRequirements(
  ctx: CommandContext,
  { entityId, flow, stepKey }: SetDocumentRequirementInput,
): Promise<RequirementRow[]> {
  await lockSetting(ctx, 'documents.requirement', entityId, flow, stepKey);
  const r = schema.documentRequirements;
  const rows = await ctx.tx
    .select()
    .from(r)
    .where(and(eq(r.entityId, entityId), eq(r.flow, flow), eq(r.stepKey, stepKey)))
    .for('update');
  // As the settings page orders them, two with the same place by their key.
  return rows.sort(
    (a, b) => a.position - b.position || a.requirementKey.localeCompare(b.requirementKey, 'en'),
  );
}

/** Which parts of a requirement's rule are not as the form showed them. */
function changedRule(opened: RequirementRule, live: RequirementRule): ChangedThing[] {
  const kinds = (rule: RequirementRule) => [...rule.acceptedKinds].sort().join();
  const fields = [
    ...(opened.mandatory === live.mandatory ? [] : ['mandatory']),
    ...(kinds(opened) === kinds(live) ? [] : ['acceptedKinds']),
    ...(opened.active === live.active ? [] : ['active']),
  ];
  return fields.map((field) => ({ how: 'changed', field }));
}

/** The audit row of one requirement: what it was, and what it became. */
function auditRequirement(
  ctx: CommandContext,
  row: RequirementRow,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): void {
  const { flow, stepKey, requirementKey } = row;
  const keyed = { flow, stepKey, requirementKey };
  ctx.audit({
    aggregateType: 'document_requirement',
    aggregateId: row.id,
    entityId: row.entityId,
    before: before === null ? null : { ...keyed, ...before },
    after: { ...keyed, ...after },
  });
}

async function addRequirement(
  ctx: CommandContext,
  input: Extract<SetDocumentRequirementInput, { mode: 'add' }>,
  ofStep: readonly RequirementRow[],
): Promise<RequirementRow> {
  const settings = {
    mandatory: input.mandatory,
    acceptedKinds: [...input.acceptedKinds],
    position: Math.min(REQUIREMENT_PLACES, (ofStep.at(-1)?.position ?? 0) + 1),
    active: input.active,
  };
  const [row] = await ctx.tx
    .insert(schema.documentRequirements)
    .values({
      id: newId(),
      entityId: input.entityId,
      flow: input.flow,
      stepKey: input.stepKey,
      requirementKey: input.requirementKey,
      ...settings,
      createdBy: ctx.principal.id,
      updatedBy: ctx.principal.id,
    })
    .returning();
  if (!row) throw new DomainError('internal', 'requirement insert returned no row');
  auditRequirement(ctx, row, null, settings);
  return row;
}

async function changeRequirement(
  ctx: CommandContext,
  input: Extract<SetDocumentRequirementInput, { mode: 'change' }>,
  before: RequirementRow,
): Promise<RequirementRow> {
  const things = changedRule(input.opened, before);
  if (things.length > 0) {
    const by = await lastChangers(
      ctx,
      'document_requirement',
      things.map((thing) => ({ ids: [before.id], fields: [thing.field ?? ''] })),
    );
    throw await changedMeanwhile(ctx, 'document_requirement_changed', by, things);
  }
  const rule = {
    mandatory: input.mandatory,
    acceptedKinds: [...input.acceptedKinds],
    active: input.active,
  };
  const r = schema.documentRequirements;
  const [row] = await ctx.tx
    .update(r)
    .set({ ...rule, updatedBy: ctx.principal.id })
    .where(eq(r.id, before.id))
    .returning();
  if (!row) throw new DomainError('internal', 'requirement update returned no row');
  const { mandatory, acceptedKinds, active } = before;
  auditRequirement(ctx, row, { mandatory, acceptedKinds, active }, rule);
  return row;
}

/** Writes the places that change, each with its audit row; no rule is read or written. */
async function moveRequirement(
  ctx: CommandContext,
  input: Extract<SetDocumentRequirementInput, { mode: 'move' }>,
  ofStep: readonly RequirementRow[],
  moved: RequirementRow,
): Promise<RequirementRow> {
  const r = schema.documentRequirements;
  const things = changedRows<string>(
    input.opened,
    ofStep.map((row) => row.requirementKey),
    { id: (key) => key, same: () => true, called: (field) => ({ field }) },
  );
  if (things.length > 0) {
    const shown: readonly string[] = input.opened;
    const by = [
      ...ofStep.map((row) => (shown.includes(row.requirementKey) ? null : row.createdBy)),
      ...(things.some((thing) => thing.how === 'order')
        ? await lastChangers(ctx, 'document_requirement', [
            { ids: ofStep.map((row) => row.id), fields: ['position'] },
          ])
        : []),
    ];
    throw await changedMeanwhile(ctx, 'document_requirements_changed', by, things);
  }
  const order = ofStep.filter((row) => row !== moved);
  const to = ofStep.indexOf(moved) + (input.by === 'up' ? -1 : 1);
  if (to < 0 || to > order.length) return moved;
  order.splice(to, 0, moved);
  let answer = moved;
  for (const [index, before] of order.entries()) {
    const position = index + 1;
    if (before.position === position) continue;
    const [row] = await ctx.tx
      .update(r)
      .set({ position, updatedBy: ctx.principal.id })
      .where(eq(r.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'requirement move returned no row');
    auditRequirement(ctx, row, { position: before.position }, { position });
    if (row.id === moved.id) answer = row;
  }
  return answer;
}

/**
 * `documents.requirement.set` (an Executive: `documents.write` for every company): adds a
 * requirement to a flow's step in a company, changes the rule of one, or moves one up or down, as
 * the caller says. An Add of a requirement the step already has, turned off or not, is refused and
 * changes nothing. A requirement is turned off rather than removed, so the seed never brings back
 * one an Executive took away.
 *
 * A change says what the rule was when its form was opened, and a move what the order was: where
 * somebody else changed that meanwhile it is refused, with who changed what
 * (`document_requirement_changed`, `document_requirements_changed`), and nothing is written. A move
 * carries no rule and a change no place, so neither can put back the other.
 */
export const setDocumentRequirement = defineCommand({
  name: 'documents.requirement.set',
  permission: 'documents.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetDocumentRequirementInput,
  output: DocumentRequirementDto,
  constraintReasons: { document_requirements_step_key_unique: 'document_requirement_taken' },
  auditFields: [
    'flow',
    'stepKey',
    'requirementKey',
    'mandatory',
    'acceptedKinds',
    'position',
    'active',
  ],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const ofStep = await lockRequirements(ctx, input);
    const before = ofStep.find((row) => row.requirementKey === input.requirementKey);
    if (input.mode === 'add') {
      if (before !== undefined) {
        throw new DomainError('conflict', 'the step already has this requirement', {
          reason: 'document_requirement_taken',
        });
      }
      return toRequirementDto(await addRequirement(ctx, input, ofStep));
    }
    if (before === undefined) {
      throw new DomainError('not_found', 'the step has no such requirement', {
        reason: 'document_requirement_missing',
      });
    }
    return toRequirementDto(
      input.mode === 'change'
        ? await changeRequirement(ctx, input, before)
        : await moveRequirement(ctx, input, ofStep, before),
    );
  },
});
