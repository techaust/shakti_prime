import {
  hasGrant,
  type DocumentRequestSendOutcome,
  type DocumentRequirementKey,
  type ProjectFlow,
  type ProjectGoods,
  type ProjectSegment,
  type ProjectStepPlaceDto,
  type SubsidyGateKey,
  type SubsidyGateState,
  type SubsidyStage,
} from '@shakti/contracts';
import { SUBSIDY_STAGES } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { DISPATCH_STEP, type ProjectFacts, type WaitingViewer } from '../../projects/waiting';
import { NAME_SIMILARITY } from '../name-match';
import { matchesBySimilarity } from '../search-text';

/*
 * What the records say of every project in progress or on hold, for the one rule of what a project
 * waits for (`projects/waiting.ts`): read in one statement for the project lists, whose counts and
 * lanes come from the same read, and for one project's band.
 */

type FactsContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The ten stages a rooftop runs through, in their order. */
export const ROOFTOP_STAGES = SUBSIDY_STAGES.filter((s) => s !== 'completed' && s !== 'cancelled');

/** The most projects a search narrows a list to, best match first. */
export const BOARD_SEARCH_LIMIT = 200;

/** What a list of projects is narrowed by, in the companies it reads. */
export interface ProjectScope {
  entityIds: readonly number[];
  /** A reader of their own projects only: those projects (`ownProjectIds()`). */
  only?: readonly string[] | undefined;
  projectId?: string | undefined;
  q?: string | undefined;
  segment?: ProjectSegment | undefined;
  personId?: string | undefined;
}

/** A project of a list with what the rule reads, and where it stands. */
export interface ProjectFactsRow {
  id: string;
  entityId: number;
  projectNo: string;
  segment: string;
  scheme: string;
  flow: ProjectFlow;
  /** Null until `nameProjectFacts()` reads the names of the rows a page shows. */
  ownerName: string | null;
  place: ProjectStepPlaceDto;
  /** The step's place in its own checklist, for the order of the lanes. */
  position: number;
  /** The reader runs the project or is on it. */
  mine: boolean;
  /** The reader is the customer's owner in the company. */
  ownCustomer: boolean;
  /** Its people by id only, until they are named. */
  facts: ProjectFacts;
  raw: RawFacts;
}

const list = (values: readonly (string | number)[]) => `{${values.join(',')}}`;

/**
 * The conditions of a scope on `projects p`. The search goes through `app.project_search_ids()`,
 * which finds a customer, a number or a village through their indexes.
 */
export function projectScopeSql(scope: ProjectScope): SQL {
  const parts: SQL[] = [sql`p.entity_id = any(${list(scope.entityIds)}::smallint[])`];
  if (scope.only !== undefined) parts.push(sql`p.id = any(${list(scope.only)}::uuid[])`);
  if (scope.projectId !== undefined) parts.push(sql`p.id = ${scope.projectId}::uuid`);
  if (scope.segment !== undefined) parts.push(sql`p.segment = ${scope.segment}`);
  if (scope.personId !== undefined) {
    parts.push(sql`(p.owner_id = ${scope.personId}::uuid or exists (
      select 1 from project_assignments pa
       where pa.project_id = p.id and pa.person_id = ${scope.personId}::uuid))`);
  }
  if (scope.q !== undefined) {
    const similarity = matchesBySimilarity(scope.q) ? NAME_SIMILARITY : null;
    parts.push(sql`p.id in (select found.id from app.project_search_ids(
      ${scope.q}::text, ${similarity}::real, ${BOARD_SEARCH_LIMIT}::integer) as found(id))`);
  }
  return sql.join(parts, sql` and `);
}

/**
 * The facts of the scope's projects in progress and on hold, one row a project, unexecuted so its
 * plan can be read (tests/spike/project-board-explain.ts). Each part is read once for all of them and
 * joined by project: the steps, the stage and its approval, the visits, the newest check of an open
 * step, the papers waiting, asked for today and missing, and the goods where a step waits for them.
 */
