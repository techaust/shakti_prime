import {
  ApprovalsQueueDto,
  ApprovalsQueueInput,
  type ApprovalsGroup,
  type ApprovalsRowDto,
  type ApprovalsSide,
  DomainError,
  hasGrant,
  PAPER_GIVERS,
  PaperToCheckDto,
  PaperToCheckInput,
  SENSITIVE_DOCUMENT_KINDS,
  SUBSIDY_GATE_KEYS,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, isPerson } from '../../command/run-command';
import { CursorTimeSchema, cursorTime, microsecondText } from '../cursor-time';
import { NAME_SIMILARITY } from '../name-match';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { matchesBySimilarity } from '../search-text';
import { customersOf, ownProjectIds } from './list-projects';
import { BOARD_SEARCH_LIMIT } from './project-facts';

/*
 * `/projects/approvals` (docs/runs/phase7/vs-visits.md, points 11 to 13): one queue of papers,
 * approvals and checks over the companies chosen. *For you to do* holds what the reader may do
 * now; *Waiting for others* what the electricity company, the customer or a colleague must do.
 *
 * - Approvals and checks are those of projects in progress at the step or stage they stand at, as
 *   the one rule reads them (`projects/waiting.ts`): a hold comes first there, so here they wait
 *   for it. Papers stand whatever became of their project, so that none is lost.
 * - Whoever sent an approval or filled in a check never decides it: it stands under *Waiting for
 *   others*, with no action. So does a paper the reader may not file: an identity or bank paper
 *   they may not open, one the customer was asked for as such, or one of another person's customer (`documents.write` at `own`).
 * - The rows and both counts come from one statement, so a count always equals its list. Row
 *   security decides what is read; the conditions here only ever narrow it.
 */

type QueueContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What the reader may do, and in which projects. */
interface QueueReader {
  id: string;
  entityIds: readonly number[];
  /** `projects.write` for the company; else only in `mine`. */
  writesCompany: boolean;
  /** The projects the reader writes at their `own` scope only (`ownProjectIds()`). */
  mine: readonly string[];
  approves: boolean;
  signsOff: boolean;
  /** `documents.write`: every customer's papers, or those of the customers the reader owns. */
  filesPapers: 'entity' | 'own' | null;
  readsSensitive: boolean;
}

const list = (values: readonly (string | number)[]) => `{${values.join(',')}}`;

/** The company asked for, or every one of the request. */
function companies(ctx: QueueContext, entityId: number | undefined): number[] {
  if (entityId === undefined) return [...ctx.entityIds];
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  return [entityId];
}

/**
 * Who has the queue: whoever writes projects, their own or the company's, and whoever records the
 * electricity company's answers. Nobody else (Accounts, a Lead Converter, an assistant).
 */
export async function approvalsReader(
  ctx: QueueContext,
  entityId: number | undefined,
): Promise<QueueReader> {
  const { permissions, id } = ctx.principal;
  const company = (key: Parameters<typeof hasGrant>[1]) => hasGrant(permissions, key, 'entity');
  const approves = company('projects.gate.approve');
  // Every command the queue leads to is a person's (`peopleOnly`), so an agent has no queue.
  if (!isPerson(ctx.principal)) {
    throw new DomainError('forbidden', 'the queue of papers and approvals is for people');
  }
  if (!approves) checkPermission(ctx.principal, 'projects.write', 'own');
  const entityIds = companies(ctx, entityId);
  const writesCompany = company('projects.write');
  const mine: string[] = [];
  if (!writesCompany && hasGrant(permissions, 'projects.write', 'own')) {
    for (const one of entityIds) mine.push(...(await ownProjectIds(ctx, one)));
  }
  return {
    id,
    entityIds,
    writesCompany,
    mine,
    approves,
    signsOff: company('projects.qc.signoff'),
    filesPapers: company('documents.write')
      ? 'entity'
      : hasGrant(permissions, 'documents.write', 'own')
        ? 'own'
        : null,
    readsSensitive: company('documents.sensitive.read'),
  };
}

