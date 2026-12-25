import {
  SITE_EDIT_FIELDS,
  SURVEY_EDIT_FIELDS,
  SyncAttendanceEventRecord,
  SyncAttendanceSiteRecord,
  SyncChecklistRecord,
  SyncExpenseClaimRecord,
  SyncMaterialIssueRecord,
  SyncMilestoneRecord,
  SyncProjectRecord,
  SyncQcInspectionRecord,
  SyncReferenceRecord,
  SyncScheduleSlotRecord,
  SyncSiteRecord,
  SyncSurveyPhotoRecord,
  SyncSurveyRecord,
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
import { arriveDispatch } from '../commands/inventory/dispatch-arrive';
import { signHandover } from '../commands/projects/handover-sign';
import { completeMilestone } from '../commands/projects/move-project';
import { submitQc } from '../commands/projects/qc-inspections';
import { doneSlot } from '../commands/projects/schedule-slots';
import { saveSurvey, submitSurvey } from '../commands/projects/survey';
import { addSurveyPhoto, removeSurveyPhoto } from '../commands/projects/survey-photos';
import { materialIssueOf, type JobDispatchRow } from '../queries/inventory/job-dispatches';
import { fieldStamps, type ConflictRule } from './conflicts';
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
 * `attendance_sites`, `attendance_events` and `expense_claims`; F3 `schedule_slots`, `checklists`,
 * `qc_inspections`, `surveys`, `survey_photos` and `material_issues`. A later slice adds its
 * collection with one entry here and its record in `@shakti/contracts` (`sync-records.ts`). The order is the pull's: reference data first, then each record after the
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
  /**
   * F3: the rule this command follows when it is not its collection's (`projects.survey.submit`
   * is a transition, `state`, in the `surveys` collection, whose edits merge by `fields`).
   */
  conflict?: ConflictRule;
  /**
   * F3: the command's own `conflict` refusals that say something other than its record moving on
   * (a newer checklist published, the job put on hold). Each is answered as a refusal with its
   * reason, which the phone names in a sentence of its own, never as `state_changed`: the record
   * the phone holds would show nothing to compare (a quality check is sent under its step's id).
   */
  refusals?: readonly string[];
  /**
   * The field this command replaces whole or sends as it stands, and when it may still be: refused because the office's is
   * no longer the one the person began from, the command is answered `field_newer_on_server` with
   * the record as it stands, so the phone shows the two side by side.
   */
  replaces?: { field: string; while: (record: Readonly<Record<string, unknown>>) => boolean };
}

/** F3: the survey's commands refused because its job is on hold or closed. */
const SURVEY_REFUSALS = ['survey_project_not_active'] as const;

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

/** The names of these people, looked up once for a page; every signed-in person may read a name. */
async function namesOf(
  tx: RequestTx,
  ids: readonly (string | null)[],
): Promise<ReadonlyMap<string, string>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const p = schema.principals;
  const rows = await tx
    .select({ id: p.id, name: p.displayName })
    .from(p)
    .where(inArray(p.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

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
  if (ids.length === 0) {
    return {
      customers: new Map(),
      people: new Map<string, string[]>(),
      contacts: new Map<string, { phone_last4: string | null; manager_name: string | null }>(),
    };
  }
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
  // F3: the customer's main phone as its last four digits and the Project Manager's name.
  const contacts = (await tx.execute(
    sql`select project_id, phone_last4, manager_name
          from app.project_contacts(${`{${ids.join(',')}}`}::uuid[])`,
  )) as unknown as {
    project_id: string;
    phone_last4: string | null;
    manager_name: string | null;
  }[];
  return {
    customers: new Map(customers.map((c) => [c.project_id, c])),
    people,
    contacts: new Map(contacts.map((c) => [c.project_id, c])),
  };
}

const projects: SyncCollectionSpec = {
  collection: 'projects',
  // F3: the record carries the customer's phone's last four digits and the manager's name.
  code: 'pr2',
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
        customerPhoneLast4: facts.contacts.get(String(r.id))?.phone_last4 ?? null,
        managerName: facts.contacts.get(String(r.id))?.manager_name ?? null,
      };
    });
  },
  conflict: 'state',
  commands: [],
};

