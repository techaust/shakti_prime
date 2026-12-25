import {
  DomainError,
  hasGrant,
  PROJECT_STAFF_LIMIT,
  ProjectStaffDto,
  ProjectStaffInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, gt, ne, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { istDay } from '../../projects/schedule';
import { containsPattern } from '../search-text';
import { parseQueryInput } from '../parse-input';
import { projectPeople } from './project-people';

/*
 * People on the project (docs/runs/phase7/vs-projects.md, point 15): the company's people a
 * project can be given to, engineers first, with how many other projects each works on now and who is
 * away on the day of the project's next visit.
 */

type StaffContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The role the page puts first: the people who do the work at the site. */
const ENGINEER_ROLE = 'field_engineer';

/**
 * The company's people by name, engineers first, each with the other active projects of the
 * company they run or are on, and whether they are away at any time from `day` 00:00 to 24:00 in India (null
 * when no day is given). Unexecuted, so its plan can be read (tests/spike/project-board-explain.ts).
 */
export function projectStaffQuery(input: {
  entityId: number;
  /** The project the people are chosen for, which is not one of their others. */
  projectId: string;
  q?: string | undefined;
  day: string | null;
}): SQL {
  const away =
    input.day === null
      ? sql`null::boolean`
      : sql`exists (select 1 from unavailability u
                     where u.person_id = w.id
                       and u.starts_at < ((${input.day}::date + 1)::timestamp at time zone 'Asia/Kolkata')
                       and u.ends_at > (${input.day}::date::timestamp at time zone 'Asia/Kolkata'))`;
  return sql`
    with staff as materialized (
      select distinct on (w.id) w.id, w.display_name, r.key
        from user_entity_roles ur
        join principals w on w.id = ur.user_id
        join roles r on r.id = ur.role_id
       where ur.entity_id = ${input.entityId}
         ${input.q === undefined ? sql`` : sql`and w.display_name ilike ${containsPattern(input.q)}`}
       order by w.id, r.key <> ${ENGINEER_ROLE}, r.key
    ),
    active as materialized (
      select p.id, p.owner_id from projects p
       where p.entity_id = ${input.entityId} and p.state = 'active' and p.id <> ${input.projectId}::uuid
    ),
    works as (
      select o.person_id, count(*)::int as n
        from (select a.owner_id as person_id, a.id from active a where a.owner_id is not null
              union
              select pa.person_id, pa.project_id from project_assignments pa
               where pa.project_id in (select a.id from active a)) o
       group by o.person_id
    )
    select w.id::text as id, w.display_name as name, w.key as "roleKey",
           coalesce(k.n, 0) as projects, ${away} as away
      from staff w left join works k on k.person_id = w.id
     order by w.key <> ${ENGINEER_ROLE}, w.display_name, w.id
     limit ${PROJECT_STAFF_LIMIT + 1}`;
}

/**
 * The people a project of the company can be given to, for whoever writes its projects
 * (`projects.write` for the company, as `projects.project.assign`). Not found when the caller does
 * not read the project. Who is away is said only to a reader of the schedule.
 */
export async function listProjectStaff(
  ctx: StaffContext,
  rawInput: unknown,
  now = new Date(),
): Promise<ProjectStaffDto> {
  const input = parseQueryInput(ProjectStaffInput, rawInput, 'projects.staff.list');
  checkPermission(ctx.principal, 'projects.write', 'entity');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id, ownerId: p.ownerId })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  const s = schema.scheduleSlots;
  const [visit] = await ctx.tx
    .select({ startsAt: s.startsAt })
    .from(s)
    .where(
      and(
        eq(s.projectId, project.id),
        ne(s.state, 'cancelled'),
        ne(s.state, 'done'),
        gt(s.endsAt, now),
      ),
    )
    .orderBy(asc(s.startsAt), asc(s.id))
    .limit(1);
  const visitDay = visit === undefined ? null : istDay(visit.startsAt);
  const readsSchedule = hasGrant(ctx.principal.permissions, 'projects.schedule.write', 'entity');
  const people = (await ctx.tx.execute(
    projectStaffQuery({
      entityId: input.entityId,
      projectId: project.id,
      q: input.q,
      day: readsSchedule ? visitDay : null,
    }),
  )) as unknown as unknown[];
  return ProjectStaffDto.parse({
    people: people.slice(0, PROJECT_STAFF_LIMIT),
    more: people.length > PROJECT_STAFF_LIMIT,
    visitDay,
    now: await projectPeople(ctx, project),
  });
}
