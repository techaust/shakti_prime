import {
  DomainError,
  LabelSheetDto,
  newId,
  PrintLabelsInput,
  ReprintLabelsInput,
  type PrintableLabelKind,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertEntityInScope } from '../imports/shared';

/**
 * Printing QR labels (Q1, docs/03-roadmap-appendix/phase3.md §7.4). Each command checks that the
 * caller may read every serial, bin or package it names (their policies, a serial or a package only
 * of the company, a package never of a cancelled dispatch), then asks the render worker for one sheet (`print.labels.requested`), whose PDF
 * is stored under the sheet's id at the label stock's size (`WORKSHOP_DEFAULTS.labels`). A reprint
 * says why and is audited on each serial, bin or package it labels again. Neither writes a table: the
 * labels carry only ids, so printing one again never changes what it says.
 */

/** A bin is the group's, so its audit row belongs to no one company, as the hub commands write. */
const GROUP = null;

/** The ids given, each one the caller may read, or `label_target_missing`. */
async function assertTargets(
  ctx: CommandContext,
  entityId: number,
  labelKind: PrintableLabelKind,
  ids: readonly string[],
): Promise<void> {
  let found: { id: string }[];
  if (labelKind === 'serial') {
    const s = schema.serials;
    found = await ctx.tx
      .select({ id: s.id })
      .from(s)
      .where(and(inArray(s.id, [...ids]), eq(s.entityId, entityId)));
  } else if (labelKind === 'package') {
    const p = schema.dispatchPackages;
    const d = schema.dispatches;
    found = await ctx.tx
      .select({ id: p.id })
      .from(p)
      .innerJoin(d, eq(d.id, p.dispatchId))
      .where(and(inArray(p.id, [...ids]), eq(p.entityId, entityId), ne(d.state, 'cancelled')));
  } else {
    const b = schema.bins;
    found = await ctx.tx
      .select({ id: b.id })
      .from(b)
      .where(and(inArray(b.id, [...ids]), isNull(b.archivedAt)));
  }
  if (found.length !== ids.length) {
    throw new DomainError('not_found', 'a label names a record not in reach', {
      reason: 'label_target_missing',
      missing: ids.length - found.length,
    });
  }
}

/** A new sheet of the company's labels, at its kind's stock size. */
function newSheet(
  ctx: CommandContext,
  entityId: number,
  labelKind: PrintableLabelKind,
  ids: readonly string[],
): LabelSheetDto {
  return {
    sheetId: newId(),
    entityId,
    labelKind,
    size: WORKSHOP_DEFAULTS.labels.sizeByKind[labelKind],
    count: ids.length,
    requestedAt: ctx.now.toISOString(),
  };
}

/** What `print.labels.requested` carries for the render worker: ids, a kind and a size. */
function sheetPayload(sheet: LabelSheetDto, ids: readonly string[]) {
  return { sheetId: sheet.sheetId, labelKind: sheet.labelKind, size: sheet.size, ids: [...ids] };
}

/**
 * `inventory.label.print`: a sheet of labels for serials of the company (every serial of a
 * receipt, or one), the group's bins (a hub's, or one) or a dispatch's packages, in the order given.
 */
export const printLabels = defineCommand({
  name: 'inventory.label.print',
  permission: 'inventory.stock.move',
  minScope: 'entity',
  peopleOnly: true,
  input: PrintLabelsInput,
  output: LabelSheetDto,
  auditFields: ['labelKind', 'labelCount'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    await assertTargets(ctx, input.entityId, input.labelKind, input.ids);
    const sheet = newSheet(ctx, input.entityId, input.labelKind, input.ids);
    ctx.emit({
      type: 'print.labels.requested',
      entityId: input.entityId,
      aggregateType: 'label_sheet',
      aggregateId: sheet.sheetId,
      payload: sheetPayload(sheet, input.ids),
    });
    ctx.audit({
      aggregateType: 'label_sheet',
      aggregateId: sheet.sheetId,
      entityId: input.entityId,
      after: { labelKind: input.labelKind, labelCount: sheet.count },
    });
    return sheet;
  },
});

/**
 * `inventory.label.reprint`: labels printed again with why (a torn, faded or lost label),
 * audited on each serial, bin or package with the kind, how many the sheet holds and the note.
 */
export const reprintLabels = defineCommand({
  name: 'inventory.label.reprint',
  permission: 'inventory.stock.move',
  minScope: 'entity',
  peopleOnly: true,
  input: ReprintLabelsInput,
  output: LabelSheetDto,
  auditFields: ['labelKind', 'labelCount', 'labelNote'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    await assertTargets(ctx, input.entityId, input.labelKind, input.ids);
    const sheet = newSheet(ctx, input.entityId, input.labelKind, input.ids);
    ctx.emit({
      type: 'print.labels.requested',
      entityId: input.entityId,
      aggregateType: 'label_sheet',
      aggregateId: sheet.sheetId,
      payload: sheetPayload(sheet, input.ids),
    });
    for (const id of input.ids) {
      ctx.audit({
        aggregateType: input.labelKind,
        aggregateId: id,
        entityId: input.labelKind === 'bin' ? GROUP : input.entityId,
        after: {
          labelKind: input.labelKind,
          labelCount: sheet.count,
          labelNote: input.note,
          labelSheetId: sheet.sheetId,
        },
      });
    }
    return sheet;
  },
});