// ---- project_milestones -----------------------------------------------------------------------

const projectMilestones: SyncCollectionSpec = {
  collection: 'project_milestones',
  // `pm2`: the record names who marked the step done.
  code: 'pm2',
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
  async toRecords(tx, rows) {
    const names = await namesOf(
      tx,
      rows.map((r) => text(r.done_by)),
    );
    return rows.map((r) => ({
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
      doneByName: names.get(String(r.done_by)) ?? null,
    }));
  },
  conflict: 'state',
  // F3: the customer's signature at handover is pushed with the steps.
  commands: [
    { command: completeMilestone },
    {
      command: signHandover,
      refusals: ['signature_project_not_active', 'signature_no_handover_step'],
    },
  ],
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
    'The sites of the projects in the working set, through app.sync_project_sites(), for a holder of projects.read: the place, never an address line or a phone number.',
  source: () => sql`
    select s.id, greatest(s.created_at, min(s.project_created_at)) as since,
           greatest(s.updated_at, max(s.project_created_at)) as changed_at,
           s.account_id, s.type, s.village, s.tehsil, s.district, s.pin, s.state_code,
           s.lat::float8 as lat, s.lng::float8 as lng, s.archived_at is not null as archived
      from (select 1 where (select app.has_perm('projects.read:own'))) allowed
     cross join lateral app.sync_project_sites(array(select p.id from (${memberProjects()}) p)) s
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
 * server's, and a refusal goes to the Conflicts screen (rule `state`). Those recorded come back
 * in `attendance_events`.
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
  // Each a refusal with its own words: the check-in is no record the phone ever held, so "no longer
  // on your list" would say nothing of it.
  commands: [
    {
      command: checkIn,
      refusals: [
        'attendance_visit_missing',
        'attendance_not_checked_in',
        'attendance_selfie_missing',
      ],
    },
  ],
};

// ---- attendance_events ------------------------------------------------------------------------

/** How many days before today, in India, the person's check-ins stay on the phone. */
const CHECK_IN_DAYS_BACK = 1;

/**
 * The person's own check-ins of today and yesterday (India's days), so the phone says since when
 * and where they are in. Their own by the employee record that names them, whatever their role
 * reads besides: HR and an Executive may read a company's check-ins, and get only their own here.
 * Never the photo, the coordinates or the distance. A check-in is never changed; it joins the set
 * when the office records it, however late, and the first round after midnight that finds one gone
 * is a full one, as for a visit that leaves the days.
 */
const attendanceEvents: SyncCollectionSpec = {
  collection: 'attendance_events',
  code: 'ae1',
  record: SyncAttendanceEventRecord,
  scope:
    "The person's own check-ins of today and yesterday, by their own employee record, under attendance_events_read.",
  source: () => sql`
    select ev.id, ev.created_at as since, ev.created_at as changed_at,
           ev.entity_id::int as entity_id, ev.type, ${isoText(sql`ev.occurred_at`)} as occurred_iso,
           ev.attendance_site_id, ev.project_id, ev.customer_site_id
      from public.employees e
      join public.attendance_events ev on ev.employee_id = e.id and ev.entity_id = e.entity_id
     where e.user_id = (select app.user_id())
       and ev.occurred_at >= ((pg_catalog.now() at time zone 'Asia/Kolkata')::date
                              - ${CHECK_IN_DAYS_BACK}::int)::timestamp at time zone 'Asia/Kolkata'`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        type: r.type,
        occurredAt: r.occurred_iso,
        attendanceSiteId: text(r.attendance_site_id),
        projectId: text(r.project_id),
        siteId: text(r.customer_site_id),
      })),
    ),
  conflict: 'none',
  commands: [],
};

// ---- expense_claims (F4) ----------------------------------------------------------------------

/** A claim's spends are changed whole, while it is a draft. */
const CLAIM_SPENDS = {
  field: 'lines',
  while: (claim: Readonly<Record<string, unknown>>) => claim.state === 'draft',
};

/**
 * The person's own claims, each with its lines: every draft, and the rest made within
 * `syncCursorDays`. A submitted claim is the server's (rule `state`): a change or a second submit
 * the claim's state no longer allows is `state_changed`, with the claim as it stands. A draft
 * changed since the person began their change (on the website, or on another phone) is
 * `field_newer_on_server` for its spends, whole.
 */
const expenseClaims: SyncCollectionSpec = {
  collection: 'expense_claims',
  // `ec2`: the record says why a claim was turned down.
  code: 'ec2',
  record: SyncExpenseClaimRecord,
  scope:
    "The person's own expense claims with their lines, every draft and the rest made within the cursor's days, under expense_claims_read.",
  source: () => sql`
    select c.id, c.created_at as since, c.updated_at as changed_at, c.entity_id::int as entity_id,
           c.state, c.total::text as total, ${isoText(sql`c.submitted_at`)} as submitted_at,
           c.rejection_reason, ${isoText(sql`c.created_at`)} as created_at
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
      rejectionReason: text(r.rejection_reason),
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
    { command: createExpenseClaim, replaces: CLAIM_SPENDS },
    { command: updateExpenseClaim, replaces: CLAIM_SPENDS },
    { command: submitExpenseClaim, replaces: CLAIM_SPENDS },
  ],
};

