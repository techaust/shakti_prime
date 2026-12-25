import {
  DomainError,
  FindPrivacySubjectsInput,
  GetPrivacyContactInput,
  GetIncidentPhoneInput,
  GetPrivacyIncidentInput,
  IncidentPhoneDto,
  GetPrivacyRequestInput,
  hasGrant,
  ListPrivacyIncidentsInput,
  ListPrivacyRequestsInput,
  PrivacyContactDto,
  PrivacyErasureSchema,
  PrivacyIncidentDto,
  PrivacyIncidentPageDto,
  PrivacyRequestDto,
  PrivacyRequestPageDto,
  PrivacySubjectMatchesDto,
  PublicGrievanceContactDto,
} from '@shakti/contracts';
import { readPublishedGrievanceContacts, type RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { assertEntityInScope } from '../../commands/imports/shared';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * Admin › Privacy's reads (DP1, docs/runs/phase7/dp1-privacy-rights.md): a company's privacy
 * cases and incidents and its grievance contact, each with `privacy.read` for the company (the
 * Executive, and the General Manager for theirs); the people a case can be about, as the viewer's
 * own row security finds them; and the grievance contacts the client published, for the public
 * notice.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function readGuard(ctx: Ctx, entityId: number): void {
  assertEntityInScope(ctx.entityIds, entityId);
  checkPermission(ctx.principal, 'privacy.read', 'entity');
}

/** Today in India, which a case's due day is compared with. */
const IST_TODAY = sql`(pg_catalog.now() at time zone 'Asia/Kolkata')::date`;

/**
 * What an erasure in hand stands at, over the alias `r`. The notice scan writes `ready_at` within
 * minutes of the order's closing, and with it the day the case is due by from then on.
 */
const WAITS = sql`
  case when r.state = 'in_progress'
        and pg_catalog.jsonb_array_length(coalesce(r.erasure_json -> 'waiting', '[]'::jsonb)) > 0
       then case when r.ready_at is null then 'order' else 'ready' end end`;

/** A case's columns with its person as the viewer's row security shows them, over the alias `r`. */
const ROW_SELECT = sql`
  r.id, r.entity_id as "entityId", r.kind, r.subject_kind as "subjectKind",
  coalesce(r.opportunity_id, r.contact_id, r.employee_id) as "subjectId",
  case r.subject_kind
    when 'lead' then (select a.name from opportunities o join accounts a on a.id = o.account_id
                       where o.id = r.opportunity_id)
    -- An erasure takes the person off a customer others stay on, and nobody then sees their empty row.
    when 'contact' then coalesce((select c.name from contacts c where c.id = r.contact_id),
                                 case when r.erased_at is not null then '' end)
    else (select e.name from employees e where e.id = r.employee_id)
  end as "subjectName",
  case r.subject_kind
    when 'lead' then (select o.account_id from opportunities o where o.id = r.opportunity_id)
    when 'contact' then (select ac.account_id from account_contacts ac
                           join account_entities ae
                             on ae.account_id = ac.account_id and ae.entity_id = r.entity_id
                          where ac.contact_id = r.contact_id
                          order by ac.account_id limit 1)
  end as "accountId",
  r.received_on::text as "receivedOn", r.due_on::text as "dueOn", r.state,
  ${WAITS} as waits,
  (r.state in ('received', 'in_progress') and r.due_on < ${IST_TODAY}
    and ${WAITS} is distinct from 'order') as overdue`;

interface RowRecord {
  id: string;
  entityId: number;
  kind: string;
  subjectKind: string;
  subjectId: string;
  subjectName: string | null;
  accountId: string | null;
  receivedOn: string;
  dueOn: string;
  state: string;
  overdue: boolean;
  waits: string | null;
}

function row(r: RowRecord) {
  return {
    id: r.id,
    entityId: r.entityId,
    kind: r.kind,
    subject: { kind: r.subjectKind, id: r.subjectId, name: r.subjectName, accountId: r.accountId },
    receivedOn: r.receivedOn,
    dueOn: r.dueOn,
    state: r.state,
    overdue: r.overdue,
    waits: r.waits,
  };
}

const OpenCursor = z.tuple([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.uuid()]);
const AllCursor = z.tuple([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.uuid()]);

/**
 * `/admin/privacy`: one company's cases, the open ones first due first (keyset on the due day and
 * id, `privacy_requests_list_idx`), or every case, the latest received first
 * (`privacy_requests_entity_received_idx`), with how many are open and in all.
 */
export async function listPrivacyRequests(
  ctx: Ctx,
  rawInput: unknown,
): Promise<PrivacyRequestPageDto> {
  const input = parseQueryInput(ListPrivacyRequestsInput, rawInput, 'privacy.request.list');
  readGuard(ctx, input.entityId);
  const open = input.view === 'open';
  const where: SQL[] = [sql`r.entity_id = ${input.entityId}`];
  if (open) where.push(sql`r.state in ('received', 'in_progress')`);
  if (input.cursor !== undefined) {
    const [day, id] = decodeCursor(open ? OpenCursor : AllCursor, input.cursor);
    where.push(
      open
        ? sql`(r.due_on, r.id) > (${day}::date, ${id}::uuid)`
        : sql`(r.received_on, r.id) < (${day}::date, ${id}::uuid)`,
    );
  }
  const order = open ? sql`r.due_on, r.id` : sql`r.received_on desc, r.id desc`;
  // The page is found on the cases alone, and only its rows look up their person.
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select r.* from privacy_requests r
       where ${sql.join(where, sql` and `)}
       order by ${order}
       limit ${input.limit + 1}
    )
    select ${ROW_SELECT} from page r order by ${order}`)) as unknown as RowRecord[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const [counts] = (await ctx.tx.execute(sql`
    select count(*) filter (where state in ('received', 'in_progress'))::int as open,
           count(*)::int as "all"
      from privacy_requests where entity_id = ${input.entityId}`)) as unknown as {
    open: number;
    all: number;
  }[];
  return PrivacyRequestPageDto.parse({
    items: page.map(row),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([open ? last.dueOn : last.receivedOn, last.id])
        : null,
    counts: counts ?? { open: 0, all: 0 },
  });
}

/** Whether an erasure about this lead must name the person: its customer has several people. */
export async function leadHasSeveralPeople(
  tx: Ctx['tx'],
  entityId: number,
  leadId: string,
): Promise<boolean> {
  const rows = (await tx.execute(
    sql`select app.privacy_lead_has_several(${entityId}::smallint, ${leadId}::uuid) as several`,
  )) as unknown as { several: boolean }[];
  return rows[0]?.several === true;
}

/**
 * Whether an erasure of one of this customer's people waits for an open order, for the customer's
 * page. Refused (42501) to a caller who reads neither customers nor leads, and for a customer of
 * no company of the request.
 */
export async function customerErasureWaits(tx: Ctx['tx'], accountId: string): Promise<boolean> {
  const rows = (await tx.execute(
    sql`select app.customer_erasure_waits(${accountId}::uuid) as waits`,
  )) as unknown as { waits: boolean }[];
  return rows[0]?.waits === true;
}

interface RequestRecord extends RowRecord {
  details: string;
  stateChangedAt: string | Date;
  createdAt: string | Date;
  handledBy: string | null;
  answer: string | null;
  refusedReason: string | null;
  closedAt: string | Date | null;
  exportRequestedAt: string | Date | null;
  exportFileId: string | null;
  exportExpiresAt: string | Date | null;
  exportExpired: boolean;
  exportCounts: Record<string, number> | null;
  erasedAt: string | Date | null;
  erasureJson: unknown;
  subjectCustomer: string | null;
  subjectPhoneLast4: string | null;
}

/** What tells a case's person from another of the same name, over the alias `r`. */
const SUBJECT_TOLD = sql`
  case r.subject_kind
    when 'contact' then (select a.name from accounts a join account_contacts x on x.account_id = a.id
                          where x.contact_id = r.contact_id and a.name <> ''
                          order by a.created_at limit 1)
    when 'employee' then (select e.office from employees e where e.id = r.employee_id)
  end as "subjectCustomer",
  case r.subject_kind
    when 'contact' then (select right(p.e164, 4) from contact_phones p where p.contact_id = r.contact_id
                          order by p.is_primary desc, p.created_at limit 1)
    when 'lead' then (select right(p.e164, 4)
                        from opportunities o
                        join account_contacts x on x.account_id = o.account_id
                        join contact_phones p on p.contact_id = x.contact_id
                       where o.id = r.opportunity_id
                       order by x.created_at, p.is_primary desc, p.created_at limit 1)
    else (select right(e.phone, 4) from employees e where e.id = r.employee_id)
  end as "subjectPhoneLast4"`;

const iso = (value: string | Date | null): string | null =>
  value === null ? null : new Date(value).toISOString();

/** One case's page, with its export and its erasure. */
export async function getPrivacyRequest(ctx: Ctx, rawInput: unknown): Promise<PrivacyRequestDto> {
  const input = parseQueryInput(GetPrivacyRequestInput, rawInput, 'privacy.request.get');
  readGuard(ctx, input.entityId);
  const [r] = (await ctx.tx.execute(sql`
    select ${ROW_SELECT}, r.details, r.state_changed_at as "stateChangedAt",
           r.created_at as "createdAt",
           (select p.display_name from principals p where p.id = r.handled_by) as "handledBy",
           r.answer, r.refused_reason as "refusedReason", r.closed_at as "closedAt",
           r.export_requested_at as "exportRequestedAt", r.export_file_id as "exportFileId",
           r.export_expires_at as "exportExpiresAt",
           coalesce(r.export_expires_at <= pg_catalog.now(), false) as "exportExpired",
           r.export_counts as "exportCounts", r.erased_at as "erasedAt",
           -- Without the ids it keeps for looking again.
           r.erasure_json - 'reach' as "erasureJson", ${SUBJECT_TOLD}
      from privacy_requests r
     where r.id = ${input.requestId} and r.entity_id = ${input.entityId}`)) as unknown as
    RequestRecord[] | [];
  if (!r) {
    throw new DomainError('not_found', 'privacy request not found', {
      reason: 'privacy_request_missing',
    });
  }
  const requestedAt = iso(r.exportRequestedAt);
  // What the question before an erasure says of the customers joined into the person's.
  const erasable =
    r.kind === 'erasure' &&
    r.state === 'in_progress' &&
    r.erasedAt === null &&
    hasGrant(ctx.principal.permissions, 'privacy.write', 'entity');
  const [joined] = erasable
    ? ((await ctx.tx.execute(sql`
        select app.privacy_erasure_joined(${input.entityId}::smallint, ${input.requestId}::uuid)
          as "joinedCustomers"`)) as unknown as { joinedCustomers: unknown }[])
    : [];
  const leadOfSeveral =
    erasable &&
    r.subjectKind === 'lead' &&
    (await leadHasSeveralPeople(ctx.tx, input.entityId, r.subjectId));
  const waiting = PrivacyErasureSchema.nullable().parse(r.erasureJson)?.waiting ?? [];
  const waitingOrders =
    waiting.length === 0
      ? []
      : ((await ctx.tx.execute(sql`
          select so.id from sales_orders so
           where so.entity_id = ${input.entityId}
             and so.id = any (${sql.param(waiting.map((w) => w.orderId))}::uuid[])`)) as unknown as {
          id: string;
        }[]);
  return PrivacyRequestDto.parse({
    ...row(r),
    details: r.details,
    stateChangedAt: iso(r.stateChangedAt),
    createdAt: iso(r.createdAt),
    handledBy: r.handledBy,
    answer: r.answer,
    refusedReason: r.refusedReason,
    closedAt: iso(r.closedAt),
    export:
      requestedAt === null
        ? null
        : {
            requestedAt,
            fileId: r.exportExpired ? null : r.exportFileId,
            expiresAt: iso(r.exportExpiresAt),
            expired: r.exportExpired,
            counts: r.exportCounts,
          },
    erasedAt: iso(r.erasedAt),
    erasure: r.erasureJson ?? null,
    joinedCustomers: joined?.joinedCustomers ?? null,
    leadOfSeveral,
    waitingOrders: waitingOrders.map((o) => o.id),
    subjectCustomer: r.subjectCustomer,
    subjectPhoneLast4: r.subjectPhoneLast4,
  });
}

const LIKE_SPECIALS = /[\\%_]/g;

/** ASCII digits backwards: the prefix of `contact_phones.e164_reversed` they end. */
function backwards(digits: string): string {
  let out = '';
  for (const d of digits) out = d + out;
  return out;
}

/**
 * The people a case can be about, found by the viewer's own row security: a lead of the company
 * by its customer's name, a customer's person by name or a phone's last digits, or someone on the
 * company's staff by name. At most ten, by name.
 */
export async function findPrivacySubjects(
  ctx: Ctx,
  rawInput: unknown,
): Promise<PrivacySubjectMatchesDto> {
  const input = parseQueryInput(FindPrivacySubjectsInput, rawInput, 'privacy.subject.find');
  readGuard(ctx, input.entityId);
  const digits = input.q.replace(/\D/g, '');
  const like = `%${input.q.replace(LIKE_SPECIALS, (c) => `\\${c}`)}%`;
  let rows: unknown[];
  if (input.kind === 'lead') {
    rows = (await ctx.tx.execute(sql`
      select 'lead' as kind, o.id, a.name, null::text as customer, null::text as "phoneLast4"
        from opportunities o join accounts a on a.id = o.account_id
       where o.entity_id = ${input.entityId} and a.name ilike ${like}
       order by a.name, o.created_at desc limit 10`)) as unknown[];
  } else if (input.kind === 'contact') {
    // By name on `contacts_name_trgm_idx`, and by a phone's last digits on
    // `contact_phones_e164_reversed_idx` (the digits backwards are the prefix of the reversed
    // number), then kept to the company's customers' people the viewer may read.
    const byPhone =
      digits.length >= 4
        ? sql`union all select p.contact_id from contact_phones p
               where p.e164_reversed like ${`${backwards(digits)}%`}`
        : sql``;
    rows = (await ctx.tx.execute(sql`
      with found as materialized (
        select c.id from contacts c where c.name ilike ${like}
        ${byPhone}
      )
      select 'contact' as kind, c.id, c.name,
             (select a.name from accounts a join account_contacts x on x.account_id = a.id
               where x.contact_id = c.id order by a.created_at limit 1) as customer,
             (select right(p.e164, 4) from contact_phones p where p.contact_id = c.id
               order by p.is_primary desc, p.created_at limit 1) as "phoneLast4"
        from (select distinct id from found) f
        join contacts c on c.id = f.id
       where exists (select 1 from account_contacts ac
                       join account_entities ae
                         on ae.account_id = ac.account_id and ae.entity_id = ${input.entityId}
                      where ac.contact_id = c.id)
         and c.name <> ''
       order by c.name limit 10`)) as unknown[];
  } else {
    rows = (await ctx.tx.execute(sql`
      select 'employee' as kind, e.id, e.name, e.office as customer,
             right(e.phone, 4) as "phoneLast4"
        from employees e
       where e.entity_id = ${input.entityId} and e.name ilike ${like}
       order by e.name limit 10`)) as unknown[];
  }
  return PrivacySubjectMatchesDto.parse({ items: rows });
}

const IncidentCursor = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);

interface IncidentRecord {
  id: string;
  entityId: number;
  detectedAt: string | Date;
  detectedAtCursor: string;
  nature: string;
  recordsAffected: number;
  boardDueAt: string | Date;
  peopleDueAt: string | Date;
  boardNotifiedAt: string | Date | null;
  peopleNotifiedAt: string | Date | null;
  boardLate: boolean;
  peopleLate: boolean;
  steps: { at: string; by: string | null; note: string }[];
  closedAt: string | Date | null;
  hasPhone: boolean;
  phoneEmptiedAt: string | Date | null;
  phoneTakenBack: boolean;
  phonePersonId: string | null;
}

const INCIDENT_SELECT = sql`
  i.id, i.entity_id as "entityId", i.detected_at as "detectedAt",
  pg_catalog.to_char(i.detected_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "detectedAtCursor",
  i.nature, i.records_affected as "recordsAffected", i.board_due_at as "boardDueAt",
  i.people_due_at as "peopleDueAt", i.board_notified_at as "boardNotifiedAt",
  i.people_notified_at as "peopleNotifiedAt", i.closed_at as "closedAt",
  i.mobile_device_id is not null as "hasPhone", i.phone_emptied_at as "phoneEmptiedAt",
  -- A reader who does not see the phone's row is told nothing of the order.
  (i.phone_emptied_at is null
   and exists (select 1 from mobile_devices d
                where d.id = i.mobile_device_id and d.empty_asked_at is null)) as "phoneTakenBack",
  (select d.user_id from mobile_devices d where d.id = i.mobile_device_id) as "phonePersonId",
  (i.closed_at is null and i.board_notified_at is null and i.board_due_at < pg_catalog.now()) as "boardLate",
  (i.closed_at is null and i.people_notified_at is null and i.people_due_at < pg_catalog.now()) as "peopleLate",
  coalesce((select json_agg(json_build_object(
                     'at', s.step ->> 'at',
                     'by', (select p.display_name from principals p
                             where p.id::text = s.step ->> 'by'),
                     'note', s.step ->> 'note') order by s.n)
              from jsonb_array_elements(i.steps_json) with ordinality as s(step, n)), '[]') as steps`;

function incident(r: IncidentRecord): PrivacyIncidentDto {
  return PrivacyIncidentDto.parse({
    id: r.id,
    entityId: r.entityId,
    detectedAt: iso(r.detectedAt),
    nature: r.nature,
    recordsAffected: r.recordsAffected,
    boardDueAt: iso(r.boardDueAt),
    peopleDueAt: iso(r.peopleDueAt),
    boardNotifiedAt: iso(r.boardNotifiedAt),
    peopleNotifiedAt: iso(r.peopleNotifiedAt),
    boardLate: r.boardLate,
    peopleLate: r.peopleLate,
    steps: r.steps.map((s) => ({ at: new Date(s.at).toISOString(), by: s.by, note: s.note })),
    closedAt: iso(r.closedAt),
    phone: r.hasPhone
      ? {
          emptiedAt: iso(r.phoneEmptiedAt),
          takenBack: r.phoneTakenBack,
          personId: r.phonePersonId,
        }
      : null,
  });
}

/** `/admin/privacy/incidents`: one company's incidents, the latest found first. */
export async function listPrivacyIncidents(
  ctx: Ctx,
  rawInput: unknown,
): Promise<PrivacyIncidentPageDto> {
  const input = parseQueryInput(ListPrivacyIncidentsInput, rawInput, 'privacy.incident.list');
  readGuard(ctx, input.entityId);
  const where: SQL[] = [sql`i.entity_id = ${input.entityId}`];
  if (input.cursor !== undefined) {
    const [at, id] = decodeCursor(IncidentCursor, input.cursor);
    where.push(sql`(i.detected_at, i.id) < (${at}::timestamptz, ${id}::uuid)`);
  }
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select i.* from privacy_incidents i
       where ${sql.join(where, sql` and `)}
       order by i.detected_at desc, i.id desc
       limit ${input.limit + 1}
    )
    select ${INCIDENT_SELECT} from page i
     order by i.detected_at desc, i.id desc`)) as unknown as IncidentRecord[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return PrivacyIncidentPageDto.parse({
    items: page.map(incident),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.detectedAtCursor, last.id])
        : null,
  });
}