const NEVER = sql`false`;
const ALWAYS = sql`true`;

/** The projects the reader writes, by the column that names the project. */
const writes = (reader: QueueReader, project: SQL): SQL =>
  reader.writesCompany ? ALWAYS : sql`${project} = any(${list(reader.mine)}::uuid[])`;

/** The search, run once whatever number of parts it narrows (`app.project_search_ids()`). */
function searchedSql(q: string | undefined): SQL {
  if (q === undefined) return sql``;
  const similarity = matchesBySimilarity(q) ? NAME_SIMILARITY : null;
  return sql`searched as materialized (
      select f.id from app.project_search_ids(
        ${q}::text, ${similarity}::real, ${BOARD_SEARCH_LIMIT}::integer) as f(id)),`;
}

const found = (q: string | undefined, project: SQL): SQL =>
  q === undefined ? ALWAYS : sql`${project} in (select s.id from searched s)`;

/** Papers read by the checks that wait for a person, in the projects the reader writes. */
function waitingPapersSql(reader: QueueReader, q: string | undefined): SQL {
  return sql`i.entity_id = any(${list(reader.entityIds)}::smallint[])
         and i.state = 'masked' and i.classified_at is not null
         and ${writes(reader, sql`i.project_id`)} and ${found(q, sql`i.project_id`)}`;
}

/** Whether the customer of the paper `i` is one whose papers the reader files, whatever its kind. */
function filesFor(reader: QueueReader): SQL {
  if (reader.filesPapers === null) return NEVER;
  if (reader.filesPapers === 'entity') return ALWAYS;
  // As `documents.document.file` has it: an `own` right follows the customer, not the project.
  return sql`exists (select 1 from account_entities ae
                      where ae.account_id = i.account_id and ae.entity_id = i.entity_id
                        and ae.owner_id = ${reader.id}::uuid)`;
}

/**
 * Whether every paper that `i` was asked for as is an identity or bank paper, whatever kind answers
 * it: `documents.document.file` takes one only from a holder of `documents.sensitive.read`, so the
 * project's Papers offer nobody else to file it (`closedPapers()`), and neither does the queue.
 */
const askedForSensitive = sql`exists (
    select 1 from document_requests r
     where r.id = i.request_id and cardinality(r.requirement_keys) > 0
       and not exists (
         select 1 from unnest(r.requirement_keys) k(key)
          where not coalesce((select bool_and(d.accepted_kinds
                                              <@ ${list(SENSITIVE_DOCUMENT_KINDS)}::text[])
                                from document_requirements d
                               where d.entity_id = i.entity_id and d.requirement_key = k.key
                                 and d.active), false)))`;

/** Whether the reader files or rejects the paper `i`. */
const filesPaper = (reader: QueueReader): SQL =>
  reader.readsSensitive
    ? filesFor(reader)
    : sql`(not i.sensitive and ${filesFor(reader)} and not ${askedForSensitive})`;

/** The papers a customer gives (`PAPER_GIVERS`); the others are never asked of them. */
const CUSTOMERS_PAPERS = Object.entries(PAPER_GIVERS)
  .filter(([, giver]) => giver === 'customer')
  .map(([key]) => key);