// ---- F3 field jobs in the app -----------------------------------------------------------------

/** A timestamp as the records carry it, from a value read out of JSON. */
const instant = (v: unknown): string | null =>
  typeof v === 'string' || v instanceof Date ? new Date(v).toISOString() : null;

/**
 * The person's own visits, booked or done: their engineer's or their crew's, from the end of the
 * visit at most `finishedProjectDays` back to its start at most `visitDaysAhead` ahead. A
 * colleague's visit to a project they share never reaches the phone, which shows every visit it
 * holds as the person's own; `schedule_slots_read` would let them read it. A proposed visit is
 * not a booking (PRJ-04) and a cancelled one is gone, so neither reaches the phone. A visit joins
 * the set when it is confirmed or comes within the days ahead, whichever is later (its `since`);
 * one leaving it makes the next round a full one, as a finished project does. The person on it
 * marks it done (`projects.slot.done`, rule `state`). The person's own visits are found first, by
 * their indexes (engineer, crew), so the policy's `own` predicate runs for those rows only.
 */
const scheduleSlots: SyncCollectionSpec = {
  collection: 'schedule_slots',
  // `ss2`: a visit may name a subsidy stage in place of a step.
  code: 'ss2',
  record: SyncScheduleSlotRecord,
  scope:
    "The person's own confirmed and done visits (their engineer's or their crew's) within the named days back and ahead, under schedule_slots_read.",
  source: () => sql`
    select s.id,
           greatest(s.created_at, s.confirmed_at,
                    s.starts_at - ${WORKSHOP_DEFAULTS.field.visitDaysAhead} * interval '1 day') as since,
           greatest(s.updated_at, s.confirmed_at,
                    s.starts_at - ${WORKSHOP_DEFAULTS.field.visitDaysAhead} * interval '1 day') as changed_at,
           s.entity_id::int as entity_id, s.project_id, s.milestone_id, s.subsidy_stage,
           s.engineer_id, s.crew_id,
           ${isoText(sql`s.starts_at`)} as starts_at, ${isoText(sql`s.ends_at`)} as ends_at,
           s.travel_min::int as travel_min, s.state, ${isoText(sql`s.done_at`)} as done_at
      from public.schedule_slots s
     where s.state in ('confirmed', 'done')
       and s.ends_at >= pg_catalog.now()
                          - ${WORKSHOP_DEFAULTS.field.finishedProjectDays} * interval '1 day'
       and s.starts_at <= pg_catalog.now()
                          + ${WORKSHOP_DEFAULTS.field.visitDaysAhead} * interval '1 day'
       and s.id in (select x.id from public.schedule_slots x
                     where x.engineer_id = (select app.user_id())
                    union all
                    select x.id from public.schedule_slots x
                     where x.crew_id in (select cm.crew_id from public.crew_members cm
                                          where cm.person_id = (select app.user_id())))`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        projectId: r.project_id,
        milestoneId: text(r.milestone_id),
        subsidyStage: text(r.subsidy_stage),
        engineerId: text(r.engineer_id),
        crewId: text(r.crew_id),
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        travelMin: typeof r.travel_min === 'number' ? r.travel_min : null,
        state: r.state,
        doneAt: text(r.done_at),
      })),
    ),
  conflict: 'state',
  commands: [{ command: doneSlot }],
};

