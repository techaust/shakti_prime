import {
  DomainError,
  newId,
  ProjectStepsSchema,
  ProjectTemplateDto,
  PublishProjectTemplateInput,
  type ChangedThing,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, gt } from 'drizzle-orm';
import { changedMeanwhile, changedRows, lockSetting } from '../../command/changed-meanwhile';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * What differs between the steps a form showed and the newest ones. Undefined where the form showed
 * the standard steps, which are no version of the company's.
 */
function changedSteps(shown: unknown, newest: unknown): ChangedThing[] | undefined {
  if (shown === undefined || newest === undefined) return undefined;
  return changedRows(ProjectStepsSchema.parse(shown), ProjectStepsSchema.parse(newest), {
    id: (s) => s.key,
    same: (a, b) => a.title === b.title && a.requires.join() === b.requires.join(),
    called: (s) => ({ name: s.title }),
  });
}

/**
 * `projects.template.publish` (docs/03-roadmap-appendix/phase4.md §6.1, question 2 (a)): an
 * Executive publishes a new version of one company's checklist for a segment, the next number
 * after the newest. It is current for every project made from then on; a running project keeps the
 * version it copied, and no published version changes. For the Executive (`projects.write` for
 * every company); people only.
 *
 * Steps somebody else published since the form was opened are refused, with who changed what
 * (`project_template_changed`), and nothing is written.
 */
export const publishProjectTemplate = defineCommand({
  name: 'projects.template.publish',
  permission: 'projects.write',
  minScope: 'all',
  peopleOnly: true,
  input: PublishProjectTemplateInput,
  output: ProjectTemplateDto,
  auditFields: ['segment', 'version', 'steps'],
  constraintReasons: { project_flow_templates_version_unique: 'project_template_changed' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const t = schema.projectFlowTemplates;
    await lockSetting(ctx, 'projects.template', input.entityId, input.segment);
    const line = and(eq(t.entityId, input.entityId), eq(t.segment, input.segment));
    const [newest] = await ctx.tx.select().from(t).where(line).orderBy(desc(t.version)).limit(1);
    if ((newest?.version ?? 0) !== input.openedVersion) {
      const [shown] = await ctx.tx
        .select()
        .from(t)
        .where(and(line, eq(t.version, input.openedVersion)))
        .limit(1);
      const things = changedSteps(shown?.stepsJson, newest?.stepsJson);
      if (things === undefined || things.length > 0) {
        const since = await ctx.tx
          .select({ by: t.publishedBy })
          .from(t)
          .where(and(line, gt(t.version, input.openedVersion)));
        const by = since.map((v) => v.by);
        throw await changedMeanwhile(ctx, 'project_template_changed', by, things ?? []);
      }
    }
    const steps = ProjectStepsSchema.parse(input.steps);
    const [row] = await ctx.tx
      .insert(t)
      .values({
        id: newId(),
        entityId: input.entityId,
        segment: input.segment,
        version: (newest?.version ?? 0) + 1,
        stepsJson: steps,
        publishedAt: ctx.now,
        publishedBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'the template insert returned no row');
    ctx.audit({
      aggregateType: 'project_flow_template',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: { segment: row.segment, version: row.version, steps: steps.map((s) => s.key) },
    });
    return ProjectTemplateDto.parse({
      id: row.id,
      entityId: row.entityId,
      segment: row.segment,
      version: row.version,
      steps,
      publishedAt: row.publishedAt.toISOString(),
      publishedBy: row.publishedBy,
    });
  },
});
