import {
  AccountProjectsInput,
  GetProjectInput,
  hasGrant,
  OrderProjectDto,
  OrderProjectInput,
  ProjectPeopleDto,
  ProjectPeopleInput,
  ProjectRowDto,
  ProjectTemplatesDto,
  ProjectTemplatesInput,
  ProjectSegmentSchema,
  ProjectViewDto,
  DomainError,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { checkPermission, isPerson } from '../../command/run-command';
import { peopleNotGoing } from '../../commands/projects/schedule-shared';
import { parseQueryInput } from '../parse-input';
import { readProject } from './project-dto';

type ProjectReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: ProjectReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** Every project screen needs `projects.read` at some scope; row security decides the rows. */
function checkProjectRead(ctx: ProjectReadContext): void {
  checkPermission(ctx.principal, 'projects.read', 'own');
}

/** A project's current step: the first one still open, in checklist order. */
const currentStep = (projectId: SQL | typeof schema.projects.id) => sql`(
  select jsonb_build_object('key', m.key, 'title', m.title)
    from ${schema.projectMilestones} m
   where m.project_id = ${projectId} and m.state = 'open'
   order by m.position
   limit 1)`;

export interface CustomerFacts {
  accountName: string;
  village: string | null;
  district: string | null;
}

/**
 * The customer and the village of the projects named (`app.project_customers()`), which a Field
 * Engineer reads for the projects they are on although not the customer row itself.
 */
export async function customersOf(
  ctx: ProjectReadContext,
  ids: readonly string[],
): Promise<Map<string, CustomerFacts>> {
  if (ids.length === 0) return new Map();
  const rows = (await ctx.tx.execute(
    sql`select project_id, account_name, village, district
          from app.project_customers(${`{${ids.join(',')}}`}::uuid[])`,
  )) as unknown as {
    project_id: string;
    account_name: string;
    village: string | null;
    district: string | null;
  }[];
  return new Map(
    rows.map((r) => [
      r.project_id,
      { accountName: r.account_name, village: r.village, district: r.district },
    ]),
  );
}

const ROW_COLUMNS = {
  id: schema.projects.id,
  entityId: schema.projects.entityId,
  projectNo: schema.projects.projectNo,
  segment: schema.projects.segment,
  scheme: schema.projects.scheme,
  flow: schema.projects.flow,
  state: schema.projects.state,
  updatedAt: schema.projects.updatedAt,
  // A scalar read per listed row, not a join the planner may loop over the scanned rows.
  ownerName: sql<
    string | null
  >`(select o.display_name from ${schema.principals} o where o.id = ${schema.projects.ownerId})`,
  step: sql<{ key: string; title: string | null } | null>`${currentStep(schema.projects.id)}`,
};

interface ListedRow {
  id: string;
  entityId: number;
  projectNo: string;
  segment: string;
  scheme: string;
  flow: string;
  state: string;
  updatedAt: Date;
  ownerName: string | null;
  step: { key: string; title: string | null } | null;
}

async function toRows(ctx: ProjectReadContext, rows: readonly ListedRow[]) {
  const customers = await customersOf(
    ctx,
    rows.map((r) => r.id),
  );
  return rows.map((r) =>
    ProjectRowDto.parse({
      id: r.id,
      entityId: r.entityId,
      projectNo: r.projectNo,
      customerName: customers.get(r.id)?.accountName ?? null,
      village: customers.get(r.id)?.village ?? null,
      segment: r.segment,
      scheme: r.scheme,
      flow: r.flow,
      state: r.state,
      ownerName: r.ownerName,
      stepKey: r.step?.key ?? null,
      stepTitle: r.step?.title ?? null,
      updatedAt: new Date(r.updatedAt).toISOString(),
    }),
  );
}

/**
 * The projects of a company a caller owns or is on (`projects_owner_idx`,
 * `project_assignments_person_idx`), each read under the policies; at most 1,000, those still open
 * (in progress or on hold) first, then the newest change, so a person on many finished projects
 * over the years never loses an open one from their list.
 */
export async function ownProjectIds(ctx: ProjectReadContext, entityId: number): Promise<string[]> {
  const rows = await ownProjectIdsQuery(ctx, entityId);
  return rows.map((r) => r.id);
}

/**
 * Whether the caller runs or is on any project of the request's companies: a person who reads
 * their own projects only has none to open until then, so *Projects* stays out of their menu.
 */
export async function namedOnProject(ctx: ProjectReadContext): Promise<boolean> {
  const [row] = (await ctx.tx.execute(sql`
    select (exists (select 1 from projects p where p.owner_id = ${ctx.principal.id}::uuid)
            or exists (select 1 from project_assignments a
                        where a.person_id = ${ctx.principal.id}::uuid)) as named`)) as unknown as {
    named: boolean;
  }[];
  return row?.named === true;
}

/**
 * The query `ownProjectIds` runs, unexecuted, so its plan can be read
 * (`tests/spike/project-board-explain.ts`). Checks the permission and the company first.
 */
export function ownProjectIdsQuery(ctx: ProjectReadContext, entityId: number) {
  checkProjectRead(ctx);
  requireCompany(ctx, entityId);
  const p = schema.projects;
  const a = schema.projectAssignments;
  const me = ctx.principal.id;
  const mine = ctx.tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.entityId, entityId), eq(p.ownerId, me)))
    .union(
      ctx.tx
        .select({ id: a.projectId })
        .from(a)
        .where(and(eq(a.entityId, entityId), eq(a.personId, me))),
    );
  return ctx.tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.entityId, entityId), inArray(p.id, mine)))
    .orderBy(sql`${p.state} in ('completed', 'cancelled')`, desc(p.updatedAt), desc(p.id))
    .limit(1000);
}