export function projectFactsQuery(scope: ProjectScope, viewerId: string): SQL {
  return sql`
    with p as materialized (
      select p.id, p.entity_id, p.project_no, p.segment, p.scheme, p.flow, p.state, p.hold_reason,
             p.owner_id, p.created_at, p.state_changed_at, p.account_id
        from projects p
       where ${projectScopeSql(scope)} and p.state in ('active', 'on_hold')
    ),
    steps as materialized (
      select m.id, m.project_id, m.key, m.title, m.position, m.state, m.done_at
        from project_milestones m
       where m.project_id in (select p.id from p where p.flow = 'standard')
    ),
    counted as (
      select s.project_id, count(*)::int as total,
             count(*) filter (where s.state <> 'open')::int as closed,
             max(s.done_at) filter (where s.state = 'done') as last_done_at
        from steps s group by s.project_id
    ),
    here as materialized (
      select distinct on (s.project_id) s.project_id, s.id, s.key, s.title, s.position
        from steps s where s.state = 'open'
       order by s.project_id, s.position
    ),
    apps as materialized (
      select a.id, a.project_id, a.state, a.state_changed_at, a.sanctioned_load_kw
        from subsidy_applications a
       where a.project_id in (select p.id from p where p.flow = 'surya_ghar')
    ),
    visits as (
      select s.project_id,
             json_agg(json_build_array(
               s.id, s.milestone_id, s.subsidy_stage, s.state, s.starts_at, s.ends_at,
               coalesce(s.engineer_id, s.crew_id),
               coalesce(st.state <> 'open', false))) as rows
        from schedule_slots s
        left join steps st on st.id = s.milestone_id
       where s.project_id in (select p.id from p) and s.state <> 'cancelled'
         -- Those to come, and those of the step or stage the project stands at.
         and (s.ends_at > now()
              or s.milestone_id in (select h.id from here h)
              or (s.project_id, s.subsidy_stage) in (select a.project_id, a.state from apps a))
       group by s.project_id
    ),
    checks as (
      select distinct on (c.project_id) c.project_id, c.state, c.submitted_at, c.submitted_by,
             c.decided_at, c.reject_reason
        from (select distinct on (i.milestone_id) i.project_id, i.state, i.submitted_at,
                     i.submitted_by, i.decided_at, i.reject_reason, s.position
                from qc_inspections i join steps s on s.id = i.milestone_id and s.state = 'open'
               where i.project_id in (select p.id from p where p.flow = 'standard')
               order by i.milestone_id, i.submitted_at desc, i.id desc) c
       where c.state in ('submitted', 'rejected')
       order by c.project_id, c.state, c.position
    ),
    checklists_now as materialized (
      select distinct on (c.entity_id, c.segment, c.step_key) c.entity_id, c.segment, c.step_key,
             jsonb_array_length(c.items_json) > 0 as asks
        from checklists c
       where c.entity_id = any(${list(scope.entityIds)}::smallint[])
       order by c.entity_id, c.segment, c.step_key, c.version desc
    ),
    waiting as (
      select i.project_id, count(*)::int as n, min(i.classified_at) as since
        from document_intakes i
       where i.entity_id = any(${list(scope.entityIds)}::smallint[])
         and i.state = 'masked' and i.classified_at is not null
         and i.project_id in (select p.id from p)
       group by i.project_id
    ),
    asked as (
      select r.project_id, r.step_key, r.requested_at, r.send_outcome
        from document_requests r
       where r.project_id in (select p.id from p)
         and r.requested_on = (now() at time zone 'Asia/Kolkata')::date
    ),
    missing as (
      select m.project_id, m.missing
        from app.projects_missing_documents(
               array(select p.id from p where p.state = 'active')) m
    ),
    goods as (
      select g.project_id, g.goods
        from app.projects_goods(array(
               select h.project_id from here h where h.key = ${DISPATCH_STEP}
               union all
               select a.project_id from apps a where a.state = 'material')) g
    )
    select p.id::text as id, p.entity_id, p.project_no, p.segment, p.scheme, p.flow, p.state,
           p.hold_reason, p.created_at, p.state_changed_at,
           p.owner_id::text as owner_id,
           (p.owner_id is not distinct from ${viewerId}::uuid or p.id in (
             select pa.project_id from project_assignments pa
              where pa.person_id = ${viewerId}::uuid)) as mine,
           (p.entity_id, p.account_id) in (
             select ae.entity_id, ae.account_id from account_entities ae
              where ae.owner_id = ${viewerId}::uuid) as own_customer,
           n.total, n.closed, n.last_done_at,
           h.id::text as step_id, h.key as step_key, h.title as step_title,
           h.position as step_position,
           a.state as stage, a.state_changed_at as stage_changed_at,
           (a.state = 'feasibility' and a.sanctioned_load_kw is null) as load_missing,
           g.state as gate_state, g.state_changed_at as gate_changed_at, g.submitted_at,
           g.submitted_by::text as submitted_by, g.handed_in_on::text as handed_in_on,
           g.rejection_reason,
           c.state as check_state, c.submitted_at as check_submitted_at,
           c.submitted_by::text as check_submitted_by, c.decided_at as check_decided_at,
           c.reject_reason,
           (coalesce(l.asks, false) and not exists (
             select 1 from qc_inspections q
              where q.milestone_id = h.id and q.state = 'signed_off')) as check_owed,
           w.n as to_file, w.since as to_file_since,
           r.requested_at as asked_at, r.send_outcome,
           d.missing, o.goods, v.rows as visits
      from p
      left join counted n on n.project_id = p.id
      left join here h on h.project_id = p.id
      left join apps a on a.project_id = p.id
      left join subsidy_gates g on g.application_id = a.id and g.gate = a.state
      left join checks c on c.project_id = p.id
      left join checklists_now l
        on l.entity_id = p.entity_id and l.segment = p.segment and l.step_key = h.key
      left join waiting w on w.project_id = p.id
      left join asked r on r.project_id = p.id and r.step_key = coalesce(a.state, h.key)
      left join missing d on d.project_id = p.id
      left join goods o on o.project_id = p.id
      left join visits v on v.project_id = p.id`;
}