/** The queue's items: a side, a kind, an id, its project and since when, and whether it is acted on. */
function itemsSql(
  reader: QueueReader,
  input: { group?: ApprovalsGroup | undefined; q?: string | undefined },
): { before: SQL; items: SQL } {
  const wanted = (group: ApprovalsGroup) => input.group === undefined || input.group === group;
  const ids = list(reader.entityIds);
  const parts: SQL[] = [];

  // The approval of the stage each project in progress stands at, not given yet.
  const gates = sql`gates as materialized (
      select g.id, g.entity_id, g.project_id, g.state, g.state_changed_at, g.submitted_at,
             g.submitted_by, a.state_changed_at as stage_since,
             (g.gate = 'feasibility' and a.sanctioned_load_kw is null) as load_missing
        from subsidy_applications a
        join subsidy_gates g on g.application_id = a.id and g.gate = a.state and g.state <> 'approved'
        join projects p on p.id = a.project_id and p.state = 'active'
       where a.entity_id = any(${ids}::smallint[])
         and a.state in (${sql.join(
           SUBSIDY_GATE_KEYS.map((key) => sql`${key}`),
           sql`, `,
         )})
         and ${wanted('approval') ? ALWAYS : NEVER}
         and ${reader.approves ? ALWAYS : writes(reader, sql`a.project_id`)}
         and ${found(input.q, sql`a.project_id`)}
    ),`;
  // The papers asked of the customer that went out, or are about to.
  const asks = sql`asks as materialized (
      select r.id, r.entity_id, r.project_id, r.step_key, r.requested_at, r.requested_on
        from document_requests r
        join projects p on p.id = r.project_id and p.state = 'active'
       where r.entity_id = any(${ids}::smallint[]) and r.closed_at is null
         and (r.send_outcome is null or r.send_outcome = 'queued')
         and ${wanted('paper') ? ALWAYS : NEVER}
         and ${writes(reader, sql`r.project_id`)} and ${found(input.q, sql`r.project_id`)}
    ),`;
  // The papers the current step of those projects still lacks, asked once for both: those the
  // customer gives, and the ones an ask leaves out.
  const missing = sql`missing as materialized (
      select m.project_id, m.step_key,
             array(select k.key from unnest(m.missing) with ordinality as k(key, n)
                    where k.key = any (${list(CUSTOMERS_PAPERS)}::text[]) order by k.n) as owed,
             array(select k.key from unnest(m.missing) with ordinality as k(key, n)
                    where k.key <> all (${list(CUSTOMERS_PAPERS)}::text[]) order by k.n) as left_out
        from app.projects_missing_documents(array(
               select g.project_id from gates g where g.state = 'pending'
               union
               select r.project_id from asks r)) m
    ),`;

  if (wanted('approval')) {
    // To send and to put right: whoever writes the project, the company's or their own, as its
    // page offers it.
    parts.push(sql`
        select 'todo', 'approval_returned', g.id, g.entity_id, g.project_id, g.state_changed_at,
               false, true
          from gates g where g.state = 'rejected' and ${writes(reader, sql`g.project_id`)}`);
    parts.push(sql`
        select 'todo', 'approval_to_send', g.id, g.entity_id, g.project_id, g.stage_since, false, true
          from gates g
         where g.state = 'pending' and not g.load_missing and ${writes(reader, sql`g.project_id`)}
           and not exists (select 1 from missing m where m.project_id = g.project_id)`);
    parts.push(sql`
        select 'waiting', 'with_authority', g.id, g.entity_id, g.project_id,
               coalesce(g.submitted_at, g.state_changed_at), g.submitted_by = ${reader.id}::uuid,
               ${reader.approves ? ALWAYS : NEVER} and g.submitted_by is distinct from ${reader.id}::uuid
          from gates g
         where g.state = 'submitted'
           and ${
             reader.writesCompany || reader.approves
               ? ALWAYS
               : sql`g.submitted_by = ${reader.id}::uuid`
           }`);
  }
  if (wanted('paper')) {
    parts.push(sql`
        select case when ${filesPaper(reader)} then 'todo' else 'waiting' end, 'paper_to_check',
               i.id, i.entity_id, i.project_id, i.created_at, false, ${filesPaper(reader)}
          from document_intakes i where ${waitingPapersSql(reader, input.q)}`);
    // The customer still owes a paper of the current step: more are missing than wait to be checked.
    parts.push(sql`
        select 'waiting', 'customer_asked', r.id, r.entity_id, r.project_id, r.requested_at, false,
               r.requested_on < (now() at time zone 'Asia/Kolkata')::date
          from asks r
          join missing m on m.project_id = r.project_id and m.step_key = r.step_key
         where cardinality(m.owed)
               > (select count(*) from document_intakes i
                   where i.project_id = r.project_id and i.state = 'masked'
                     and i.classified_at is not null)`);
  }
  if (wanted('check')) {
    parts.push(sql`
        select case when ${reader.signsOff ? ALWAYS : NEVER} and i.submitted_by <> ${reader.id}::uuid
                    then 'todo' else 'waiting' end,
               'check_to_sign', i.id, i.entity_id, i.project_id, i.submitted_at,
               i.submitted_by = ${reader.id}::uuid,
               ${reader.signsOff ? ALWAYS : NEVER} and i.submitted_by <> ${reader.id}::uuid
          from qc_inspections i
          join project_milestones m on m.id = i.milestone_id and m.state = 'open'
          join projects p on p.id = i.project_id and p.state = 'active'
         where i.state = 'submitted' and i.entity_id = any(${ids}::smallint[])
           and ${
             reader.signsOff
               ? ALWAYS
               : sql`i.submitted_by = ${reader.id}::uuid and ${writes(reader, sql`i.project_id`)}`
           }
           and ${found(input.q, sql`i.project_id`)}`);
  }
  return {
    before: sql`${searchedSql(input.q)} ${gates} ${asks} ${missing}`,
    items: sql.join(parts, sql` union all `),
  };
}