/**
 * The newest checklist of each company, segment and step of the projects in the working set
 * (J6's `checklists_read`), under one record id per company, segment and step (a UUIDv7 with a
 * zero time, as a company's reference record has), so a new version replaces the old one on the
 * phone rather than leaving the set. The phone pushes nothing here: a quality check is pushed under
 * `qc_inspections`.
 */
const checklists: SyncCollectionSpec = {
  collection: 'checklists',
  code: 'cl1',
  record: SyncChecklistRecord,
  scope:
    "The newest checklist of each company, segment and step of the working set's projects, under checklists_read.",
  source: () => sql`
    select ('00000000-0000-7' || pg_catalog.substr(x.h, 1, 3) || '-8' || pg_catalog.substr(x.h, 4, 3)
              || '-' || pg_catalog.substr(x.h, 7, 12))::uuid as id,
           greatest(x.published_at, x.joined) as since,
           greatest(x.published_at, x.joined) as changed_at,
           x.checklist_id, x.entity_id::int as entity_id, x.segment, x.step_key,
           x.version::int as version, x.items_json
      from (select c.id as checklist_id, c.entity_id, c.segment, c.step_key, c.version, c.items_json,
                   c.published_at, w.joined,
                   pg_catalog.md5('checklist:' || c.entity_id::text || ':' || c.segment || ':'
                                  || c.step_key) as h
              from (select distinct on (c.entity_id, c.segment, c.step_key) c.*
                      from public.checklists c
                     order by c.entity_id, c.segment, c.step_key, c.version desc) c
              join (select p.entity_id, p.segment, m.key, min(p.created_at) as joined
                      from (${memberProjects()}) p
                      join public.project_milestones m on m.project_id = p.id
                     group by p.entity_id, p.segment, m.key) w
                on w.entity_id = c.entity_id and w.segment = c.segment and w.key = c.step_key) x`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        checklistId: r.checklist_id,
        entityId: r.entity_id,
        segment: r.segment,
        stepKey: r.step_key,
        version: r.version,
        items: Array.isArray(r.items_json) ? r.items_json : [],
      })),
    ),
  conflict: 'none',
  commands: [],
};

/**
 * The quality checks of the projects in the working set (J6's `qc_inspections_read`), with their
 * answers and photo ids, their state and a turn-down's reason. The phone pushes
 * `projects.qc.submit` as J6 built it (rule `state`: a newer checklist answers
 * `qc_checklist_changed`, a step done or a check already waiting a change of state).
 */
