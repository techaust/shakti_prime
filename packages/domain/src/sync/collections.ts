import {
  SITE_EDIT_FIELDS,
  SyncAttendanceSiteRecord,
  SyncExpenseClaimRecord,
  SyncMilestoneRecord,
  SyncProjectRecord,
  SyncReferenceRecord,
  SyncSiteRecord,
  type BuiltSyncCollection,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { asc, inArray, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import type { AnyCommand } from '../command/define-command';
import { upsertSite } from '../commands/crm/customer';
import {
  createExpenseClaim,
  submitExpenseClaim,
  updateExpenseClaim,
} from '../commands/finance/expenses';
import { checkIn } from '../commands/hr/attendance';
import { completeMilestone } from '../commands/projects/move-project';
import type { ConflictRule } from './conflicts';
import { isoText, memberProjects } from './source';

/**
 * The field app's collections (docs/03-roadmap-appendix/phase4.md §7.4, ADR 0012): what the phone
 * keeps offline and which commands it may push for it. Each entry names
 * - its record (the strict DTO a pull's upsert and a conflict's server record carry);
 * - its scope rule, in words and as its source (`source.ts`): the rows of the person's working set,
 *   read under the person's own row security;
 * - its conflict rule (`conflicts.ts`);
 * - the commands the app may push for it, each run through `executeCommand()` as the person.
 *
 * F2 registers `reference`, `projects`, `project_milestones` and `customer_sites`; F4
 * `attendance_sites` and `expense_claims`. A later slice
 * adds its collection with one entry here and its record in `@shakti/contracts`
 * (`sync-records.ts`). The order is the pull's: reference data first, then each record after the
 * one it hangs from. A `code` names the collection in the cursor; a new shape of the record takes
 * a new code, so every phone reads that collection again from its start.
 */

/** A raw row of a source, as the driver answers it, keyed by column name. */
export type SourceRow = Record<string, unknown>;

/**
 * An edit that merges field by field (rule `fields`), decided by the command itself under the
 * record's lock (`crm.site.upsert`'s `editedAt`): the push passes on the times of the fields the
 * person changed, as the phone names them, and reads from the answer the fields the server kept.
 */
export interface FieldMerge {
  dated(input: Readonly<Record<string, unknown>>): Record<string, unknown>;
  newerOnServer(output: unknown): readonly string[];
}

export interface SyncCommandSpec {
  command: AnyCommand;
  merge?: FieldMerge;
}

export interface SyncCollectionSpec {
  collection: BuiltSyncCollection;
  /** Two letters and a version: the collection's name in the cursor. */
  code: string;
  record: z.ZodType;
  /** The scope rule in words, for the documents and the review. */
  scope: string;
  source: () => SQL;
  /** The records of a page's rows, in the rows' order. */
  toRecords: (tx: RequestTx, rows: readonly SourceRow[]) => Promise<unknown[]>;
  conflict: ConflictRule;
  commands: readonly SyncCommandSpec[];
}

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null =>
  typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) : null;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

// ---- reference --------------------------------------------------------------------------------

const reference: SyncCollectionSpec = {
  collection: 'reference',
  code: 'rf1',
  record: SyncReferenceRecord,
  scope:
    'The companies of the request, each with the segments of its active pipelines, and every active stocked item of the catalogue.',
  source: () => sql`
    select ('00000000-0000-7000-8000-' || pg_catalog.lpad(pg_catalog.to_hex(e.id::int), 12, '0'))::uuid as id,
           e.created_at as since,
           greatest(e.updated_at,
                    (select max(pl.updated_at) from public.pipelines pl
                      where pl.entity_id is null or pl.entity_id = e.id)) as changed_at,
           'company'::text as kind, e.id::int as entity_id, e.code, e.brand_name,
           (select coalesce(pg_catalog.jsonb_agg(distinct pl.segment), '[]'::jsonb)
              from public.pipelines pl
             where (pl.entity_id is null or pl.entity_id = e.id)
               and pl.is_active and pl.archived_at is null) as segments,
           null::text as sku, null::text as name, null::text as category, null::text as unit,
           null::boolean as is_serial_tracked, null::text as barcode, null::text as serial_pattern
      from public.entities e
     where e.archived_at is null
    union all
    select i.id, i.created_at, i.updated_at, 'item', null, null, null, null,
           i.sku, i.name, i.category, i.unit, i.is_serial_tracked, i.barcode, i.serial_pattern
      from public.items i
     where i.is_active and i.is_stocked and i.archived_at is null`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) =>
        r.kind === 'company'
          ? {
              kind: 'company',
              entityId: r.entity_id,
              code: r.code,
              brandName: r.brand_name,
              segments: strings(r.segments).sort(),
            }
          : {
              kind: 'item',
              sku: r.sku,
              name: r.name,
              category: r.category,
              unit: r.unit,
              isSerialTracked: r.is_serial_tracked,
              barcode: text(r.barcode),
              serialPattern: text(r.serial_pattern),
            },
      ),
    ),
  conflict: 'none',
  commands: [],
};

