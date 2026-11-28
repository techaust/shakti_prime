import {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  type SyncChange,
  type SyncCommand,
  type SyncCommandResult,
} from '@shakti/contracts';
import type { ApiResult } from '../auth/api';
import type { SyncTransport } from '../sync/engine';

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

  function run(command: SyncCommand, by: string): SyncCommandResult {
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

  return {
    records,
    effects,
    pushes,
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
    advance(ms: number) {
      clock += ms;
    },
    now: () => clock,
    /** The routes as one person's phone reaches them. */
    transport(by: string = PERSON): SyncTransport {
      return {
        pull: (since, limit) => Promise.resolve(pull(since, limit)),
        push: (_batchKey, commands) => Promise.resolve(push(by, commands)),
      };
    },
  };
}

export type FakeOffice = ReturnType<typeof fakeOffice>;
