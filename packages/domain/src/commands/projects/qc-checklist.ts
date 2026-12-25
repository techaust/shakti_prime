import {
  ChecklistDto,
  ChecklistItemsSchema,
  DomainError,
  newId,
  PublishChecklistInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, gt } from 'drizzle-orm';
import { changedMeanwhile, changedRows, lockSetting } from '../../command/changed-meanwhile';
import { defineCommand } from '../../command/define-command';
import { canonicalJson } from '../../idempotency/hash';
import { toChecklistDto } from '../../queries/projects/qc-read';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `projects.checklist.publish` (docs/03-roadmap-appendix/phase4.md §7.3): an Executive publishes a
 * new version of one company's quality checklist for a segment's step, the next number after the
 * newest. A new inspection is filled on it; one already submitted keeps the version it was filled
 * on, and no published version changes. An empty list takes the checklist off the step. For the
 * Executive (`projects.write` for every company); people only.
 *
 * A checklist somebody else published since the form was opened is refused, with who changed what
 * (`checklist_changed`), and nothing is written.
 */
export const publishChecklist = defineCommand({
  name: 'projects.checklist.publish',
  permission: 'projects.write',
  minScope: 'all',
  peopleOnly: true,
  input: PublishChecklistInput,
  output: ChecklistDto,
  auditFields: ['segment', 'stepKey', 'version', 'items'],
  constraintReasons: { checklists_version_unique: 'checklist_changed' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const c = schema.checklists;
    await lockSetting(ctx, 'projects.checklist', input.entityId, input.segment, input.stepKey);
    const ofStep = and(
      eq(c.entityId, input.entityId),
      eq(c.segment, input.segment),
      eq(c.stepKey, input.stepKey),
    );
    const [newest] = await ctx.tx.select().from(c).where(ofStep).orderBy(desc(c.version)).limit(1);
    if ((newest?.version ?? 0) !== input.openedVersion) {
      const [shown] = await ctx.tx
        .select()
        .from(c)
        .where(and(ofStep, eq(c.version, input.openedVersion)))
        .limit(1);
      // A step with no checklist yet showed an empty one.
      const things = changedRows(
        ChecklistItemsSchema.parse(shown?.itemsJson ?? []),
        ChecklistItemsSchema.parse(newest?.itemsJson ?? []),
        {
          id: (item) => item.key,
          same: (a, b) => canonicalJson(a) === canonicalJson(b),
          called: (item) => ({ name: item.label }),
        },
      );
      if (things.length > 0) {
        const since = await ctx.tx
          .select({ by: c.publishedBy })
          .from(c)
          .where(and(ofStep, gt(c.version, input.openedVersion)));
        const by = since.map((v) => v.by);
        throw await changedMeanwhile(ctx, 'checklist_changed', by, things);
      }
    }
    const items = ChecklistItemsSchema.parse(input.items);
    const [row] = await ctx.tx
      .insert(c)
      .values({
        id: newId(),
        entityId: input.entityId,
        segment: input.segment,
        stepKey: input.stepKey,
        version: (newest?.version ?? 0) + 1,
        itemsJson: items,
        publishedAt: ctx.now,
        publishedBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'the checklist insert returned no row');
    ctx.audit({
      aggregateType: 'checklist',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: {
        segment: row.segment,
        stepKey: row.stepKey,
        version: row.version,
        items: items.map((i) => i.key),
      },
    });
    return toChecklistDto(row);
  },
});