// ---- projects ---------------------------------------------------------------------------------

/** The customer and village of the projects (`app.project_customers()`, J1), and who is on them. */
async function projectFacts(tx: RequestTx, ids: readonly string[]) {
  if (ids.length === 0) return { customers: new Map(), people: new Map<string, string[]>() };
  const customers = (await tx.execute(
    sql`select project_id, account_name, village
          from app.project_customers(${`{${ids.join(',')}}`}::uuid[])`,
  )) as unknown as { project_id: string; account_name: string; village: string | null }[];
  const a = schema.projectAssignments;
  const assigned = await tx
    .select({ projectId: a.projectId, personId: a.personId })
    .from(a)
    .where(inArray(a.projectId, [...ids]));
  const people = new Map<string, string[]>();
  for (const row of assigned) {
    people.set(row.projectId, [...(people.get(row.projectId) ?? []), row.personId]);
  }
  return {
    customers: new Map(customers.map((c) => [c.project_id, c])),
    people,
  };
}

const projects: SyncCollectionSpec = {
  collection: 'projects',
  code: 'pr1',
  record: SyncProjectRecord,
  scope:
    'The projects the person runs or is on, live or finished within the named window, under projects_read.',
  source: () => sql`
    select p.id, p.created_at as since, p.updated_at as changed_at, p.entity_id::int as entity_id,
           p.project_no, p.sales_order_id, p.account_id, p.site_id, p.segment, p.scheme, p.flow,
           p.state, ${isoText(sql`p.state_changed_at`)} as state_changed_at, p.owner_id,
           p.hold_reason, p.cancel_reason
      from (${memberProjects()}) p`,
  async toRecords(tx, rows) {
    const facts = await projectFacts(
      tx,
      rows.map((r) => String(r.id)),
    );
    return rows.map((r) => {
      const customer = facts.customers.get(String(r.id)) as
        { account_name: string; village: string | null } | undefined;
      return {
        entityId: r.entity_id,
        projectNo: r.project_no,
        salesOrderId: r.sales_order_id,
        accountId: r.account_id,
        customerName: customer?.account_name ?? null,
        village: customer?.village ?? null,
        siteId: text(r.site_id),
        segment: r.segment,
        scheme: r.scheme,
        flow: r.flow,
        state: r.state,
        stateChangedAt: r.state_changed_at,
        ownerId: text(r.owner_id),
        holdReason: text(r.hold_reason),
        cancelReason: text(r.cancel_reason),
        assigneeIds: (facts.people.get(String(r.id)) ?? []).sort(),
      };
    });
  },
  conflict: 'state',
  commands: [],
};

// ---- project_milestones -----------------------------------------------------------------------