/**
 * One side's page of the queue with both sides' counts, unexecuted, so its plan can be read
 * (tests/spike/approvals-explain.ts). One row a line of the page, or one with the counts alone.
 */
export function approvalsQueueQuery(
  reader: QueueReader,
  input: {
    side: ApprovalsSide;
    group?: ApprovalsGroup | undefined;
    q?: string | undefined;
    after?: { at: string; id: string } | undefined;
    limit: number;
  },
): SQL {
  const { before, items } = itemsSql(reader, input);
  const after =
    input.after === undefined
      ? ALWAYS
      : sql`(x.since, x.id) > (${cursorTime(input.after.at)}, ${input.after.id}::uuid)`;
  return sql`
    with ${before}
    items(side, kind, id, entity_id, project_id, since, own, acts) as materialized (${items}),
    page as materialized (
      select * from items x where x.side = ${input.side} and ${after}
       order by x.since, x.id limit ${input.limit + 1}
    )
    select c.todo, c.waiting, x.kind, x.id::text as id, x.entity_id, x.project_id::text as project_id,
           ${microsecondText(sql`x.since`)} as since, x.own, x.acts, p.project_no,
           g.gate, g.rejection_reason, g.handed_in_on::text as handed_in_on,
           i.suggested_kind, i.review_reason, i.sender_is_customer, i.sensitive,
           coalesce(m.key, r.step_key) as step_key,
           coalesce(m.title, (select t.title from project_milestones t
                               where t.project_id = r.project_id and t.key = r.step_key)) as step_title,
           o.owed as papers, o.left_out,
           w.display_name as by_name
      from (select count(*) filter (where x.side = 'todo')::int as todo,
                   count(*) filter (where x.side = 'waiting')::int as waiting from items x) c
      left join page x on true
      left join projects p on p.id = x.project_id
      left join subsidy_gates g
        on g.id = x.id and x.kind in ('approval_returned', 'approval_to_send', 'with_authority')
      left join document_intakes i on i.id = x.id and x.kind = 'paper_to_check'
      left join document_requests r on r.id = x.id and x.kind = 'customer_asked'
      left join missing o on o.project_id = r.project_id and o.step_key = r.step_key
      left join qc_inspections q on q.id = x.id and x.kind = 'check_to_sign'
      left join project_milestones m on m.id = q.milestone_id
      left join principals w on w.id = coalesce(q.submitted_by, g.submitted_by)
     order by x.since, x.id`;
}