/**
 * The project page: the project with its steps and people, its order's number, its customer and
 * village, and the names of the people it shows. Not found when the caller does not read it.
 */
export async function getProject(
  ctx: ProjectReadContext,
  rawInput: unknown,
): Promise<ProjectViewDto> {
  const input = parseQueryInput(GetProjectInput, rawInput, 'projects.project.get');
  checkProjectRead(ctx);
  requireCompany(ctx, input.entityId);
  const project = await readProject(ctx.tx, input.entityId, input.projectId);
  const customer = (await customersOf(ctx, [project.id])).get(project.id);
  // The order's number, when the caller reads the order (a Project Manager reads it with the lead).
  const [order] = await ctx.tx
    .select({ soNo: schema.salesOrders.soNo })
    .from(schema.salesOrders)
    .where(eq(schema.salesOrders.id, project.salesOrderId))
    .limit(1);
  // The place as whoever reads the project has it (`app.sync_project_sites()`), never its address.
  const [site] = (await ctx.tx.execute(
    sql`select lat::float8 as lat, lng::float8 as lng
          from app.sync_project_sites(array[${project.id}]::uuid[])
         where lat is not null and lng is not null`,
  )) as unknown as { lat: number; lng: number }[];
  const ids = [
    ...new Set(
      [project.ownerId, ...project.assigneeIds, ...project.milestones.map((m) => m.doneBy)].filter(
        (id): id is string => id !== null,
      ),
    ),
  ];
  const people =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({ id: schema.principals.id, name: schema.principals.displayName })
          .from(schema.principals)
          .where(inArray(schema.principals.id, ids));
  return ProjectViewDto.parse({
    project,
    soNo: order?.soNo ?? null,
    customerName: customer?.accountName ?? null,
    village: customer?.village ?? null,
    district: customer?.district ?? null,
    mapPoint: site === undefined ? null : { lat: site.lat, lng: site.lng },
    people,
  });
}

/** Account 360's projects of a customer in one company, newest first (`projects_account_idx`). */
export async function accountProjects(
  ctx: ProjectReadContext,
  rawInput: unknown,
): Promise<ProjectRowDto[]> {
  const input = parseQueryInput(AccountProjectsInput, rawInput, 'projects.account.list');
  checkProjectRead(ctx);
  requireCompany(ctx, input.entityId);
  const p = schema.projects;
  const rows = (await ctx.tx
    .select(ROW_COLUMNS)
    .from(p)
    .where(and(eq(p.accountId, input.accountId), eq(p.entityId, input.entityId)))
    .orderBy(desc(p.createdAt), desc(p.id))
    .limit(20)) as ListedRow[];
  return toRows(ctx, rows);
}