type Time = Date | string;

interface RawFacts {
  id: string;
  entity_id: number;
  project_no: string;
  segment: string;
  scheme: string;
  flow: ProjectFlow;
  state: 'active' | 'on_hold';
  hold_reason: string | null;
  created_at: Time;
  state_changed_at: Time;
  owner_id: string | null;
  mine: boolean;
  own_customer: boolean;
  total: number | null;
  closed: number | null;
  last_done_at: Time | null;
  step_id: string | null;
  step_key: string | null;
  step_title: string | null;
  step_position: number | null;
  stage: SubsidyStage | null;
  stage_changed_at: Time | null;
  load_missing: boolean | null;
  gate_state: SubsidyGateState | null;
  gate_changed_at: Time | null;
  submitted_at: Time | null;
  submitted_by: string | null;
  handed_in_on: string | null;
  rejection_reason: string | null;
  check_state: 'submitted' | 'rejected' | null;
  check_submitted_at: Time | null;
  check_submitted_by: string | null;
  check_decided_at: Time | null;
  reject_reason: string | null;
  check_owed: boolean;
  to_file: number | null;
  to_file_since: Time | null;
  asked_at: Time | null;
  send_outcome: DocumentRequestSendOutcome | null;
  missing: DocumentRequirementKey[] | null;
  goods: ProjectGoods | null;
  /** Id, step, stage, state, start, end, the engineer or the crew, and whether its step is closed. */
  visits:
    | [
        string,
        string | null,
        string | null,
        'proposed' | 'confirmed' | 'done',
        string,
        string,
        string,
        boolean,
      ][]
    | null;
}

const at = (time: Time): Date => new Date(time);
const atOrNull = (time: Time | null): Date | null => (time === null ? null : new Date(time));

/** Where the project stands, for "Step 2 of 5: Dispatch". */
function placeOf(row: RawFacts): { place: ProjectStepPlaceDto; position: number } {
  if (row.flow === 'surya_ghar') {
    const index = row.stage === null ? -1 : (ROOFTOP_STAGES as string[]).indexOf(row.stage);
    return {
      place: { key: row.stage, title: null, number: index + 1, total: ROOFTOP_STAGES.length },
      position: index + 1,
    };
  }
  const total = row.total ?? 0;
  return {
    place: {
      key: row.step_key,
      title: row.step_title,
      number: row.step_key === null ? total : (row.closed ?? 0) + 1,
      total,
    },
    position: row.step_position ?? Number.MAX_SAFE_INTEGER,
  };
}

type Names = ReadonlyMap<string, string>;

/** Whether a rooftop's stage is behind the one it stands at. */
const stagePassed = (stage: string | null, here: SubsidyStage | null): boolean =>
  stage !== null &&
  here !== null &&
  (ROOFTOP_STAGES as string[]).indexOf(stage) < (ROOFTOP_STAGES as string[]).indexOf(here);

