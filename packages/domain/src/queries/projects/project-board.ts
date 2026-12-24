import {
  ContractsPageDto,
  DomainError,
  type FinishedProjectDto,
  FinishedProjectsDto,
  FinishedProjectsInput,
  hasGrant,
  ListContractsInput,
  PROJECT_HELD_FIRST,
  PROJECT_LANE_FIRST,
  ProjectBoardDto,
  ProjectBoardInput,
  ProjectBoardPeopleDto,
  ProjectBoardRowDto,
  ProjectOfCompanyInput,
  type ProjectLaneDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { checkPermission } from '../../command/run-command';
import { needsAttention, nextVisit, projectWaiting, visitDto } from '../../projects/waiting';
import type { ProjectWait, WaitingViewer } from '../../projects/waiting';
import { CursorTimeSchema, cursorTime, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { cmcRegisterCountsAcross, cmcRegisterPage } from './handover';
import { customersOf, ownProjectIds, type CustomerFacts } from './list-projects';
import {
  nameProjectFacts,
  projectScopeSql,
  readProjectFacts,
  ROOFTOP_STAGES,
  waitingViewer,
  type ProjectFactsRow,
  type ProjectScope,
} from './project-facts';

/*
 * `/projects` across the companies chosen in the top bar (docs/runs/phase7/vs-projects.md, points
 * 2 to 6): Needs attention, Going on with those on hold, By step, Finished and Maintenance
 * contracts. The order of the first three follows what each project waits for, which the rule works
 * out from the records, so one read brings every project in progress or on hold, and the rows, the
 * counts and the lanes all come from it (tests/spike/project-board-explain.ts). Row security decides the
 * projects; a reader of their own projects only is led by those, named by id.
 */

type BoardContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Every view of the projects needs `projects.read` at some scope. */
function checkRead(ctx: BoardContext): void {
  checkPermission(ctx.principal, 'projects.read', 'own');
}

const readsCompany = (ctx: BoardContext) =>
  hasGrant(ctx.principal.permissions, 'projects.read', 'entity');

/** The companies a list reads: the one asked for, or every one of the request. */
function companies(ctx: BoardContext, entityId: number | undefined): number[] {
  if (entityId === undefined) return [...ctx.entityIds];
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  return [entityId];
}

/** The scope a list reads in, led by their own projects for a reader of those only. */
async function scopeOf(
  ctx: BoardContext,
  input: {
    entityId?: number | undefined;
    q?: string | undefined;
    segment?: ProjectScope['segment'];
    personId?: string | undefined;
  },
): Promise<ProjectScope> {
  const entityIds = companies(ctx, input.entityId);
  let only: string[] | undefined;
  if (!readsCompany(ctx)) {
    only = [];
    for (const entityId of entityIds) only.push(...(await ownProjectIds(ctx, entityId)));
  }
  return { entityIds, only, q: input.q, segment: input.segment, personId: input.personId };
}

interface Waited {
  row: ProjectFactsRow;
  wait: ProjectWait;
}

function waited(ctx: BoardContext, rows: readonly ProjectFactsRow[], now: Date): Waited[] {
  const viewers = new Map<string, WaitingViewer>();
  const viewerOf = (row: ProjectFactsRow): WaitingViewer => {
    const key = `${String(row.mine)} ${String(row.ownCustomer)}`;
    const viewer = viewers.get(key) ?? waitingViewer(ctx, row);
    viewers.set(key, viewer);
    return viewer;
  };
  return rows.map((row) => ({
    row,
    wait: projectWaiting(row.facts, viewerOf(row), now, AGENT_DEFAULTS.orchestrator.stepSlaDays),
  }));
}

/** A row's place in the order: the most days late first, then the longest waiting, then its id. */
const PlaceSchema = z.object({
  late: z.number().int(),
  days: z.number().int(),
  id: z.uuid(),
});
type Place = z.infer<typeof PlaceSchema>;

const placeOf = ({ row, wait }: Waited): Place => ({
  late: wait.daysLate,
  days: wait.daysWaited,
  id: row.id,
});

function byPlace(a: Place, b: Place): number {
  return b.late - a.late || b.days - a.days || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** A page of the sorted rows after the cursor, with the cursor of the next one. */
function pageOf(
  rows: readonly Waited[],
  cursor: string | undefined,
  limit: number,
): { page: Waited[]; next: string | null } {
  const after = cursor === undefined ? undefined : decodeCursor(PlaceSchema, cursor);
  const sorted = [...rows].sort((a, b) => byPlace(placeOf(a), placeOf(b)));
  const rest = after === undefined ? sorted : sorted.filter((r) => byPlace(placeOf(r), after) > 0);
  const page = rest.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    next: rest.length > limit && last !== undefined ? encodeCursor(placeOf(last)) : null,
  };
}

/** The page's rows as they are shown: their people named, their customers read. */
async function toRows(
  ctx: BoardContext,
  shown: readonly Waited[],
  now: Date,
): Promise<ProjectBoardRowDto[]> {
  if (shown.length === 0) return [];
  const named = waited(
    ctx,
    await nameProjectFacts(
      ctx,
      shown.map((r) => r.row),
    ),
    now,
  );
  const customers = await customersOf(
    ctx,
    named.map((r) => r.row.id),
  );
  return named.map((r) => toRow(r, customers, now));
}

function toRow(
  { row, wait }: Waited,
  customers: ReadonlyMap<string, CustomerFacts>,
  now: Date,
): ProjectBoardRowDto {
  const customer = customers.get(row.id);
  return ProjectBoardRowDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectNo: row.projectNo,
    customerName: customer?.accountName ?? null,
    village: customer?.village ?? null,
    segment: row.segment,
    scheme: row.scheme,
    flow: row.flow,
    state: row.facts.state,
    ownerName: row.ownerName,
    step: row.place,
    waiting: wait.waiting,
    nextVisit: visitDto(nextVisit(row.facts.visits, now)),
    daysWaited: wait.daysWaited,
    late: wait.late,
    daysLate: wait.daysLate,
  });
}

