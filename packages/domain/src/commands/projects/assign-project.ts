import {
  AssignProjectInput,
  DomainError,
  newId,
  ProjectDto,
  ProjectPeopleAsRead,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { readProject } from '../../queries/projects/project-dto';
import { projectPeople } from '../../queries/projects/project-people';
import { lockProject, projectChangedBy, writeProject } from './project-shared';

/**
 * `projects.project.assign` (docs/03-roadmap-appendix/phase4.md §5): who runs the project (its
 * owner, the Project Manager) and the people on it, each a person with a role in the project's
 * company. The list replaces the one before. What a Field Engineer's or a Lead Converter's `own`
 * scope reads follows from it (`app.project_is_mine()`). For the company's Project Manager or
 * General Manager (`projects.write` for the company); people only. The page sends who it showed
 * (`seen`), so that whom another manager put on or took off meanwhile is not undone unread.
 */
export const assignProject = defineCommand({
  name: 'projects.project.assign',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: AssignProjectInput,
  output: ProjectDto,
  auditFields: ['ownerId', 'assigneeIds'],
  // The trail keeps who the page showed, not what they are called.
  auditInput: ({ seen, ...input }) => ({
    ...input,
    seen: { owner: seen.owner?.id ?? null, people: seen.people.map((person) => person.id) },
  }),
  async handler(ctx, input) {
    const row = await lockProject(ctx, input.entityId, input.projectId);
    const now = await projectPeople(ctx, row);
    const before = now.people.map((person) => person.id);
    const seenOn = input.seen.people.map((person) => person.id);
    await assertAsRead(ctx, {
      seen: input.seen,
      now,
      dto: ProjectPeopleAsRead,
      by: await projectChangedBy(ctx, row.id, 'people', [
        ...((input.seen.owner?.id ?? null) === row.ownerId ? [] : ['ownerId']),
        ...(seenOn.length === before.length && seenOn.every((id) => before.includes(id))
          ? []
          : ['assigneeIds']),
      ]),
    });
    const people = [
      ...new Set([...(input.ownerId === null ? [] : [input.ownerId]), ...input.assigneeIds]),
    ];
    if (people.length > 0) {
      const r = schema.userEntityRoles;
      const found = await ctx.tx
        .selectDistinct({ userId: r.userId })
        .from(r)
        .where(and(eq(r.entityId, row.entityId), inArray(r.userId, people)));
      if (found.length !== people.length) {
        throw new DomainError('validation_failed', 'a person outside the company', {
          reason: 'project_person_outside',
        });
      }
    }
    const a = schema.projectAssignments;
    const leaving = before.filter((id) => !input.assigneeIds.includes(id));
    const joining = input.assigneeIds.filter((id) => !before.includes(id));
    if (leaving.length > 0) {
      await ctx.tx.delete(a).where(and(eq(a.projectId, row.id), inArray(a.personId, leaving)));
    }
    if (joining.length > 0) {
      await ctx.tx.insert(a).values(
        joining.map((personId) => ({
          id: newId(),
          entityId: row.entityId,
          projectId: row.id,
          personId,
          createdBy: ctx.principal.id,
        })),
      );
    }
    if (row.ownerId !== input.ownerId || leaving.length > 0 || joining.length > 0) {
      await writeProject(ctx, row, { ownerId: input.ownerId });
      ctx.audit({
        aggregateType: 'project',
        aggregateId: row.id,
        entityId: row.entityId,
        before: { ownerId: row.ownerId, assigneeIds: [...before].sort() },
        after: { ownerId: input.ownerId, assigneeIds: [...input.assigneeIds].sort() },
      });
    }
    return readProject(ctx.tx, row.entityId, row.id);
  },
});