interface QueueRow {
  todo: number;
  waiting: number;
  kind: ApprovalsRowDto['kind'] | null;
  id: string;
  entity_id: number;
  project_id: string;
  since: string;
  own: boolean;
  acts: boolean;
  project_no: string;
  gate: string | null;
  rejection_reason: string | null;
  handed_in_on: string | null;
  suggested_kind: string | null;
  review_reason: string | null;
  sender_is_customer: boolean | null;
  sensitive: boolean | null;
  step_key: string | null;
  step_title: string | null;
  papers: string[] | null;
  left_out: string[] | null;
  by_name: string | null;
}

/** What a kind's row says beside what every row does. */
function detailsOf(row: QueueRow) {
  const act = (action: string) => (row.acts ? action : null);
  switch (row.kind) {
    case 'approval_returned':
      return { action: 'put_right', gate: row.gate, reason: row.rejection_reason };
    case 'approval_to_send':
      return { action: 'send', gate: row.gate };
    case 'with_authority':
      return {
        action: act('record_answer'),
        gate: row.gate,
        own: row.own,
        by: row.by_name,
        handedInOn: row.handed_in_on,
      };
    case 'paper_to_check':
      return {
        action: act('file_papers'),
        suggestedKind: row.suggested_kind,
        reviewReason: row.review_reason,
        senderIsCustomer: row.sender_is_customer,
        sensitive: row.sensitive,
      };
    case 'check_to_sign':
      return {
        action: act('sign_off'),
        stepKey: row.step_key,
        stepTitle: row.step_title,
        own: row.own,
        by: row.by_name,
      };
    case 'customer_asked':
      return {
        action: act('ask'),
        stepKey: row.step_key,
        stepTitle: row.step_title,
        papers: row.papers,
        leftOut: row.left_out,
      };
    case null:
      return {};
  }
}

const PlaceSchema = z.object({ at: CursorTimeSchema, id: z.uuid() });

/**
 * A page of one tab of Papers and approvals, the longest waiting first, with both tabs' counts
 * under the same filters.
 */
export async function readApprovalsQueue(
  ctx: QueueContext,
  rawInput: unknown,
): Promise<ApprovalsQueueDto> {
  const input = parseQueryInput(ApprovalsQueueInput, rawInput, 'projects.approvals');
  const reader = await approvalsReader(ctx, input.entityId);
  const rows = (await ctx.tx.execute(
    approvalsQueueQuery(reader, {
      side: input.side,
      group: input.group,
      q: input.q,
      after: input.cursor === undefined ? undefined : decodeCursor(PlaceSchema, input.cursor),
      limit: input.limit,
    }),
  )) as unknown as QueueRow[];
  const lines = rows.filter((r) => r.kind !== null);
  const page = lines.slice(0, input.limit);
  const last = page.at(-1);
  const customers = await customersOf(ctx, [...new Set(page.map((r) => r.project_id))]);
  return ApprovalsQueueDto.parse({
    rows: page.map((r) => ({
      id: r.id,
      entityId: r.entity_id,
      projectId: r.project_id,
      projectNo: r.project_no,
      customerName: customers.get(r.project_id)?.accountName ?? null,
      village: customers.get(r.project_id)?.village ?? null,
      since: new Date(r.since).toISOString(),
      kind: r.kind,
      ...detailsOf(r),
    })),
    nextCursor:
      lines.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.since, id: last.id })
        : null,
    counts: { todo: rows[0]?.todo ?? 0, waiting: rows[0]?.waiting ?? 0 },
  });
}

