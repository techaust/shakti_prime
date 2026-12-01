import {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  type SyncChange,
  type SyncCommand,
  type SyncCommandResult,
} from '@shakti/contracts';
import type { ApiResult } from '../auth/api';
import type { PhotoUpload, SignedUpload, SyncTransport } from '../sync/engine';

/**
 * The office's side of the sync protocol for the app's tests, in memory: each request and answer
 * passes the same contracts the routes parse with (`SyncPushRequest`, `SyncPullResponse`,
 * `SyncPushResponse`), and the rules it plays are the server's (docs/03-roadmap-appendix/phase4.md
 * §7.4): pages and a cursor, `cursor_expired` when a record left the person's work, each
 * command acting once per key, `state_changed` for a step already done, `record_removed` for a
 * record gone, and a site's edit merged field by field, only the fields it names in `editedAt`. The server's own behaviour is proved on
 * Postgres in `apps/web/tests/sync.test.ts`; this plays it for the phone.
 */

export const ENTITY = 2;
export const PERSON = '01a21d7b-ba63-77bb-afdc-c19e89ace56a';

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
  };
}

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

/** F4: an upload as the office's `files` row holds it. */
interface Upload {
  fileId: string;
  photo: PhotoUpload;
  status: 'pending' | 'scanning';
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
  const missingOnPhone = new Set<string>();
  const checkIns = new Map<string, Record<string, unknown>>();
  /** The files usable in a command: those whose upload was completed. */
  const fileIds = () =>
    new Set([...uploads.values()].filter((u) => u.status === 'scanning').map((u) => u.fileId));
  let loseNextComplete = false;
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