/**
 * The order page's link to its project: the order's project not cancelled, if the caller reads
 * it; null otherwise, and for a caller without `projects.read`.
 */
export async function orderProject(
  ctx: ProjectReadContext,
  rawInput: unknown,
): Promise<OrderProjectDto> {
  const input = parseQueryInput(OrderProjectInput, rawInput, 'projects.order.get');
  requireCompany(ctx, input.entityId);
  if (!hasGrant(ctx.principal.permissions, 'projects.read', 'own')) return null;
  const p = schema.projects;
  const [row] = await ctx.tx
    .select({ id: p.id, projectNo: p.projectNo, state: p.state })
    .from(p)
    .where(
      and(
        eq(p.salesOrderId, input.orderId),
        eq(p.entityId, input.entityId),
        ne(p.state, 'cancelled'),
      ),
    )
    .limit(1);
  return OrderProjectDto.parse(row ?? null);
}

/** Settings › Project steps: each segment's newest steps of the company and their version. */
export async function listProjectTemplates(
  ctx: ProjectReadContext,
  rawInput: unknown,
): Promise<ProjectTemplatesDto> {
  const input = parseQueryInput(ProjectTemplatesInput, rawInput, 'projects.template.list');
  checkProjectRead(ctx);
  requireCompany(ctx, input.entityId);
  const t = schema.projectFlowTemplates;
  const segments = await Promise.all(
    ProjectSegmentSchema.options.map(async (segment) => {
      const [current] = await ctx.tx
        .select()
        .from(t)
        .where(and(eq(t.entityId, input.entityId), eq(t.segment, segment)))
        .orderBy(desc(t.version))
        .limit(1);
      return {
        segment,
        // Of the same read, since a form sends it back as the version it was opened on.
        versions: current?.version ?? 0,
        current:
          current === undefined
            ? null
            : {
                id: current.id,
                entityId: current.entityId,
                segment: current.segment,
                version: current.version,
                steps: current.stepsJson,
                publishedAt: current.publishedAt.toISOString(),
                publishedBy: current.publishedBy,
              },
      };
    }),
  );
  return ProjectTemplatesDto.parse({ segments });
}

/**
 * The people with a role in one company, by name: whom a Project Manager may name on a project, and
 * whom a person who books visits may send, put on a crew or record as away, with who of them left or
 * cannot sign in yet, whom no new visit is given to. Whoever only books
 * visits is given the names, and which of them are Field Engineers, as the schedule itself shows.
 * For people only: an agent's right to write projects is for its own commands.
 */
export async function listProjectPeople(
  ctx: ProjectReadContext,
  rawInput: unknown,
): Promise<ProjectPeopleDto> {
  const input = parseQueryInput(ProjectPeopleInput, rawInput, 'projects.people.list');
  if (!isPerson(ctx.principal)) throw new DomainError('forbidden', 'people only');
  const writes = hasGrant(ctx.principal.permissions, 'projects.write', 'entity');
  if (!writes) checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  requireCompany(ctx, input.entityId);
  const r = schema.userEntityRoles;
  const who = schema.principals;
  // A person's own users row is theirs alone to read: their name is on their principal row.
  const people = await ctx.tx
    .selectDistinctOn([who.displayName, who.id], {
      id: who.id,
      name: who.displayName,
      roleKey: schema.roles.key,
    })
    .from(r)
    .innerJoin(who, eq(who.id, r.userId))
    .innerJoin(schema.roles, eq(schema.roles.id, r.roleId))
    .where(eq(r.entityId, input.entityId))
    .orderBy(asc(who.displayName), asc(who.id))
    .limit(300);
  const gone = await peopleNotGoing(
    ctx.tx,
    input.entityId,
    people.map((p) => p.id),
  );
  return ProjectPeopleDto.parse({
    people: people.map((p) => ({
      ...p,
      roleKey: writes || p.roleKey === 'field_engineer' ? p.roleKey : null,
      standing: gone.get(p.id) ?? 'goes',
    })),
  });
}