const projectMilestones: SyncCollectionSpec = {
  collection: 'project_milestones',
  code: 'pm1',
  record: SyncMilestoneRecord,
  scope:
    'The steps of the projects in the working set; a step changes with its project, which every step command writes.',
  source: () => sql`
    select m.id, m.created_at as since,
           greatest(m.created_at, m.done_at, p.updated_at) as changed_at,
           m.entity_id::int as entity_id, m.project_id, m.position::int as position, m.key, m.title,
           m.state, m.skip_reason, m.requires, ${isoText(sql`m.done_at`)} as done_at, m.done_by
      from public.project_milestones m
      join (${memberProjects()}) p on p.id = m.project_id`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        projectId: r.project_id,
        position: r.position,
        key: r.key,
        title: text(r.title),
        state: r.state,
        skipReason: text(r.skip_reason),
        requires: strings(r.requires),
        doneAt: text(r.done_at),
        doneBy: text(r.done_by),
      })),
    ),
  conflict: 'state',
  commands: [{ command: completeMilestone }],
};

// ---- customer_sites ---------------------------------------------------------------------------

/**
 * `crm.site.upsert` from the phone. The phone names in `editedAt` each field the person changed,
 * with when; only those are dated, so a field the edit carries unchanged (the required `type`, the
 * phone's copy of the rest) is left as the server holds it, neither applied nor reported. An edit
 * of a site naming no field it carries is refused (`site_edit_no_fields`), so no edit is answered
 * as made while changing nothing. The command takes a time after its own as its own
 * (`fieldsNewerOnServer`), so a phone clock running ahead never wins an office edit made since.
 */
const siteMerge: FieldMerge = {
  dated(input) {
    const named = input.editedAt;
    const times =
      typeof named === 'object' && named !== null ? (named as Record<string, unknown>) : {};
    const editedAt = Object.fromEntries(
      SITE_EDIT_FIELDS.filter(
        (field) => input[field] !== undefined && times[field] !== undefined,
      ).map((field) => [field, times[field]]),
    );
    return { ...input, editedAt };
  },
  newerOnServer(output) {
    const kept = (output as { newerOnServer?: unknown } | null)?.newerOnServer;
    return Array.isArray(kept) ? kept.filter((f): f is string => typeof f === 'string') : [];
  },
};

const customerSites: SyncCollectionSpec = {
  collection: 'customer_sites',
  code: 'cs1',
  record: SyncSiteRecord,
  scope:
    'The sites of the projects in the working set, through app.sync_project_sites(): the place, never an address line or a phone number.',
  source: () => sql`
    select s.id, greatest(s.created_at, min(s.project_created_at)) as since,
           greatest(s.updated_at, max(s.project_created_at)) as changed_at,
           s.account_id, s.type, s.village, s.tehsil, s.district, s.pin, s.state_code,
           s.lat::float8 as lat, s.lng::float8 as lng, s.archived_at is not null as archived
      from app.sync_project_sites(array(select p.id from (${memberProjects()}) p)) s
     group by s.id, s.account_id, s.type, s.village, s.tehsil, s.district, s.pin, s.state_code,
              s.lat, s.lng, s.archived_at, s.created_at, s.updated_at`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        accountId: r.account_id,
        type: r.type,
        village: text(r.village),
        tehsil: text(r.tehsil),
        district: text(r.district),
        pin: text(r.pin),
        stateCode: text(r.state_code),
        lat: num(r.lat),
        lng: num(r.lng),
        archived: r.archived === true,
      })),
    ),
  conflict: 'fields',
  commands: [{ command: upsertSite, merge: siteMerge }],
};

// ---- attendance_sites (F4) --------------------------------------------------------------------

/**
 * The offices and hubs of the request's companies, archived ones marked, so the app measures a
 * check-in offline. A check-in (`hr.attendance.check_in`) is pushed here: once recorded it is the
 * server's, and a refusal goes to the Conflicts screen (rule `state`). The app keeps its own
 * check-ins; none is pulled back.
 */