  /** F4: a check-in and an expense claim's commands, as the office plays them. */
  function runCapture(command: SyncCommand): SyncCommandResult | undefined {
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const input = command.input;
    const effect = () =>
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
    const missing = (reason: string): SyncCommandResult => ({
      ...base,
      status: 'rejected',
      error: { code: 'not_found', reason },
    });
    switch (command.name) {
      case 'hr.attendance.check_in': {
        if (!fileIds().has(String(input.selfieFileId))) return missing('attendance_selfie_missing');
        if (!checkIns.has(command.id)) {
          checkIns.set(command.id, input);
          effect();
        }
        return { ...base, status: 'applied', output: { id: command.id } };
      }
      case 'finance.expense.claim.create':
      case 'finance.expense.claim.update': {
        const lines = (input.lines ?? []) as Record<string, unknown>[];
        for (const line of lines) {
          const receipt = line.receiptFileId;
          if (typeof receipt === 'string' && !fileIds().has(receipt)) {
            return missing('expense_receipt_missing');
          }
        }
        const stored = records.get(command.id);
        if (command.name === 'finance.expense.claim.create' && stored !== undefined) {
          return { ...base, status: 'applied', output: { id: command.id } };
        }
        if (command.name === 'finance.expense.claim.update') {
          if (stored === undefined)
            return { ...base, status: 'conflict', reason: 'record_removed', server: null };
          if (stored.record.state !== 'draft') {
            return { ...base, status: 'conflict', reason: 'state_changed', server: stored.record };
          }
        }
        put('expense_claims', command.id, {
          entityId: input.entityId,
          state: 'draft',
          total: totalOf(lines),
          submittedAt: null,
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
        if (stored === undefined)
          return { ...base, status: 'conflict', reason: 'record_removed', server: null };
        if (stored.record.state !== 'draft') {
          return { ...base, status: 'conflict', reason: 'state_changed', server: stored.record };
        }
        const lines = stored.record.lines as Record<string, unknown>[];
        if (lines.length === 0 || lines.some((l) => l.receiptFileId === null)) {
          return {
            ...base,
            status: 'rejected',
            error: { code: 'validation_failed', reason: 'expense_receipts_missing' },
          };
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

  function run(command: SyncCommand, by: string): SyncCommandResult {
    const captured = runCapture(command);
    if (captured !== undefined) return captured;
    const base = { idempotencyKey: command.idempotencyKey, id: command.id };
    const stored = records.get(command.id);
    if (stored === undefined)
      return { ...base, status: 'conflict', reason: 'record_removed', server: null };
    if (command.name === 'projects.milestone.complete') {
      if (stored.record.state !== 'open') {
        return { ...base, status: 'conflict', reason: 'state_changed', server: stored.record };
      }
      put('project_milestones', command.id, {
        ...stored.record,
        state: 'done',
        doneAt: new Date(clock).toISOString(),
        doneBy: by,
      });
      effects.push({ key: command.idempotencyKey, name: command.name, recordId: command.id });
      return { ...base, status: 'applied', output: { id: stored.record.projectId } };
    }
    if (command.name === 'crm.site.upsert') {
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

  function push(by: string, commands: readonly SyncCommand[]): ApiResult<SyncPushResponse> {
    if (!online) return { ok: false, reason: 'offline' };
    const request = SyncPushRequest.parse({ commands });
    pushes.push(request.commands);
    const failed = new Map<string, string>();
    const results = request.commands.map((command): SyncCommandResult => {
      const blocker = failed.get(command.id);
      if (blocker !== undefined) {
        return {
          idempotencyKey: command.idempotencyKey,
          id: command.id,
          status: 'held',
          blockedBy: blocker,
        };
      }
      const earlier = answers.get(command.idempotencyKey);
      let result: SyncCommandResult;
      if (earlier !== undefined) {
        result = earlier.status === 'applied' ? { ...earlier, status: 'replayed' } : earlier;
      } else {
        result = run(command, by);
        answers.set(command.idempotencyKey, result);
      }
      if (result.status === 'conflict' || result.status === 'rejected') {
        failed.set(command.id, command.idempotencyKey);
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
    const upload = uploads.get(photo.localId) ?? {
      fileId: officeId(),
      photo,
      status: 'pending',
      stored: false,
      completeKey: undefined,
    };
    uploads.set(photo.localId, upload);
    return ok({
      fileId: upload.fileId,
      uploadUrl: `https://store.test/${upload.fileId}`,
      headers: {},
    });
  }

  /** F4: the bytes to the signed address, read from the phone. */
  function send(signed: SignedUpload, photo: { uri: string }): ApiResult<null> {
    if (missingOnPhone.has(photo.uri)) return { ok: false, reason: 'photo_missing' };
    if (!online) return { ok: false, reason: 'offline' };
    const upload = [...uploads.values()].find((u) => u.fileId === signed.fileId);
    if (upload === undefined) return { ok: false, reason: 'unexpected', status: 403 };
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
  function complete(fileId: string, key: string): ApiResult<{ fileId: string }> {
    if (!online) return { ok: false, reason: 'offline' };
    const upload = [...uploads.values()].find((u) => u.fileId === fileId);
    if (upload === undefined) return { ok: false, reason: 'file_missing', status: 404 };
    if (upload.status === 'scanning') {
      return upload.completeKey === key
        ? ok({ fileId })
        : { ok: false, reason: 'file_upload_transition_not_allowed', status: 409 };
    }
    if (!upload.stored) return { ok: false, reason: 'file_upload_mismatch', status: 409 };
    upload.status = 'scanning';
    upload.completeKey = key;
    if (loseNextComplete) {
      loseNextComplete = false;
      return { ok: false, reason: 'offline' };
    }
    return ok({ fileId });
  }

  return {
    records,
    effects,
    pushes,
    uploads,
    sends,
    checkIns,
    put,
    /** A record leaves the person's work: removed here, and every older cursor expires. */
    remove(id: string) {
      records.delete(id);
      epoch += 1;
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
    /** F4: the next bytes sent land other than declared (a PUT cut short), so `complete` refuses. */
    spoilNextSend() {
      spoilNextSend = true;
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
    transport(by: string = PERSON): SyncTransport {
      return {
        pull: (since, limit) => Promise.resolve(pull(since, limit)),
        push: (_batchKey, commands) => Promise.resolve(push(by, commands)),
        photos: {
          presign: (photo) => Promise.resolve(presign(photo)),
          send: (signed, photo) => Promise.resolve(send(signed, photo)),
          complete: (fileId, _purpose, key) => Promise.resolve(complete(fileId, key)),
        },
      };
    },
  };
}

export type FakeOffice = ReturnType<typeof fakeOffice>;