/**
 * The lanes of By step: a rooftop's ten stages, whether or not a project stands there, then the
 * steps the other projects in progress hold, in their checklists' order. A step two checklists
 * place apart stands at its earliest place, under the title most of its projects give it.
 */
function lanesOf(rows: readonly Waited[]): ProjectLaneDto[] {
  const count = (of: readonly Waited[]) => ({
    count: of.length,
    late: of.filter((r) => r.wait.late).length,
  });
  const at = (flow: string, key: string | null) =>
    rows.filter((r) => r.row.flow === flow && r.row.place.key === key);
  const rooftop = ROOFTOP_STAGES.map((key): ProjectLaneDto => ({
    flow: 'surya_ghar',
    key,
    title: null,
    ...count(at('surya_ghar', key)),
  }));
  const notStarted = at('surya_ghar', null);
  if (notStarted.length > 0) {
    rooftop.unshift({ flow: 'surya_ghar', key: null, title: null, ...count(notStarted) });
  }
  const steps = new Map<string | null, { of: Waited[]; position: number }>();
  for (const r of rows) {
    if (r.row.flow !== 'standard') continue;
    const lane = steps.get(r.row.place.key) ?? { of: [], position: r.row.position };
    lane.of.push(r);
    lane.position = Math.min(lane.position, r.row.position);
    steps.set(r.row.place.key, lane);
  }
  const standard = [...steps]
    .sort(([a, x], [b, y]) => x.position - y.position || ((a ?? '') < (b ?? '') ? -1 : 1))
    .map(([key, lane]): ProjectLaneDto => {
      const titles = new Map<string | null, number>();
      for (const r of lane.of) {
        titles.set(r.row.place.title, (titles.get(r.row.place.title) ?? 0) + 1);
      }
      const title = [...titles].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return { flow: 'standard', key, title, ...count(lane.of) };
    });
  return [...rooftop, ...standard];
}

/** The projects each lane names, the latest first, as its list would have them. */
function firstOfLanes(rows: readonly Waited[]): Waited[] {
  const named = new Map<string, number>();
  return pageOf(rows, undefined, rows.length).page.filter(({ row }) => {
    const lane = `${row.flow}.${row.place.key ?? ''}`;
    const before = named.get(lane) ?? 0;
    named.set(lane, before + 1);
    return before < PROJECT_LANE_FIRST;
  });
}

const ENDED = sql`p.state in ('completed', 'cancelled')`;

/** How many projects of the scope ended, for the tab. Unexecuted, so its plan can be read. */
export function finishedCountQuery(scope: ProjectScope): SQL {
  return sql`select count(*)::int as n from projects p where ${projectScopeSql(scope)} and ${ENDED}`;
}

