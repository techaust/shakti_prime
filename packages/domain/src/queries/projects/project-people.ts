import type { ProjectPeopleAsRead, ProjectPersonAsRead } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, exists, inArray } from 'drizzle-orm';

type Context = Pick<RequestContext, 'tx' | 'entityIds'>;

/**
 * The names of those of these people who have a role in a company of the request (one turned off
 * keeps theirs). Nobody else is named to somebody they have nothing to do with.
 */
export async function peopleOfCompanies(
  ctx: Context,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map();
  const p = schema.principals;
  const uer = schema.userEntityRoles;
  const rows = await ctx.tx
    .select({ id: p.id, name: p.displayName })
    .from(p)
    .where(
      and(
        inArray(p.id, [...ids]),
        exists(
          ctx.tx
            .select({ id: uer.id })
            .from(uer)
            .where(and(eq(uer.userId, p.id), inArray(uer.entityId, [...ctx.entityIds]))),
        ),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.name]));
}

/**
 * Who runs a project and who is on it, as its page of people shows them and
 * `projects.project.assign` reads them again: one read for both, so that they are told alike.
 */
export async function projectPeople(
  ctx: Context,
  project: { id: string; ownerId: string | null },
): Promise<ProjectPeopleAsRead> {
  const a = schema.projectAssignments;
  const on = (
    await ctx.tx.select({ id: a.personId }).from(a).where(eq(a.projectId, project.id))
  ).map((row) => row.id);
  const { ownerId } = project;
  const names = await peopleOfCompanies(ctx, ownerId === null ? on : [ownerId, ...on]);
  const person = (id: string): ProjectPersonAsRead => ({ id, name: names.get(id) ?? null });
  return { owner: ownerId === null ? null : person(ownerId), people: on.map(person) };
}