function toFacts(row: RawFacts, names: Names): ProjectFacts {
  const nameOf = (id: string | null) => (id === null ? null : (names.get(id) ?? null));
  return {
    state: row.state,
    flow: row.flow,
    holdReason: row.hold_reason,
    createdAt: at(row.created_at),
    stateChangedAt: at(row.state_changed_at),
    stage:
      row.stage === null || row.stage_changed_at === null
        ? null
        : { key: row.stage, changedAt: at(row.stage_changed_at) },
    step:
      row.step_id === null || row.step_key === null
        ? null
        : { id: row.step_id, key: row.step_key, position: row.step_position ?? 0 },
    lastStepDoneAt: atOrNull(row.last_done_at),
    gate:
      row.gate_state === null || row.gate_changed_at === null
        ? null
        : {
            key: row.stage as SubsidyGateKey,
            state: row.gate_state,
            changedAt: at(row.gate_changed_at),
            submittedAt: atOrNull(row.submitted_at),
            submittedBy: row.submitted_by,
            submittedByName: nameOf(row.submitted_by),
            handedInOn: row.handed_in_on,
            rejectionReason: row.rejection_reason,
          },
    check:
      row.check_state === null || row.check_submitted_at === null || row.check_submitted_by === null
        ? null
        : {
            state: row.check_state,
            submittedAt: at(row.check_submitted_at),
            submittedBy: row.check_submitted_by,
            submittedByName: nameOf(row.check_submitted_by),
            decidedAt: atOrNull(row.check_decided_at),
            rejectReason: row.reject_reason,
          },
    checkOwed: row.check_owed,
    toFile:
      row.to_file === null || row.to_file_since === null
        ? null
        : { count: row.to_file, since: at(row.to_file_since) },
    missingPapers: row.missing ?? [],
    askedToday: row.asked_at === null ? null : { at: at(row.asked_at), outcome: row.send_outcome },
    loadMissing: row.load_missing === true,
    visits: (row.visits ?? []).map(
      ([id, milestone, stage, state, startsAt, endsAt, who, closed]) => ({
        id,
        who: nameOf(who),
        startsAt: at(startsAt),
        endsAt: at(endsAt),
        state,
        forStep: milestone === null ? stage === row.stage : milestone === row.step_id,
        stepOver: milestone === null ? stagePassed(stage, row.stage) : closed,
      }),
    ),
    goods: row.goods,
  };
}

const NO_NAMES: Names = new Map();

function toRow(raw: RawFacts, names: Names): ProjectFactsRow {
  return {
    id: raw.id,
    entityId: raw.entity_id,
    projectNo: raw.project_no,
    segment: raw.segment,
    scheme: raw.scheme,
    flow: raw.flow,
    ownerName: raw.owner_id === null ? null : (names.get(raw.owner_id) ?? null),
    ...placeOf(raw),
    mine: raw.mine,
    ownCustomer: raw.own_customer,
    facts: toFacts(raw, names),
    raw,
  };
}

/**
 * The facts of the scope's projects in progress and on hold, as the caller reads them. Their people
 * are not named: a list reads every project to order them and shows a page of them, whose names
 * `nameProjectFacts()` reads.
 */
export async function readProjectFacts(
  ctx: FactsContext,
  scope: ProjectScope,
): Promise<ProjectFactsRow[]> {
  const rows = (await ctx.tx.execute(
    projectFactsQuery(scope, ctx.principal.id),
  )) as unknown as RawFacts[];
  return rows.map((row) => toRow(row, NO_NAMES));
}

/** The rows a page shows with their people's and crews' names. */
export async function nameProjectFacts(
  ctx: FactsContext,
  rows: readonly ProjectFactsRow[],
): Promise<ProjectFactsRow[]> {
  const ids = new Set<string>();
  for (const { raw } of rows) {
    for (const id of [raw.owner_id, raw.submitted_by, raw.check_submitted_by]) {
      if (id !== null) ids.add(id);
    }
    for (const visit of raw.visits ?? []) ids.add(visit[6]);
  }
  if (ids.size === 0) return [...rows];
  const found = (await ctx.tx.execute(sql`
    select w.id::text as id, w.display_name as name from principals w
     where w.id = any(${list([...ids])}::uuid[])
    union all
    select c.id::text, c.name from crews c where c.id = any(${list([...ids])}::uuid[])`)) as unknown as {
    id: string;
    name: string;
  }[];
  const names: Names = new Map(found.map((r) => [r.id, r.name]));
  return rows.map((row) => toRow(row.raw, names));
}

/** What the caller may do in a project they run or are on (`mine`), or in one they only read. */
export function waitingViewer(
  ctx: FactsContext,
  { mine, ownCustomer }: Pick<ProjectFactsRow, 'mine' | 'ownCustomer'>,
): WaitingViewer {
  const { permissions, id } = ctx.principal;
  const holds = (permission: Parameters<typeof hasGrant>[1]) =>
    hasGrant(permissions, permission, mine ? 'own' : 'entity');
  const company = (permission: Parameters<typeof hasGrant>[1]) =>
    hasGrant(permissions, permission, 'entity');
  return {
    id,
    write: holds('projects.write'),
    writeCompany: company('projects.write'),
    // An `own` grant over papers follows the customer, not the project (`documents.document.file`).
    filePapers: hasGrant(permissions, 'documents.write', ownCustomer ? 'own' : 'entity'),
    approve: company('projects.gate.approve'),
    signOff: company('projects.qc.signoff'),
    schedule: company('projects.schedule.write'),
  };
}
