import {
  answerSyncFailure,
  ERROR_CODES,
  isSyncCommandName,
  isSyncRetryLater,
  syncAnswerRule,
  syncRefusal,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  type SyncChange,
  type SyncCommand,
  type SyncCommandName,
  type SyncCommandResult,
  type SyncFailure,
} from '@shakti/contracts';
import type { ApiResult } from '../auth/api';
import type { PhotoTransport, PhotoUpload, SignedUpload, SyncTransport } from '../sync/engine';

/**
 * The office's side of the sync protocol for the app's tests, in memory: each request and answer
 * passes the same contracts the routes parse with (`SyncPushRequest`, `SyncPullResponse`,
 * `SyncPushResponse`), and the rules it plays are the server's (docs/03-roadmap-appendix/phase4.md
 * §7.4): pages and a cursor, `cursor_expired` when a record left the person's work, each
 * command acting once per key, `state_changed` for a step already done, `record_removed` for a
 * record gone, and a site's edit merged field by field, only the fields it names in `editedAt`. The server's own behaviour is proved on
 * Postgres in `apps/web/tests/sync.test.ts`; this plays it for the phone. What it refuses a command
 * for, and how that is answered, is read from the one list the real push reads (`SYNC_REFUSALS`), so
 * a refusal the office does not give is an error here.
 */

export const ENTITY = 2;
export const PERSON = '01a21d7b-ba63-77bb-afdc-c19e89ace56a';
/** The names the office's records give, of the phone's own person and of anyone else. */
export const nameOf = (by: string) => (by === PERSON ? 'Kishan Lal' : 'Sunita Devi');

interface Stored {
  collection: SyncChange['collection'];
  id: string;
  record: Record<string, unknown>;
  version: number;
}

interface Stamp {
  at: number;
  by: string;
}

let ids = 0;
/** A server id: a UUIDv7 shape with a counter, so tests read in order. */
export function officeId(): string {
  ids += 1;
  return `01990000-0000-7000-8000-${ids.toString(16).padStart(12, '0')}`;
}

export function milestoneRecord(projectId: string, position: number): Record<string, unknown> {
  return {
    entityId: ENTITY,
    projectId,
    position,
    key: `step_${String(position)}`,
    title: null,
    state: 'open',
    skipReason: null,
    requires: [],
    doneAt: null,
    doneBy: null,
    doneByName: null,
  };
}

export function projectRecord(siteId: string): Record<string, unknown> {
  return {
    entityId: ENTITY,
    projectNo: 'SS/PRJ/2026-27/0001',
    salesOrderId: officeId(),
    accountId: officeId(),
    customerName: 'Bhanwar Lal',
    village: 'Kishangarh',
    siteId,
    segment: 'farmer_pumps',
    scheme: 'none',
    flow: 'standard',
    state: 'active',
    stateChangedAt: '2026-11-20T04:30:00.000Z',
    ownerId: null,
    holdReason: null,
    cancelReason: null,
    assigneeIds: [PERSON],
    // F3: the customer's phone's last four digits and the Project Manager's name.
    customerPhoneLast4: '4321',
    managerName: 'Meena Sharma',
  };
}

// ---- F3 field jobs in the app ------------------------------------------------------------------

/** F3: a step of a project with its own key, as the office sends it. */
export function stepRecord(projectId: string, position: number, key: string) {
  return { ...milestoneRecord(projectId, position), key };
}

/** F3: a booked visit of the person to a project's step, or, with none, to a subsidy stage. */
export function slotRecord(
  projectId: string,
  milestoneId: string | null,
  startsAt: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    entityId: ENTITY,
    projectId,
    milestoneId,
    subsidyStage: null,
    engineerId: PERSON,
    crewId: null,
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + 2 * 60 * 60 * 1000).toISOString(),
    travelMin: 20,
    state: 'confirmed',
    doneAt: null,
    ...extra,
  };
}

/** F3: a step's checklist with a yes or no item and a photo item. */
export function checklistRecord(checklistId: string, stepKey: string): Record<string, unknown> {
  return {
    checklistId,
    entityId: ENTITY,
    segment: 'farmer_pumps',
    stepKey,
    version: 1,
    items: [
      { key: 'earthing', label: 'Earthing done', kind: 'yes_no', min: null, max: null },
      {
        key: 'panel_photo',
        label: 'Photo of the panel',
        kind: 'photo_required',
        min: null,
        max: null,
      },
    ],
  };
}

/** F3: a delivery to the project that left the store, with a pump and its serial. */
export function materialRecord(projectId: string): Record<string, unknown> {
  return {
    entityId: ENTITY,
    projectId,
    dispatchNo: 7,
    challanNo: 'SMP/DC/2026-27/0007',
    state: 'in_transit',
    departedAt: '2026-11-28T03:30:00.000Z',
    deliveredAt: null,
    vehicleNo: 'RJ01AB1234',
    driverName: 'Suresh',
    arrivalRecorded: false,
    lines: [
      {
        itemId: '01990000-0000-7000-8000-0000000000a1',
        sku: 'PUMP-5HP',
        name: 'Submersible pump 5 HP',
        unit: 'nos',
        qty: '1.000',
        serialNos: ['SP5-0001'],
      },
    ],
  };
}