const qcInspections: SyncCollectionSpec = {
  collection: 'qc_inspections',
  code: 'qc1',
  record: SyncQcInspectionRecord,
  scope: "The quality checks of the working set's projects, under qc_inspections_read.",
  source: () => sql`
    select q.id, q.created_at as since, q.updated_at as changed_at, q.entity_id::int as entity_id,
           q.project_id, q.milestone_id, q.checklist_id, q.state, q.answers_json,
           ${isoText(sql`q.submitted_at`)} as submitted_at, q.submitted_by,
           ${isoText(sql`q.decided_at`)} as decided_at, q.reject_reason
      from public.qc_inspections q
      join (${memberProjects()}) p on p.id = q.project_id`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        projectId: r.project_id,
        milestoneId: r.milestone_id,
        checklistId: r.checklist_id,
        state: r.state,
        answers: Array.isArray(r.answers_json) ? r.answers_json : [],
        submittedAt: r.submitted_at,
        submittedBy: r.submitted_by,
        decidedAt: text(r.decided_at),
        rejectReason: text(r.reject_reason),
      })),
    ),
  conflict: 'state',
  // J6's refusals of a quality check, each with its own sentence on the phone.
  commands: [
    {
      command: submitQc,
      refusals: [
        'qc_project_not_active',
        'qc_step_closed',
        'qc_no_checklist',
        'qc_checklist_changed',
        'qc_already_submitted',
      ],
    },
  ],
};

/**
 * `projects.survey.save` from the phone: the phone names in `editedAt` each answer the person
 * changed, with when; only those are dated and written, and an answer someone else changed later
 * on the server stays (`newerOnServer`), decided by the command under the survey's lock.
 */
const surveyMerge: FieldMerge = {
  dated(input) {
    const named = input.editedAt;
    const answers = input.answers;
    const times =
      typeof named === 'object' && named !== null ? (named as Record<string, unknown>) : {};
    const sent =
      typeof answers === 'object' && answers !== null ? (answers as Record<string, unknown>) : {};
    const editedAt = Object.fromEntries(
      SURVEY_EDIT_FIELDS.filter(
        (field) => sent[field] !== undefined && times[field] !== undefined,
      ).map((field) => [field, times[field]]),
    );
    return { ...input, editedAt };
  },
  newerOnServer(output) {
    const kept = (output as { newerOnServer?: unknown } | null)?.newerOnServer;
    return Array.isArray(kept) ? kept.filter((f): f is string => typeof f === 'string') : [];
  },
};

/**
 * The surveys of the projects in the working set (`surveys_read`), with when each answer last
 * changed on the server and who changed it. Answers merge field by field (rule `fields`); the
 * submit is a transition (rule `state`), so a save or a submit after the survey was submitted is
 * `state_changed`.
 */
const surveys: SyncCollectionSpec = {
  collection: 'surveys',
  // `sv2`: the record names who changed each answer.
  code: 'sv2',
  record: SyncSurveyRecord,
  scope: "The site surveys of the working set's projects, under surveys_read.",
  source: () => sql`
    select s.id, s.created_at as since, s.updated_at as changed_at, s.entity_id::int as entity_id,
           s.project_id, s.kind, s.state, s.answers_json, s.field_changed_at, s.engineer_id,
           ${isoText(sql`s.submitted_at`)} as submitted_at, s.submitted_by
      from public.surveys s
      join (${memberProjects()}) p on p.id = s.project_id`,
  async toRecords(tx, rows) {
    const stamped = rows.map((r) => Object.entries(fieldStamps(r.field_changed_at)));
    const names = await namesOf(
      tx,
      stamped.flatMap((stamps) => stamps.map(([, stamp]) => stamp?.by ?? null)),
    );
    return rows.map((r, i) => {
      const stamps = stamped[i] ?? [];
      return {
        entityId: r.entity_id,
        projectId: r.project_id,
        kind: r.kind,
        state: r.state,
        answers: r.answers_json,
        answeredAt: Object.fromEntries(
          stamps.flatMap(([field, stamp]) => {
            const at = instant(stamp?.at);
            return at === null ? [] : [[field, at]];
          }),
        ),
        answeredBy: Object.fromEntries(
          stamps.flatMap(([field, stamp]) => {
            const name = names.get(stamp?.by ?? '');
            return name === undefined ? [] : [[field, name]];
          }),
        ),
        engineerId: r.engineer_id,
        submittedAt: text(r.submitted_at),
        submittedBy: text(r.submitted_by),
      };
    });
  },
  conflict: 'fields',
  commands: [
    { command: saveSurvey, merge: surveyMerge, refusals: SURVEY_REFUSALS },
    { command: submitSurvey, conflict: 'state', refusals: SURVEY_REFUSALS },
  ],
};