/**
 * `/projects` going on: the page of the view asked for, the counts of the five tabs under the same
 * filters, and the lanes, which whoever reads the company's projects sees.
 */
export async function readProjectBoard(
  ctx: BoardContext,
  rawInput: unknown,
  now = new Date(),
): Promise<ProjectBoardDto> {
  const input = parseQueryInput(ProjectBoardInput, rawInput, 'projects.board');
  checkRead(ctx);
  const scope = await scopeOf(ctx, input);
  const nothing = scope.only?.length === 0;
  const all = nothing ? [] : waited(ctx, await readProjectFacts(ctx, scope), now);
  const active = all.filter((r) => r.row.facts.state === 'active');
  // A lane opens the list of its step; the lanes themselves are of every step.
  const atStep = (rows: readonly Waited[]) =>
    rows.filter(
      (r) =>
        (input.step === undefined || r.row.place.key === input.step) &&
        (input.noStep === undefined || r.row.place.key === null) &&
        (input.flow === undefined || r.row.flow === input.flow),
    );
  const going = atStep(active);
  const held = atStep(all.filter((r) => r.row.facts.state === 'on_hold'));
  const attention = going.filter((r) => needsAttention(r.wait));

  const none = { page: [] as Waited[], next: null };
  const main =
    input.view === 'steps'
      ? { page: readsCompany(ctx) ? firstOfLanes(active) : [], next: null }
      : pageOf(
          input.view === 'attention' ? attention : input.view === 'held' ? held : going,
          input.cursor,
          input.limit,
        );
  const beside =
    input.view === 'going' && input.cursor === undefined
      ? pageOf(held, undefined, PROJECT_HELD_FIRST)
      : none;
  const shown = await toRows(ctx, [...main.page, ...beside.page], now);
  const [finished] = nothing
    ? [{ n: 0 }]
    : ((await ctx.tx.execute(finishedCountQuery(scope))) as unknown as { n: number }[]);
  const contracts = readsCompany(ctx)
    ? await cmcRegisterCountsAcross(ctx.tx, companies(ctx, input.entityId))
    : null;
  return ProjectBoardDto.parse({
    rows: shown.slice(0, main.page.length),
    nextCursor: main.next,
    held: shown.slice(main.page.length),
    heldCursor: beside.next,
    counts: {
      attention: attention.length,
      going: going.length + held.length,
      held: held.length,
      finished: finished?.n ?? 0,
      contracts: contracts === null ? null : contracts.due + contracts.expired,
    },
    lanes: readsCompany(ctx) ? lanesOf(active) : [],
  });
}

/**
 * What one project waits for, for the band of its page: null once it has ended. Not found when the
 * caller does not read it.
 */
export async function readProjectWait(
  ctx: BoardContext,
  rawInput: unknown,
  now = new Date(),
): Promise<ProjectBoardRowDto | null> {
  const input = parseQueryInput(ProjectOfCompanyInput, rawInput, 'projects.waiting.get');
  checkRead(ctx);
  const entityIds = companies(ctx, input.entityId);
  const [row] = waited(
    ctx,
    await readProjectFacts(ctx, { entityIds, projectId: input.projectId }),
    now,
  );
  if (row === undefined) {
    const p = schema.projects;
    const [ended] = await ctx.tx
      .select({ id: p.id })
      .from(p)
      .where(sql`${p.id} = ${input.projectId}::uuid and ${p.entityId} = ${input.entityId}`)
      .limit(1);
    if (!ended) {
      throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
    }
    return null;
  }
  const [shown] = await toRows(ctx, [row], now);
  return shown ?? null;
}

/** The people the lists can be narrowed to: who runs or is on a project not finished, by name. */
export async function listProjectBoardPeople(ctx: BoardContext): Promise<ProjectBoardPeopleDto> {
  checkRead(ctx);
  const scope = await scopeOf(ctx, {});
  if (scope.only?.length === 0) return { people: [] };
  const people = await ctx.tx.execute(boardPeopleQuery(scope));
  return ProjectBoardPeopleDto.parse({ people: [...people] });
}