const attendanceSites: SyncCollectionSpec = {
  collection: 'attendance_sites',
  code: 'as1',
  record: SyncAttendanceSiteRecord,
  scope:
    'The offices and hubs of the companies of the request, archived ones marked, under attendance_sites_read.',
  source: () => sql`
    select s.id, s.created_at as since, s.updated_at as changed_at, s.entity_id::int as entity_id,
           s.name, s.kind, s.lat::float8 as lat, s.lng::float8 as lng, s.radius_m::int as radius_m,
           s.archived_at is not null as archived
      from public.attendance_sites s`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        name: r.name,
        kind: r.kind,
        lat: num(r.lat),
        lng: num(r.lng),
        radiusM: r.radius_m,
        archived: r.archived === true,
      })),
    ),
  conflict: 'state',
  commands: [{ command: checkIn }],
};

// ---- expense_claims (F4) ----------------------------------------------------------------------

/**
 * The person's own claims, each with its lines: every draft, and the rest made within
 * `syncCursorDays`. A submitted claim is the server's (rule `state`): a change or a second submit
 * the claim's state no longer allows is `state_changed`, with the claim as it stands.
 */
const expenseClaims: SyncCollectionSpec = {
  collection: 'expense_claims',
  code: 'ec1',
  record: SyncExpenseClaimRecord,
  scope:
    "The person's own expense claims with their lines, every draft and the rest made within the cursor's days, under expense_claims_read.",
  source: () => sql`
    select c.id, c.created_at as since, c.updated_at as changed_at, c.entity_id::int as entity_id,
           c.state, c.total::text as total, ${isoText(sql`c.submitted_at`)} as submitted_at,
           ${isoText(sql`c.created_at`)} as created_at
      from public.expense_claims c
      join public.employees e on e.id = c.employee_id and e.entity_id = c.entity_id
     where e.user_id = (select app.user_id())
       and (c.state = 'draft'
            or c.created_at >= pg_catalog.now()
                 - ${WORKSHOP_DEFAULTS.field.syncCursorDays} * interval '1 day')`,
  async toRecords(tx, rows) {
    const ids = rows.map((r) => String(r.id));
    const l = schema.expenseLines;
    const lines =
      ids.length === 0
        ? []
        : await tx
            .select()
            .from(l)
            .where(inArray(l.claimId, ids))
            .orderBy(asc(l.spentOn), asc(l.id));
    const byClaim = new Map<string, typeof lines>();
    for (const line of lines)
      byClaim.set(line.claimId, [...(byClaim.get(line.claimId) ?? []), line]);
    return rows.map((r) => ({
      entityId: r.entity_id,
      state: r.state,
      total: r.total,
      submittedAt: text(r.submitted_at),
      createdAt: r.created_at,
      lines: (byClaim.get(String(r.id)) ?? []).map((line) => ({
        id: line.id,
        category: line.category,
        spentOn: line.spentOn,
        amount: line.amount,
        description: line.description,
        receiptFileId: line.receiptFileId,
        projectId: line.projectId,
        overLimit: line.overLimit,
      })),
    }));
  },
  conflict: 'state',
  commands: [
    { command: createExpenseClaim },
    { command: updateExpenseClaim },
    { command: submitExpenseClaim },
  ],
};

/** The collections built, in the pull's order. */
export const SYNC_REGISTRY: readonly SyncCollectionSpec[] = Object.freeze([
  reference,
  projects,
  projectMilestones,
  customerSites,
  // F4 attendance and expense capture.
  attendanceSites,
  expenseClaims,
]);

/** The collection and spec of a command the app may push, by the command's name. */
export function pushableCommand(
  name: string,
): { collection: SyncCollectionSpec; spec: SyncCommandSpec } | undefined {
  for (const collection of SYNC_REGISTRY) {
    const spec = collection.commands.find((c) => c.command.name === name);
    if (spec !== undefined) return { collection, spec };
  }
  return undefined;
}
