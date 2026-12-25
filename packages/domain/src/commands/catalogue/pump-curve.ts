import {
  DomainError,
  ItemDetailDto,
  newId,
  PumpCurveAsRead,
  SetPumpCurveInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { readItemDetail, trimZeros } from '../../queries/catalogue/item-detail';
import { assertCatalogueGroupScope, eventEntity } from './shared';

/**
 * `catalogue.pump_curve.set` (SAL-04): a pump's curve as a set of points, replacing the one
 * before. The item must be a pump still in the catalogue (`pump_curve_not_pump`). The form sends the
 * curve it opened with (`seen`).
 */
export const setPumpCurve = defineCommand({
  name: 'catalogue.pump_curve.set',
  permission: 'catalogue.write',
  minScope: 'entity',
  input: SetPumpCurveInput,
  output: ItemDetailDto,
  auditFields: ['points'],
  async handler(ctx, input) {
    await assertCatalogueGroupScope(ctx);
    const [item] = await ctx.tx
      .select({ id: schema.items.id, category: schema.items.category })
      .from(schema.items)
      .where(and(eq(schema.items.id, input.itemId), isNull(schema.items.archivedAt)))
      .limit(1)
      // two saves of one curve take turns, so the second replaces the first whole
      .for('update');
    if (!item) {
      throw new DomainError('not_found', `item ${input.itemId} is not in the catalogue`, {
        reason: 'catalogue_item_missing',
      });
    }
    if (item.category !== 'pump') {
      throw new DomainError('validation_failed', 'only a pump has a curve', {
        reason: 'pump_curve_not_pump',
      });
    }
    const pc = schema.pumpCurves;
    const before = await ctx.tx
      .select({ flowLph: pc.flowLph, headM: pc.headM, by: pc.createdBy, at: pc.createdAt })
      .from(pc)
      .where(eq(pc.itemId, item.id))
      .orderBy(asc(pc.flowLph));
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        // As its page writes them, so that a point that did not change looks the same.
        now: {
          curve: before.map((p) => ({ flowLph: trimZeros(p.flowLph), headM: trimZeros(p.headM) })),
        },
        dto: PumpCurveAsRead,
        // A curve is written whole, so any point says whose it is.
        by: { id: before[0]?.by, at: before[0]?.at },
      });
    }
    await ctx.tx.delete(pc).where(eq(pc.itemId, item.id));
    await ctx.tx.insert(pc).values(
      input.points.map((p) => ({
        id: newId(),
        itemId: item.id,
        flowLph: p.flowLph,
        headM: p.headM,
        createdBy: ctx.principal.id,
      })),
    );
    ctx.audit({
      aggregateType: 'item',
      aggregateId: item.id,
      entityId: null,
      before: { points: before.map((p) => [p.flowLph, p.headM]) },
      after: { points: input.points.map((p) => [p.flowLph, p.headM]) },
    });
    ctx.emit({
      type: 'catalogue.pump_curve.set',
      entityId: eventEntity(ctx),
      aggregateType: 'item',
      aggregateId: item.id,
      payload: { points: input.points.length },
    });
    return readItemDetail(ctx.tx, item.id);
  },
});