/** F3: the pump survey's fields, each answered before it is submitted. */
const PUMP_FIELDS = [
  'pumpType',
  'drive',
  'pipeMaterial',
  'staticLevelM',
  'drawdownM',
  'deliveryHeightM',
  'pipeLengthM',
  'pipeInnerDiameterMm',
  'flowLph',
];

/** The person's company, as the office sends it in the reference data. */
export function companyRecord(): Record<string, unknown> {
  return {
    kind: 'company',
    entityId: ENTITY,
    code: 'SMP',
    brandName: 'Shakti Motor Pumps',
    segments: ['farmer_pumps'],
  };
}

/** F4: an office of the person's company, as the office sends it. */
export function attendanceSiteRecord(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    entityId: ENTITY,
    name: 'Ajmer office',
    kind: 'office',
    lat: 26.4499,
    lng: 74.6399,
    radiusM: 200,
    archived: false,
    ...extra,
  };
}

/** F4: a claim's total, in rupees with paise, of its lines' amounts. */
function totalOf(lines: readonly Record<string, unknown>[]): string {
  const paise = lines.reduce((sum, l) => sum + Math.round(Number(l.amount) * 100), 0);
  return `${String(Math.floor(paise / 100))}.${String(paise % 100).padStart(2, '0')}`;
}

export function siteRecord(accountId: string): Record<string, unknown> {
  return {
    accountId,
    type: 'borewell',
    village: 'Kishangarh',
    tehsil: null,
    district: 'Ajmer',
    pin: '305801',
    stateCode: '08',
    lat: 26.5,
    lng: 74.85,
    archived: false,
  };
}

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });

/**
 * F4: an upload as the office's `files` row holds it: `pending` until `complete`, then `scanning`
 * while its checks run, then `ready`, or `rejected` when the checks refuse it.
 */
interface Upload {
  fileId: string;
  photo: PhotoUpload;
  status: 'pending' | 'scanning' | 'ready' | 'rejected';
  /** The store holds the bytes the upload declared. */
  stored: boolean;
  /** The idempotency key of the `complete` that was applied. */
  completeKey: string | undefined;
}