/** The query `listProjectBoardPeople` runs, unexecuted, so its plan can be read. */
export function boardPeopleQuery(scope: ProjectScope): SQL {
  return sql`
    with p as materialized (
      select p.id, p.owner_id from projects p
       where ${projectScopeSql(scope)} and p.state in ('active', 'on_hold')
    )
    select w.id::text as id, w.display_name as name from principals w
     where w.id in (select p.owner_id from p
                    union
                    select pa.person_id from project_assignments pa
                     where pa.project_id in (select p.id from p))
     order by w.display_name, w.id
     limit 300`;
}

const EndedCursor = z.object({ at: CursorTimeSchema, id: z.uuid() });

/** A page of the scope's finished projects, the newest first. Unexecuted, so its plan can be read. */
export function finishedProjectsQuery(
  scope: ProjectScope,
  cursor: string | undefined,
  limit: number,
): SQL {
  const after = cursor === undefined ? undefined : decodeCursor(EndedCursor, cursor);
  // One read a company, on `projects_entity_state_updated_idx`, then the newest of them all.
  const parts = scope.entityIds.flatMap((entityId) =>
    ['completed', 'cancelled'].map(
      (state) => sql`(
        select p.id, p.updated_at from projects p
         where ${projectScopeSql({ ...scope, entityIds: [entityId] })}
           and p.entity_id = ${entityId} and p.state = ${state}
           ${after === undefined ? sql`` : sql`and (p.updated_at, p.id) < (${cursorTime(after.at)}, ${after.id}::uuid)`}
         order by p.updated_at desc, p.id desc
         limit ${limit + 1})`,
    ),
  );
  return sql`
    with newest as (
      select n.id, n.updated_at from (${sql.join(parts, sql` union all `)}) n
       order by n.updated_at desc, n.id desc
       limit ${limit + 1}
    )
    select p.id::text as id, p.entity_id as "entityId", p.project_no as "projectNo", p.segment,
           p.scheme, p.flow, p.state, p.state_changed_at as "endedAt",
           p.cancel_reason as "cancelReason", ${microsecondText(sql`p.updated_at`)} as at,
           (select o.display_name from principals o where o.id = p.owner_id) as "ownerName"
      from newest n join projects p on p.id = n.id
     order by p.updated_at desc, p.id desc`;
}

/** A finished project as read; `at` is its place in the list, for the cursor. */
type FinishedRow = Omit<FinishedProjectDto, 'customerName' | 'village' | 'endedAt'> & {
  at: string;
  endedAt: Date | string;
};

/** Finished: completed and cancelled projects of the companies chosen, the newest first. */
export async function listFinishedProjects(
  ctx: BoardContext,
  rawInput: unknown,
): Promise<FinishedProjectsDto> {
  const input = parseQueryInput(FinishedProjectsInput, rawInput, 'projects.finished.list');
  checkRead(ctx);
  const scope = await scopeOf(ctx, input);
  if (scope.only?.length === 0) return { items: [], nextCursor: null };
  const rows = (await ctx.tx.execute(
    finishedProjectsQuery(scope, input.cursor, input.limit),
  )) as unknown as FinishedRow[];
  const page = rows.slice(0, input.limit);
  const customers = await customersOf(
    ctx,
    page.map((r) => r.id),
  );
  const last = page.at(-1);
  return FinishedProjectsDto.parse({
    items: page.map((r) => ({
      id: r.id,
      entityId: r.entityId,
      projectNo: r.projectNo,
      segment: r.segment,
      scheme: r.scheme,
      flow: r.flow,
      state: r.state,
      ownerName: r.ownerName,
      cancelReason: r.cancelReason,
      endedAt: new Date(r.endedAt).toISOString(),
      customerName: customers.get(r.id)?.accountName ?? null,
      village: customers.get(r.id)?.village ?? null,
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.at, id: last.id })
        : null,
  });
}

/**
 * Maintenance contracts of the companies chosen, the soonest end first, opening on those due or
 * ended. Whoever reads the company's projects only; the register is not a list of one's own.
 */
export async function listContracts(
  ctx: BoardContext,
  rawInput: unknown,
): Promise<ContractsPageDto> {
  const input = parseQueryInput(ListContractsInput, rawInput, 'projects.contracts.list');
  checkPermission(ctx.principal, 'projects.read', 'entity');
  return ContractsPageDto.parse(
    await cmcRegisterPage(ctx.tx, {
      entityIds: companies(ctx, input.entityId),
      states: input.state === undefined ? ['due', 'expired'] : [input.state],
      cursor: input.cursor,
      limit: input.limit,
    }),
  );
}