/**
 * The photos of the working set's surveys (`survey_photos_read`), removed ones marked. Added and
 * removed only while the survey is open (rule `state`: a photo of a submitted survey answers
 * `state_changed`).
 */
const surveyPhotos: SyncCollectionSpec = {
  collection: 'survey_photos',
  code: 'sp1',
  record: SyncSurveyPhotoRecord,
  scope:
    "The photos of the working set's site surveys, removed ones marked, under survey_photos_read.",
  source: () => sql`
    select x.id, x.added_at as since, greatest(x.added_at, x.removed_at) as changed_at,
           x.entity_id::int as entity_id, x.project_id, x.survey_id, x.file_id, x.requirement_code,
           x.added_by, ${isoText(sql`x.added_at`)} as added_iso,
           ${isoText(sql`x.removed_at`)} as removed_iso
      from public.survey_photos x
      join (${memberProjects()}) p on p.id = x.project_id`,
  toRecords: (_tx, rows) =>
    Promise.resolve(
      rows.map((r) => ({
        entityId: r.entity_id,
        projectId: r.project_id,
        surveyId: r.survey_id,
        fileId: r.file_id,
        requirementCode: text(r.requirement_code),
        addedBy: r.added_by,
        addedAt: r.added_iso,
        removedAt: text(r.removed_iso),
      })),
    ),
  conflict: 'state',
  commands: [
    { command: addSurveyPhoto, refusals: SURVEY_REFUSALS },
    { command: removeSurveyPhoto, refusals: SURVEY_REFUSALS },
  ],
};

/**
 * The deliveries of the working set's projects that have left the hub, with what was issued on
 * each (`app.job_dispatches()`, "a view over the ledger's issues to the engineer's dispatches",
 * phase 4 design §14), for a person who holds inventory.stock.read or inventory.dispatch.arrive;
 * never a value, a rate, a cost or a hub's stock, and no dispatch row read directly. A delivery
 * joins the set when it leaves the hub. The engineer records its arrival
 * (`inventory.dispatch.arrive`, rule `state`: one the office delivered first is `state_changed`).
 */
const materialIssues: SyncCollectionSpec = {
  collection: 'material_issues',
  code: 'mi1',
  record: SyncMaterialIssueRecord,
  scope:
    "The deliveries of the working set's projects that left the hub, with the items issued on each, through app.job_dispatches(), for a holder of inventory.stock.read or inventory.dispatch.arrive.",
  source: () => sql`
    select j.dispatch_id as id, greatest(j.departed_at, j.project_created_at) as since,
           greatest(j.updated_at, j.departed_at, j.project_created_at) as changed_at,
           j.project_id, j.project_created_at, j.entity_id, j.dispatch_no, j.challan_no, j.state,
           j.departed_at, j.delivered_at, j.vehicle_no, j.driver_name, j.arrival_recorded,
           j.updated_at, j.lines
      from (select 1 where (select app.has_perm('inventory.stock.read:own'))
                        or (select app.has_perm('inventory.dispatch.arrive:own'))) allowed
     cross join lateral app.job_dispatches(array(select p.id from (${memberProjects()}) p)) j`,
  toRecords: (_tx, rows) =>
    Promise.resolve(rows.map((r) => materialIssueOf(r as unknown as JobDispatchRow))),
  conflict: 'state',
  commands: [{ command: arriveDispatch }],
};

/** The collections built, in the pull's order. */
export const SYNC_REGISTRY: readonly SyncCollectionSpec[] = Object.freeze([
  reference,
  projects,
  projectMilestones,
  customerSites,
  // F4 attendance and expense capture.
  attendanceSites,
  attendanceEvents,
  expenseClaims,
  // F3 field jobs in the app.
  scheduleSlots,
  checklists,
  qcInspections,
  surveys,
  surveyPhotos,
  materialIssues,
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