/** One incident's page. */
export async function getPrivacyIncident(ctx: Ctx, rawInput: unknown): Promise<PrivacyIncidentDto> {
  const input = parseQueryInput(GetPrivacyIncidentInput, rawInput, 'privacy.incident.get');
  readGuard(ctx, input.entityId);
  const [r] = (await ctx.tx.execute(sql`
    select ${INCIDENT_SELECT} from privacy_incidents i
     where i.id = ${input.incidentId} and i.entity_id = ${input.entityId}`)) as unknown as
    IncidentRecord[] | [];
  if (!r) {
    throw new DomainError('not_found', 'privacy incident not found', {
      reason: 'privacy_incident_missing',
    });
  }
  return incident(r);
}

/**
 * The lost phone the register is opened with (`?phone=`, fu-phone-empty): what the office knows of
 * it, for the entry an Executive makes, and which of its person's companies already hold one for
 * this order. It needs both permissions: the register's and the phones'.
 */
export async function getIncidentPhone(ctx: Ctx, rawInput: unknown): Promise<IncidentPhoneDto> {
  const input = parseQueryInput(GetIncidentPhoneInput, rawInput, 'privacy.incident.phone');
  checkPermission(ctx.principal, 'privacy.write', 'entity');
  checkPermission(ctx.principal, 'field.device.revoke', 'entity');
  const [r] = (await ctx.tx.execute(sql`
    select d.id, d.user_id as "personId", p.display_name as person, d.name, d.last_seen_at as "lastSeenAt",
           d.commands_waiting as changes, d.photos_waiting as photos,
           d.status_reported_at as "reportedAt", d.empty_asked_at as "emptyAskedAt",
           d.emptied_at as "emptiedAt",
           coalesce((select json_agg(json_build_object(
                              'entityId', c.entity_id,
                              'incidentId', (select i.id from privacy_incidents i
                                              where i.mobile_device_id = d.id
                                                and i.entity_id = c.entity_id
                                                and (i.closed_at is null
                                                     or i.created_at >= d.empty_asked_at)
                                              order by i.created_at desc, i.id desc limit 1))
                              order by c.entity_id)
                       from (select distinct uer.entity_id from user_entity_roles uer
                              where uer.user_id = d.user_id
                                and uer.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::int[])) c),
                    '[]') as companies
      from mobile_devices d
      join principals p on p.id = d.user_id
     where d.id = ${input.phoneId}::uuid`)) as unknown as
    | {
        id: string;
        personId: string;
        person: string;
        name: string | null;
        lastSeenAt: string | Date | null;
        changes: number | null;
        photos: number | null;
        reportedAt: string | Date | null;
        emptyAskedAt: string | Date | null;
        emptiedAt: string | Date | null;
        companies: IncidentPhoneDto['companies'];
      }[]
    | [];
  if (!r) {
    throw new DomainError('not_found', 'no phone with that id', {
      reason: 'field_phone_missing',
    });
  }
  if (r.emptyAskedAt === null) {
    throw new DomainError('not_found', 'no order stands on the phone', {
      reason: 'phone_empty_not_asked',
    });
  }
  return IncidentPhoneDto.parse({
    id: r.id,
    personId: r.personId,
    person: r.person,
    name: r.name,
    lastSeenAt: iso(r.lastSeenAt),
    waiting:
      r.reportedAt === null || r.changes === null || r.photos === null
        ? null
        : { changes: r.changes, photos: r.photos, reportedAt: iso(r.reportedAt) },
    emptyAskedAt: iso(r.emptyAskedAt),
    emptiedAt: iso(r.emptiedAt),
    companies: r.companies,
  });
}

/** The company's grievance contact, or null while the client has not given it. */
export async function getPrivacyContact(
  ctx: Ctx,
  rawInput: unknown,
): Promise<PrivacyContactDto | null> {
  const input = parseQueryInput(GetPrivacyContactInput, rawInput, 'privacy.contact.get');
  readGuard(ctx, input.entityId);
  const [r] = (await ctx.tx.execute(sql`
    select entity_id as "entityId", name, email, phone from privacy_contacts
     where entity_id = ${input.entityId}`)) as unknown as PrivacyContactDto[] | [];
  return r === undefined ? null : PrivacyContactDto.parse(r);
}

/**
 * The grievance contacts the client published, of every live company, for the public privacy
 * notice and the landing page, which no one is signed in to: read with no principal through
 * `app.published_grievance_contacts()` (`readPublishedGrievanceContacts`); empty until one is set.
 */
export async function publishedGrievanceContacts(): Promise<PublicGrievanceContactDto[]> {
  return z.array(PublicGrievanceContactDto).parse(await readPublishedGrievanceContacts());
}