/** A paper waiting, what its project still needs, and the paper after it. Its plan can be read. */
export function paperToCheckQuery(
  reader: QueueReader,
  input: { intakeId: string; entityId: number; q?: string | undefined },
): SQL {
  return sql`
    with ${searchedSql(input.q)}
    this as materialized (
      select i.*, ${filesPaper(reader)} as may_file, ${filesFor(reader)} as files_for from document_intakes i
       where i.id = ${input.intakeId}::uuid and i.entity_id = ${input.entityId}::smallint
         and i.state = 'masked' and i.classified_at is not null
         and ${writes(reader, sql`i.project_id`)}
    ),
    todo as materialized (
      select i.id, i.entity_id, i.created_at from document_intakes i
       where ${waitingPapersSql(reader, input.q)} and ${filesPaper(reader)}
    )
    select i.id::text as id, i.entity_id, i.project_id::text as project_id, p.project_no,
           i.created_at, i.suggested_kind, i.confidence, i.review_reason, i.sender_is_customer,
           i.sensitive, i.may_file, i.files_for, r.step_key, r.requirement_keys,
           coalesce((select m.missing from app.projects_missing_documents(array[i.project_id]) m),
                    '{}') as needed,
           coalesce((select json_agg(json_build_object('requirementKey', a.requirement_key,
                                                       'kinds', a.kinds) order by a.requirement_key)
                       from (select d.requirement_key, array_agg(distinct k.kind order by k.kind) as kinds
                               from document_requirements d
                              cross join lateral unnest(d.accepted_kinds) k(kind)
                              where d.entity_id = i.entity_id and d.active
                              group by d.requirement_key) a), '[]') as accepts,
           (select count(*)::int from todo) as left_to_check,
           (select json_build_object('intakeId', n.id, 'entityId', n.entity_id) from todo n
             where n.id <> i.id
             -- The one that came after this, else the oldest of the others.
             order by (n.created_at, n.id) <= (i.created_at, i.id), n.created_at, n.id
             limit 1) as next
      from this i
      join projects p on p.id = i.project_id
      join document_requests r on r.id = i.request_id`;
}

/**
 * One paper for the page that shows it beside its form, with the paper to open after it. Not found
 * once it is filed or rejected, or when the reader does not write its project.
 */
export async function readPaperToCheck(
  ctx: QueueContext,
  rawInput: unknown,
): Promise<PaperToCheckDto> {
  const input = parseQueryInput(PaperToCheckInput, rawInput, 'projects.approvals.paper');
  companies(ctx, input.entityId);
  const reader = await approvalsReader(ctx, input.companyOnly ? input.entityId : undefined);
  const [row] = (await ctx.tx.execute(paperToCheckQuery(reader, input))) as unknown as {
    id: string;
    entity_id: number;
    project_id: string;
    project_no: string;
    created_at: Date | string;
    suggested_kind: string | null;
    confidence: string | null;
    review_reason: string | null;
    sender_is_customer: boolean;
    sensitive: boolean;
    may_file: boolean;
    files_for: boolean;
    step_key: string;
    requirement_keys: string[];
    needed: string[];
    accepts: { requirementKey: string; kinds: string[] }[];
    left_to_check: number;
    next: { intakeId: string; entityId: number } | null;
  }[];
  if (row === undefined) {
    throw new DomainError('not_found', `document intake ${input.intakeId} is not waiting`, {
      reason: 'document_intake_missing',
    });
  }
  const customer = (await customersOf(ctx, [row.project_id])).get(row.project_id);
  const places = new Set([...row.requirement_keys, ...row.needed]);
  return PaperToCheckDto.parse({
    intakeId: row.id,
    entityId: row.entity_id,
    projectId: row.project_id,
    projectNo: row.project_no,
    customerName: customer?.accountName ?? null,
    village: customer?.village ?? null,
    receivedAt: new Date(row.created_at).toISOString(),
    suggestedKind: row.suggested_kind,
    confidence: row.confidence === null ? null : Number(row.confidence),
    reviewReason: row.review_reason,
    senderIsCustomer: row.sender_is_customer,
    sensitive: row.sensitive,
    stepKey: row.step_key,
    askedFor: row.requirement_keys,
    needed: row.needed,
    accepts: row.accepts.filter((a) => places.has(a.requirementKey)),
    mayFile: row.may_file,
    mayFileSensitive: row.files_for && reader.readsSensitive,
    next: row.next,
    left: row.left_to_check,
  });
}