export function fakeOffice(options: { pageSize?: number } = {}) {
  const records = new Map<string, Stored>();
  let version = 0;
  /** Bumped when a record leaves the person's work: an older cursor is then expired. */
  let epoch = 0;
  const stamps = new Map<string, Map<string, Stamp>>();
  const answers = new Map<string, SyncCommandResult>();
  /** Each command's effects, by key: a second effect of one key would show here. */
  const effects: { key: string; name: string; recordId: string }[] = [];
  const pushes: SyncCommand[][] = [];
  /**
   * F4: the uploads begun, by the photo's local id (presign's key), as the office's `files` holds
   * them; the bytes each received; the photos the phone no longer has; and the check-ins recorded.
   */
  const uploads = new Map<string, Upload>();
  /** Every PUT of bytes, by file id; one to a file already complete would write it back. */
  const sends: { fileId: string; afterComplete: boolean }[] = [];
  /** The receipts the person put on the website, by file id. */
  const fromWebsite = new Set<string>();
  const missingOnPhone = new Set<string>();
  /** The ids of surveys the office has that are not in the person's work. */
  const takenIds = new Set<string>();
  const checkIns = new Map<string, Record<string, unknown>>();
  /** F3: the customers' signatures recorded, by the phone's id. */
  const signatures = new Map<string, Record<string, unknown>>();
  /**
   * The files usable in a command, as the office's commands and policies take them (F4's
   * `assertOwnUpload()`, F3's commands): those whose upload completed and whose checks have not
   * refused them, the checks still running or not.
   */
  const fileIds = () =>
    new Set([
      ...fromWebsite,
      ...[...uploads.values()]
        .filter((u) => u.status !== 'pending' && u.status !== 'rejected')
        .map((u) => u.fileId),
    ]);
  /** F5: how long a signed address lasts, as `PRESIGN_SECONDS` sets it (15 minutes). */
  const ADDRESS_MS = 15 * 60_000;
  let addresses = 0;
  /** F5: every PUT's address and headers, so a test sees exactly what went to the store. */
  const puts: { url: string; headers: Record<string, string> }[] = [];
  let refuseNextSend = false;
  let killNextSend = false;
  let loseNextComplete = false;
  let failNextPresign = false;
  let spoilNextSend = false;
  let online = true;
  let loseNextAnswer = false;
  let clock = Date.parse('2026-11-28T06:00:00.000Z');

  function put(collection: SyncChange['collection'], id: string, record: Record<string, unknown>) {
    version += 1;
    records.set(id, { collection, id, record, version });
  }

  /** The cursor: the epoch it was made in and the last version sent. */
  const cursorOf = (v: number) => `e${String(epoch)}v${String(v)}`;

  function pull(since: string | undefined, limit: number): ApiResult<SyncPullResponse> {
    if (!online) return { ok: false, reason: 'offline' };
    let after = 0;
    if (since !== undefined) {
      const match = /^e(\d+)v(\d+)$/.exec(since);
      if (match === null || Number(match[1]) !== epoch) {
        return { ok: false, reason: 'cursor_expired', status: 400 };
      }
      after = Number(match[2]);
    }
    const page = Math.min(limit, options.pageSize ?? limit);
    const changed = [...records.values()]
      .filter((r) => r.version > after)
      .sort((a, b) => a.version - b.version);
    const sent = changed.slice(0, page);
    const last = sent.at(-1)?.version ?? after;
    return ok(
      SyncPullResponse.parse({
        changes: sent.map((r) => ({
          op: 'upsert',
          collection: r.collection,
          id: r.id,
          updatedAt: new Date(clock).toISOString(),
          record: r.record,
        })),
        nextCursor: cursorOf(last),
        hasMore: changed.length > sent.length,
        serverTime: new Date(clock).toISOString(),
      }),
    );
  }

  /** The office's record of a command as the person holds it, or null: a check-in and a checklist
   * are sent under an id that is no record's of the collection they are pushed for. */
  const recordOf = ({ id, name }: SyncCommand) =>
    name === 'hr.attendance.check_in' || name === 'projects.qc.submit'
      ? null
      : (records.get(id)?.record ?? null);

  /** A command refused, as the push answers it: for a reason of the list, or for a plain code. */
  function refuse(command: SyncCommand, why: string): SyncCommandResult {
    const { name } = command;
    if (!isSyncCommandName(name)) throw new Error(`no phone pushes ${name}`);
    const plain = ERROR_CODES.find((code) => code === why);
    const listed = syncRefusal(name, why);
    const failure: SyncFailure | undefined =
      why === 'concurrent_change'
        ? { code: 'conflict', reason: why }
        : plain !== undefined
          ? { code: plain }
          : listed && { code: listed.code, reason: why };
    if (failure === undefined) throw new Error(`the office never refuses ${name} for ${why}`);
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const record = recordOf(command);
    const answer = answerSyncFailure(failure, syncAnswerRule(name), record);
    return answer.status === 'conflict'
      ? {
          ...base,
          status: 'conflict',
          reason: answer.reason,
          server: answer.reason === 'record_removed' ? null : record,
          ...(answer.fields === undefined ? {} : { fields: [...answer.fields] }),
        }
      : {
          ...base,
          status: 'rejected',
          error: {
            code: answer.code,
            ...(answer.reason === undefined ? {} : { reason: answer.reason }),
          },
        };
  }

  /** What a claim's spends are refused for, the first of them, as `checkLineRefs` finds it. */
  function spendRefusal(claimId: string, lines: readonly Record<string, unknown>[]) {
    const elsewhere = new Set(
      [...records.values()]
        .filter((r) => r.collection === 'expense_claims' && r.id !== claimId)
        .filter((r) => r.record.state !== 'rejected')
        .flatMap((r) => (r.record.lines as Record<string, unknown>[]).map((l) => l.receiptFileId)),
    );
    for (const line of lines) {
      const { spentOn, receiptFileId } = line as { spentOn: string; receiptFileId: string | null };
      if (spentOn > new Date(clock + 330 * 60_000).toISOString().slice(0, 10)) {
        return 'expense_day_to_come';
      }
      if (receiptFileId === null) continue;
      if (!fileIds().has(receiptFileId)) return 'expense_receipt_missing';
      if (elsewhere.has(receiptFileId)) return 'expense_receipt_used';
      elsewhere.add(receiptFileId);
    }
    return lines.some((l) => typeof l.projectId === 'string' && !records.has(l.projectId))
      ? 'expense_project_missing'
      : undefined;
  }

  /**
   * Why a site check-in is not taken: the job is not the person's, or has another site. Their
   * check-out of a job they are in at is taken whatever became of it.
   */
  function notAtJob(input: Record<string, unknown>) {
    const { projectId } = input;
    if (typeof projectId !== 'string') return undefined;
    const job = records.get(projectId)?.record;
    const known = (site: unknown) => input.siteId === undefined || input.siteId === site;
    if (job !== undefined && known(job.siteId)) return undefined;
    const out = input.type === 'site_out';
    const last = [...checkIns.values()].filter((c) => c.projectId === projectId).at(-1);
    if (out && last?.type === 'site_in' && known(last.siteId)) return undefined;
    return out ? 'attendance_not_checked_in' : 'attendance_visit_missing';
  }

  /** What two claims' spends say, to tell whether they are the same. */
  const spendsOf = (lines: unknown) =>
    JSON.stringify(
      [...((lines ?? []) as Record<string, unknown>[])]
        .map((l) => [
          l.id,
          l.category,
          l.spentOn,
          Number(l.amount),
          l.description,
          l.receiptFileId ?? null,
          l.projectId ?? null,
        ])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );

  /** F4: a check-in and an expense claim's commands, as the office plays them. */
  function runCapture(command: SyncCommand): SyncCommandResult | undefined {
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const input = command.input;
    const effect = () =>
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
    switch (command.name) {
      case 'hr.attendance.check_in': {
        if (!checkIns.has(command.id)) {
          if (!fileIds().has(String(input.selfieFileId))) {
            return refuse(command, 'attendance_selfie_missing');
          }
          const place = notAtJob(input);
          if (place !== undefined) return refuse(command, place);
          if ([...checkIns.values()].some((c) => c.selfieFileId === input.selfieFileId)) {
            return refuse(command, 'attendance_selfie_used');
          }
          checkIns.set(command.id, input);
          put('attendance_events', command.id, {
            entityId: input.entityId,
            type: input.type,
            occurredAt: input.at,
            attendanceSiteId: null,
            projectId: input.projectId ?? null,
            siteId: input.siteId ?? null,
          });
          effect();
        }
        return { ...base, status: 'applied', output: { id: command.id } };
      }
      case 'finance.expense.claim.create':
      case 'finance.expense.claim.update': {
        const lines = (input.lines ?? []) as Record<string, unknown>[];
        const stored = records.get(command.id);
        if (command.name === 'finance.expense.claim.create' && stored !== undefined) {
          return spendsOf(stored.record.lines) === spendsOf(lines)
            ? { ...base, status: 'applied', output: { id: command.id } }
            : refuse(command, 'expense_claim_lines_differ');
        }
        if (command.name === 'finance.expense.claim.update') {
          if (stored === undefined) return refuse(command, 'expense_claim_missing');
          if (stored.record.state !== 'draft') return refuse(command, 'expense_claim_not_draft');
          const seen = input.seen as { lines: unknown } | undefined;
          const has = spendsOf(stored.record.lines);
          if (seen !== undefined && has !== spendsOf(seen.lines) && has !== spendsOf(lines)) {
            return refuse(command, 'changed_since_read');
          }
        }
        const refusal = spendRefusal(command.id, lines);
        if (refusal !== undefined) return refuse(command, refusal);
        put('expense_claims', command.id, {
          entityId: input.entityId,
          state: 'draft',
          total: totalOf(lines),
          submittedAt: null,
          rejectionReason: null,
          createdAt:
            typeof stored?.record.createdAt === 'string'
              ? stored.record.createdAt
              : new Date(clock).toISOString(),
          lines: lines.map((l) => ({ ...l, overLimit: false })),
        });
        effect();
        return { ...base, status: 'applied', output: { id: command.id } };
      }
      case 'finance.expense.claim.submit': {
        const stored = records.get(command.id);
        if (stored === undefined) return refuse(command, 'expense_claim_missing');
        if (stored.record.state !== 'draft') {
          return refuse(command, 'expense_claim_transition_not_allowed');
        }
        const lines = stored.record.lines as Record<string, unknown>[];
        const seen = input.seen as { lines: unknown } | undefined;
        if (seen !== undefined && spendsOf(lines) !== spendsOf(seen.lines)) {
          return refuse(command, 'changed_since_read');
        }
        if (lines.length === 0 || lines.some((l) => l.receiptFileId === null)) {
          return refuse(command, 'expense_receipts_missing');
        }
        put('expense_claims', command.id, {
          ...stored.record,
          state: 'submitted',
          submittedAt: new Date(clock).toISOString(),
        });
        effect();
        return { ...base, status: 'applied', output: { id: command.id } };
      }
      default:
        return undefined;
    }
  }

  /** F3: the job commands, as the office plays them. */
  function runJobs(command: SyncCommand, by: string): SyncCommandResult | undefined {
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const input = command.input;
    const effect = () =>
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
    const applied = (output: Record<string, unknown> = { id: command.id }): SyncCommandResult => ({
      ...base,
      status: 'applied',
      output,
    });
    const refused = (reason: string) => refuse(command, reason);
    const surveyOf = (projectId: unknown) =>
      [...records.values()].find(
        (r) => r.collection === 'surveys' && r.record.projectId === projectId,
      );
    switch (command.name) {
      case 'projects.survey.save': {
        const found = surveyOf(input.projectId);
        if (found !== undefined && found.record.state !== 'open') {
          return refused('survey_transition_not_allowed');
        }
        // A survey's id is the office's primary key: another job's survey under it is refused for
        // now (`concurrent_change`), however often it is sent.
        const surveyId = String(input.surveyId);
        if (found === undefined && (records.has(surveyId) || takenIds.has(surveyId))) {
          return refused('concurrent_change');
        }
        const id = found?.id ?? String(input.surveyId);
        const answers = { ...((found?.record.answers ?? {}) as Record<string, unknown>) };
        const sent = (input.answers ?? {}) as Record<string, unknown>;
        const editedAt = (input.editedAt ?? {}) as Record<string, string>;
        const fieldStamps = stamps.get(id) ?? new Map<string, Stamp>();
        const kept: string[] = [];
        for (const [field, at] of Object.entries(editedAt)) {
          const stamp = fieldStamps.get(field);
          if (
            stamp !== undefined &&
            stamp.by !== by &&
            stamp.at > Math.min(Date.parse(at), clock) &&
            sent[field] !== answers[field]
          ) {
            kept.push(field);
            continue;
          }
          // Null is an answer the person emptied: it leaves the answers, and its time is kept.
          const value = sent[field] ?? undefined;
          if (value !== answers[field]) fieldStamps.set(field, { at: clock, by });
          answers[field] = value;
        }
        stamps.set(id, fieldStamps);
        const record = {
          entityId: ENTITY,
          projectId: input.projectId,
          kind: 'pump',
          state: 'open',
          answers: Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== undefined)),
          answeredAt: Object.fromEntries(
            [...fieldStamps].map(([f, st]) => [f, new Date(st.at).toISOString()]),
          ),
          answeredBy: Object.fromEntries([...fieldStamps].map(([f, st]) => [f, nameOf(st.by)])),
          engineerId: found?.record.engineerId ?? by,
          submittedAt: null,
          submittedBy: null,
        };
        put('surveys', id, record);
        effect();
        return kept.length === 0
          ? applied({ id, newerOnServer: [] })
          : {
              ...base,
              status: 'conflict',
              reason: 'field_newer_on_server',
              server: record,
              fields: kept.sort(),
            };
      }
      case 'projects.survey.submit': {
        const found = surveyOf(input.projectId);
        if (found === undefined) return refused('survey_missing');
        if (found.record.state !== 'open') return refused('survey_transition_not_allowed');
        const answers = found.record.answers as Record<string, unknown>;
        if (PUMP_FIELDS.some((f) => answers[f] === undefined)) {
          return refused('survey_incomplete');
        }
        put('surveys', found.id, {
          ...found.record,
          state: 'submitted',
          submittedAt: new Date(clock).toISOString(),
          submittedBy: by,
        });
        effect();
        return applied();
      }
      case 'projects.survey.photo.add':
      case 'projects.survey.photo.remove': {
        const found = surveyOf(input.projectId);
        if (found === undefined) return refused('survey_missing');
        if (found.record.state !== 'open') return refused('survey_transition_not_allowed');
        if (command.name === 'projects.survey.photo.add') {
          if (!fileIds().has(String(input.fileId))) {
            return refused('survey_photo_file');
          }
          if (!records.has(String(input.photoId))) {
            put('survey_photos', String(input.photoId), {
              entityId: ENTITY,
              projectId: input.projectId,
              surveyId: found.id,
              fileId: input.fileId,
              requirementCode: input.requirementCode ?? null,
              addedBy: by,
              addedAt: new Date(clock).toISOString(),
              removedAt: null,
            });
            effect();
          }
          return applied();
        }
        const photo = records.get(String(input.photoId));
        if (photo === undefined) return refused('survey_photo_missing');
        put('survey_photos', photo.id, {
          ...photo.record,
          removedAt: new Date(clock).toISOString(),
        });
        effect();
        return applied();
      }
      case 'projects.qc.submit': {
        // J6's own refusal, answered with its reason (`SyncCommandSpec.refusals`): a newer
        // version of the step's checklist was published since the phone pulled it.
        const newest = [...records.values()]
          .filter((r) => r.collection === 'checklists' && r.record.stepKey === input.milestoneKey)
          .map((r) => r.record.checklistId);
        if (newest.length > 0 && !newest.includes(input.checklistId)) {
          return refused('qc_checklist_changed');
        }
        const answers = (input.answers ?? []) as { key: string; value: unknown }[];
        const photos = answers.flatMap((a) =>
          Array.isArray(a.value) ? (a.value as string[]) : [],
        );
        if (photos.some((p) => !fileIds().has(p))) return refused('qc_photo_missing');
        const id = officeId();
        put('qc_inspections', id, {
          entityId: ENTITY,
          projectId: input.projectId,
          milestoneId: command.id,
          checklistId: input.checklistId,
          state: 'submitted',
          answers,
          submittedAt: new Date(clock).toISOString(),
          submittedBy: by,
          decidedAt: null,
          rejectReason: null,
        });
        effect();
        return applied({ id });
      }
      case 'inventory.dispatch.arrive': {
        const found = records.get(String(input.dispatchId));
        if (found === undefined) return refused('dispatch_missing');
        if (found.record.state !== 'in_transit') return refused('dispatch_transition_not_allowed');
        if (!fileIds().has(String(input.arrivalPhotoFileId))) {
          return refused('arrival_photo_missing');
        }
        put('material_issues', found.id, {
          ...found.record,
          state: 'delivered',
          deliveredAt: new Date(clock).toISOString(),
          arrivalRecorded: true,
        });
        effect();
        return applied({ dispatchId: found.id, state: 'delivered' });
      }
      case 'projects.handover.sign': {
        if (!fileIds().has(String(input.fileId))) return refused('signature_file');
        if (!signatures.has(String(input.signatureId))) {
          signatures.set(String(input.signatureId), input);
          effect();
        }
        return applied({ id: input.signatureId });
      }
      case 'projects.slot.done': {
        const found = records.get(String(input.slotId));
        if (found === undefined) return refused('slot_missing');
        if (found.record.state !== 'confirmed') {
          return refused('schedule_slot_transition_not_allowed');
        }
        put('schedule_slots', found.id, {
          ...found.record,
          state: 'done',
          doneAt: new Date(clock).toISOString(),
        });
        effect();
        return applied();
      }
      default:
        return undefined;
    }
  }

  function run(command: SyncCommand, by: string): SyncCommandResult {
    const captured = runCapture(command) ?? runJobs(command, by);
    if (captured !== undefined) return captured;
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const stored = records.get(command.id);
    if (command.name === 'projects.milestone.complete') {
      if (stored === undefined) return refuse(command, 'milestone_missing');
      if (stored.record.state !== 'open') return refuse(command, 'milestone_out_of_order');
      put('project_milestones', command.id, {
        ...stored.record,
        state: 'done',
        doneAt: new Date(clock).toISOString(),
        doneBy: by,
        doneByName: nameOf(by),
      });
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
      return { ...base, status: 'applied', output: { id: stored.record.projectId } };
    }
    if (command.name === 'crm.site.upsert') {
      if (stored === undefined) return refuse(command, 'site_missing');
      const kept: string[] = [];
      const next = { ...stored.record };
      const fieldStamps = stamps.get(command.id) ?? new Map<string, Stamp>();
      // Only the fields the phone names as changed, each by its own time (never after the office's).
      const editedAt = (command.input.editedAt ?? {}) as Record<string, string>;
      for (const field of ['type', 'village', 'pin', 'district', 'tehsil']) {
        const at = editedAt[field];
        if (!(field in command.input) || at === undefined) continue;
        const stamp = fieldStamps.get(field);
        const value = command.input[field];
        if (
          stamp !== undefined &&
          stamp.by !== by &&
          stamp.at > Math.min(Date.parse(at), clock) &&
          value !== stored.record[field]
        ) {
          kept.push(field);
          continue;
        }
        if (value !== next[field]) fieldStamps.set(field, { at: clock, by });
        next[field] = value;
      }
      stamps.set(command.id, fieldStamps);
      put('customer_sites', command.id, next);
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
      return kept.length === 0
        ? { ...base, status: 'applied', output: { siteId: command.id } }
        : {
            ...base,
            status: 'conflict',
            reason: 'field_newer_on_server',
            server: next,
            fields: kept.sort(),
          };
    }
    return {
      ...base,
      status: 'rejected',
      error: { code: 'validation_failed', reason: 'sync_command_unknown' },
    };
  }

  /** What the office is told to refuse, by the command's name: each the next one it is given. */
  const refusals: { name: string; why: string }[] = [];
  function refusedNext(command: SyncCommand): SyncCommandResult | undefined {
    const at = refusals.findIndex(({ name }) => command.name === name);
    // A claim it already has is answered as it stands, whatever it would refuse of a new one.
    const has = command.name === 'finance.expense.claim.create' && records.has(command.id);
    const refusal = at === -1 || has ? undefined : refusals.splice(at, 1)[0];
    return refusal === undefined ? undefined : refuse(command, refusal.why);
  }

  function push(by: string, commands: readonly SyncCommand[]): ApiResult<SyncPushResponse> {
    if (!online) return { ok: false, reason: 'offline' };
    const request = SyncPushRequest.parse({ commands });
    pushes.push(request.commands);
    const failed = new Map<string, string>();
    const results = request.commands.map((command): SyncCommandResult => {
      const { projectId } = command.input;
      const project = typeof projectId === 'string' ? `project:${projectId}` : command.id;
      const blocker = failed.get(command.id) ?? failed.get(project);
      if (blocker !== undefined) {
        return {
          idempotencyKey: command.idempotencyKey,
          id: command.id,
          status: 'held',
          blockedBy: blocker,
        };
      }
      const earlier = answers.get(command.idempotencyKey);
      const result: SyncCommandResult =
        earlier === undefined
          ? (refusedNext(command) ?? run(command, by))
          : earlier.status === 'applied'
            ? { ...earlier, status: 'replayed' }
            : earlier;
      // A key is used once its command ran. One refused ran nothing, and is tried anew.
      const ran =
        effects.some((e) => e.key === command.idempotencyKey) || result.status === 'applied';
      if (ran) answers.set(command.idempotencyKey, result);
      if (result.status === 'conflict' || result.status === 'rejected') {
        failed.set(command.id, command.idempotencyKey);
      }
      // One refused for now holds what comes after it of its job.
      if (result.status === 'rejected' && isSyncRetryLater(result.error)) {
        failed.set(project, command.idempotencyKey);
      }
      return result;
    });
    const answer = SyncPushResponse.parse({ results, serverTime: new Date(clock).toISOString() });
    if (loseNextAnswer) {
      loseNextAnswer = false;
      return { ok: false, reason: 'offline' };
    }
    return ok(answer);
  }

  /** F4: `/files/presign`, keyed by the photo's local id: the same file, a fresh address. */
  function presign(photo: PhotoUpload): ApiResult<SignedUpload> {
    if (!online) return { ok: false, reason: 'offline' };
    if (failNextPresign) {
      failNextPresign = false;
      return { ok: false, reason: 'internal', status: 503 };
    }
    const upload = uploads.get(photo.localId) ?? {
      fileId: officeId(),
      photo,
      status: 'pending',
      stored: false,
      completeKey: undefined,
    };
    uploads.set(photo.localId, upload);
    addresses += 1;
    const uploadUrl = `https://store.test/${upload.fileId}?a=${String(addresses)}`;
    return ok({
      fileId: upload.fileId,
      uploadUrl,
      headers: { 'x-amz-checksum-sha256': photo.sha256 },
      expiresAt: new Date(clock + ADDRESS_MS).toISOString(),
    });
  }

  /** F4: the bytes to the signed address, read from the phone. */
  function send(
    signed: SignedUpload,
    photo: { uri: string; size: number },
    onProgress?: (sent: number, total: number) => void,
  ): ApiResult<null> {
    if (missingOnPhone.has(photo.uri)) return { ok: false, reason: 'photo_missing' };
    if (!online) return { ok: false, reason: 'offline' };
    // F5: the store refuses an address past its end, as S3 does.
    if (Date.parse(signed.expiresAt) <= clock || refuseNextSend) {
      refuseNextSend = false;
      return { ok: false, reason: 'unexpected', status: 403 };
    }
    const upload = [...uploads.values()].find((u) => u.fileId === signed.fileId);
    if (upload === undefined) return { ok: false, reason: 'unexpected', status: 403 };
    puts.push({ url: signed.uploadUrl, headers: signed.headers });
    if (killNextSend) {
      // F5: the app is killed half way through the PUT: some bytes went, nothing landed.
      killNextSend = false;
      onProgress?.(Math.floor(photo.size / 2), photo.size);
      throw new Error('the app was closed during the upload');
    }
    onProgress?.(photo.size, photo.size);
    sends.push({ fileId: upload.fileId, afterComplete: upload.status !== 'pending' });
    upload.stored = !spoilNextSend;
    spoilNextSend = false;
    return ok(null);
  }

  /**
   * F4: `/files/:id/complete`, as strict as `files.upload.complete` itself: once, from `pending`,
   * with the bytes as declared; a repeat with the first call's key is answered as the first was,
   * any other is refused (`file_upload_transition_not_allowed`). The office's route also answers
   * its uploader's repeat as the file stands; the phone does not lean on that.
   */
  function complete(
    fileId: string,
    key: string,
  ): ApiResult<{ fileId: string; status: Upload['status'] }> {
    if (!online) return { ok: false, reason: 'offline' };
    const upload = [...uploads.values()].find((u) => u.fileId === fileId);
    if (upload === undefined) return { ok: false, reason: 'file_missing', status: 404 };
    // F5: the office's route answers its uploader's repeat, or a file the sweep refused, as the
    // file stands.
    if (upload.status === 'rejected' && upload.completeKey === undefined) {
      return ok({ fileId, status: 'rejected' });
    }
    if (upload.status !== 'pending') {
      return upload.completeKey === key
        ? ok({ fileId, status: upload.status })
        : { ok: false, reason: 'file_upload_transition_not_allowed', status: 409 };
    }
    if (!upload.stored) return { ok: false, reason: 'file_upload_mismatch', status: 409 };
    upload.status = 'scanning';
    upload.completeKey = key;
    if (loseNextComplete) {
      loseNextComplete = false;
      return { ok: false, reason: 'offline' };
    }
    return ok({ fileId, status: upload.status });
  }

  return {
    records,
    effects,
    pushes,
    uploads,
    sends,
    puts,
    checkIns,
    signatures,
    put,
    /** A record leaves the person's work: removed here, and every older cursor expires. */
    remove(id: string) {
      records.delete(id);
      epoch += 1;
    },
    /** The office has a survey under this id, of a job the person does not see. */
    takeSurveyId(id: string) {
      takenIds.add(id);
    },
    /** A receipt the person put on a claim on the website; its file id. */
    websiteReceipt(): string {
      const id = officeId();
      fromWebsite.add(id);
      return id;
    },
    /** The office changes a field of a site, as a person at the office does. */
    editSite(id: string, fields: Record<string, unknown>) {
      const stored = records.get(id);
      if (stored === undefined) throw new Error('no site');
      const fieldStamps = stamps.get(id) ?? new Map<string, Stamp>();
      for (const field of Object.keys(fields)) fieldStamps.set(field, { at: clock, by: 'office' });
      stamps.set(id, fieldStamps);
      put('customer_sites', id, { ...stored.record, ...fields });
    },
    /** F3: the office changes survey answers, as a person at the office does. */
    editSurvey(projectId: string, fields: Record<string, unknown>) {
      const stored = [...records.values()].find(
        (r) => r.collection === 'surveys' && r.record.projectId === projectId,
      );
      if (stored === undefined) throw new Error('no survey');
      const fieldStamps = stamps.get(stored.id) ?? new Map<string, Stamp>();
      for (const field of Object.keys(fields)) fieldStamps.set(field, { at: clock, by: 'office' });
      stamps.set(stored.id, fieldStamps);
      put('surveys', stored.id, {
        ...stored.record,
        answers: { ...(stored.record.answers as Record<string, unknown>), ...fields },
      });
    },
    /**
     * The next command of this name is refused, for a reason of the list (`SYNC_REFUSALS`), as `not
     * now` (`concurrent_change`), or by a plain code.
     */
    refuseNext(name: SyncCommandName, why: string) {
      refusals.push({ name, why });
    },
    setOnline(value: boolean) {
      online = value;
    },
    /** The next push is applied here but its answer never reaches the phone. */
    loseNextAnswer() {
      loseNextAnswer = true;
    },
    /** F4: the next `complete` is applied here but its answer never reaches the phone. */
    loseNextComplete() {
      loseNextComplete = true;
    },
    /** F3: `/files/presign` answers the next call with a server error (503), as on a bad day. */
    failNextPresign() {
      failNextPresign = true;
    },
    /** F3: a file's checks finish, passing it (`ready`) or refusing it (`rejected`). */
    checkFile(fileId: string, outcome: 'ready' | 'rejected') {
      const upload = [...uploads.values()].find((u) => u.fileId === fileId);
      if (upload?.status !== 'scanning') throw new Error('no upload being checked');
      upload.status = outcome;
    },
    /** The pass clears a photo that no record named for 60 days: it is refused from then on. */
    clearUnused(fileId: string) {
      const upload = [...uploads.values()].find((u) => u.fileId === fileId);
      if (upload === undefined || upload.status === 'pending') throw new Error('no such photo');
      upload.status = 'rejected';
    },
    /** F4: the next bytes sent land other than declared (a PUT cut short), so `complete` refuses. */
    spoilNextSend() {
      spoilNextSend = true;
    },
    /** F5: the app is killed during the next PUT: the bytes do not land, nothing is answered. */
    killNextSend() {
      killNextSend = true;
    },
    /** F5: the store refuses the next PUT's address (403), as one it no longer honours. */
    refuseNextSend() {
      refuseNextSend = true;
    },
    /** F5: the files sweep refuses an upload still `pending` a day after it began. */
    sweep(fileId: string) {
      const upload = [...uploads.values()].find((u) => u.fileId === fileId);
      if (upload?.status !== 'pending') throw new Error('no pending upload');
      upload.status = 'rejected';
    },
    /** F4: the phone no longer has the photo at this address (its cache cleared). */
    loseOnPhone(uri: string) {
      missingOnPhone.add(uri);
    },
    advance(ms: number) {
      clock += ms;
    },
    now: () => clock,
    /** The routes as one person's phone reaches them. */
    transport(by: string = PERSON): SyncTransport & { photos: PhotoTransport } {
      return {
        pull: (since, limit) => Promise.resolve(pull(since, limit)),
        push: (_batchKey, commands) => Promise.resolve(push(by, commands)),
        // F5: the uploader's three steps, beside the engine's two routes.
        photos: {
          presign: (photo) => Promise.resolve(presign(photo)),
          send: (signed, photo, onProgress) => {
            try {
              return Promise.resolve(send(signed, photo, onProgress));
            } catch (error) {
              return Promise.reject(error instanceof Error ? error : new Error(String(error)));
            }
          },
          complete: (fileId, _purpose, key) => Promise.resolve(complete(fileId, key)),
        },
      };
    },
  };
}

export type FakeOffice = ReturnType<typeof fakeOffice>;
