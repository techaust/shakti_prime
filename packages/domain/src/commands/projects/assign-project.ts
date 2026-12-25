import {
  AssignProjectInput,
  DomainError,
  newId,
  ProjectDto,
  type ChangedThing,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, exists, inArray } from 'drizzle-orm';
import { changedMeanwhile } from '../../command/changed-meanwhile';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { emitVisitPeopleChanged } from '../../projects/visit-people';
import { assertVisitsAsRead } from '../../projects/visits-in-the-way';
import { readProject } from '../../queries/projects/project-dto';
import { lockProject, projectChangedBy, writeProject } from './project-shared';

interface People {
  ownerId: string | null;
  assigneeIds: readonly string[];
}

/**
 * Refuses the change of people whose page no longer shows who is on the project
 * (`project_people_changed`), with who changed them and whom: what another person saved meanwhile
 * is never put back. A person is named by the rule of `changedMeanwhile()`: one with a role in a
 * company of the request.
 */
async function requireAsShown(
  ctx: CommandContext,
  projectId: string,
  shown: People,
  now: People,
): Promise<void> {
  const joined = now.assigneeIds.filter((id) => !shown.assigneeIds.includes(id));
  const left = shown.assigneeIds.filter((id) => !now.assigneeIds.includes(id));
  const other = shown.ownerId !== now.ownerId;
  if (joined.length === 0 && left.length === 0 && !other) return;
  const p = schema.principals;
  const uer = schema.userEntityRoles;
  const names = new Map(
    joined.length + left.length === 0
      ? []
      : (
          await ctx.tx
            .select({ id: p.id, name: p.displayName })
            .from(p)
            .where(
              and(
                inArray(p.id, [...joined, ...left]),
                exists(
                  ctx.tx
                    .select({ id: uer.id })
                    .from(uer)
                    .where(and(eq(uer.userId, p.id), inArray(uer.entityId, [...ctx.entityIds]))),
                ),
              ),
            )
        ).map((row) => [row.id, row.name] as const),
  );
  const person = (how: ChangedThing['how']) => (id: string) => {
    const name = names.get(id);
    return { how, ...(name === undefined ? {} : { name }) };
  };
  throw await changedMeanwhile(
    ctx,
    'project_people_changed',
    await projectChangedBy(ctx, projectId, 'people', [
      ...(other ? ['ownerId'] : []),
      ...(joined.length + left.length > 0 ? ['assigneeIds'] : []),
    ]),
    [
      ...(other ? [{ how: 'changed' as const, field: 'ownerId' }] : []),
      ...joined.map(person('added')),
      ...left.map(person('removed')),
    ],
  );
}

/**
 * `projects.project.assign` (docs/03-roadmap-appendix/phase4.md §5): who runs the project (its
 * owner, the Project Manager) and the people on it, each a person with a role in the project's
 * company. The list replaces the one before. What a Field Engineer's or a Lead Converter's `own`
 * scope reads follows from it (`app.project_is_mine()`). For the company's Project Manager or
 * General Manager (`projects.write` for the company); people only. The visits to come of whoever is
 * taken off are named in the question first and sent back with it (`seen`): they stay, and wait on
 * the schedule for somebody else to go.
 */
export const assignProject = defineCommand({
  name: 'projects.project.assign',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: AssignProjectInput,
  output: ProjectDto,
  auditFields: ['ownerId', 'assigneeIds'],
  async handler(ctx, input) {
    const row = await lockProject(ctx, input.entityId, input.projectId);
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
    const before = (
      await ctx.tx.select({ personId: a.personId }).from(a).where(eq(a.projectId, row.id))
    ).map((x) => x.personId);
    await requireAsShown(ctx, row.id, input.shown, { ownerId: row.ownerId, assigneeIds: before });
    const leaving = before.filter((id) => !input.assigneeIds.includes(id));
    const joining = input.assigneeIds.filter((id) => !before.includes(id));
    // Whoever opened the project only by being on it opens it, and their visits to it, no more. A
    // booking holds the project first, so none is made meanwhile.
    const gone = [...new Set([...leaving, ...(row.ownerId === null ? [] : [row.ownerId])])].filter(
      (id) => !people.includes(id),
    );
    if (gone.length > 0) {
      await assertVisitsAsRead(
        ctx,
        { by: 'project', entityId: row.entityId, projectId: row.id, people: gone },
        input.seen,
        'visits_of_project',
      );
    }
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
      if (input.seen !== undefined && input.seen.visits.length > 0) {
        emitVisitPeopleChanged(ctx, row.entityId, gone);
      }
    }
    return readProject(ctx.tx, row.entityId, row.id);
  },
});
