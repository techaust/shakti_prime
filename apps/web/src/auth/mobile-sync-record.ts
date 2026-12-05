import { FIELD_STATUS_HEADER, parseFieldStatus, type SyncCommandResult } from '@shakti/contracts';
import { RETRY_LATER_CODES, RETRY_LATER_REASONS } from '@shakti/domain';
import type { MobileCaller } from './mobile-bearer';
import type { SyncRecord } from './mobile-devices';
import { withCaller, type MobileRouteDeps } from './mobile-routes';

/**
 * G4 (docs/runs/phase4/g4-phase4-exit.md point 3): the mobile routes' front records how each
 * phone's sync stands after every sync answer, on its `mobile_devices` row through `auth_service`
 * (`DeviceStore.recordSync`), for Admin › Team members › Phones and the `field.sync_failing` and
 * `field.uploads_pending` alerts:
 * - a call answered 200 sets when the phone last synced and clears its failures, at most once a
 *   minute per phone (the key-value store holds the minute; a failure ends it, so the first success
 *   after one is always kept);
 * - a call that answered a server failure (5xx, a throw included), or a push whose first command
 *   was refused for now (`RETRY_LATER_CODES`, `RETRY_LATER_REASONS`), counts one more failure;
 * - any other answer (a refusal for good, a conflict, a validation or sign-in refusal) is the
 *   person's or the app's to act on, and is not counted;
 * - the `x-field-status` header, when it is readable, is kept on every answer recorded, within the
 *   minute too: a sync pulls, pushes and pulls again in seconds, and the last report is the one
 *   that says what still waits.
 * A record that cannot be kept is logged and never changes the answer.
 */

/** How long one recorded success stands before the next is written. */
export const SYNC_RECORD_SECONDS = 60;

const recordKey = (caller: MobileCaller) =>
  `mobile:synced:${caller.claims.sid}:${caller.claims.sub}`;

/** Whether a push's answer says the phone could not get through: its first command refused for now. */
export function pushRefusedForNow(results: readonly SyncCommandResult[]): boolean {
  const first = results[0];
  if (first?.status !== 'rejected') return false;
  return (
    RETRY_LATER_CODES.includes(first.error.code) ||
    (RETRY_LATER_REASONS as readonly string[]).includes(first.error.reason ?? '')
  );
}

/** What a sync route answered, and whether its answer still counts as a failure (a push's). */
export interface SyncAnswer {
  response: Response;
  refusedForNow?: boolean;
}

async function record(
  deps: MobileRouteDeps,
  caller: MobileCaller,
  ok: boolean,
  request: Request,
  requestId: string,
): Promise<void> {
  try {
    const key = recordKey(caller);
    let outcome: SyncRecord['outcome'] = 'failed';
    if (ok) {
      outcome = (await deps.keyValue.setIfAbsent(key, '1', SYNC_RECORD_SECONDS))
        ? 'synced'
        : 'answered';
    } else {
      await deps.keyValue.del(key);
    }
    const status = parseFieldStatus(request.headers.get(FIELD_STATUS_HEADER));
    if (outcome === 'answered' && status === undefined) return;
    const now = (deps.now ?? (() => new Date()))();
    await deps.devices.recordSync(caller.claims.sub, caller.claims.sid, { outcome, status }, now);
  } catch (error) {
    deps.logger.log('warn', 'mobile.sync_not_recorded', { requestId, error });
  }
}

/**
 * The mobile routes' front for a sync route (`withCaller`), recording the answer on the phone. A
 * route that throws is recorded as failed, then answered as `withCaller` answers any failure.
 */
export function withSyncRecord(
  request: Request,
  deps: MobileRouteDeps,
  event: string,
  run: (caller: MobileCaller, requestId: string) => Promise<SyncAnswer>,
): Promise<Response> {
  return withCaller(request, deps, event, async (caller, requestId) => {
    let answer: SyncAnswer;
    try {
      answer = await run(caller, requestId);
    } catch (error) {
      await record(deps, caller, false, request, requestId);
      throw error;
    }
    const failed = answer.response.status >= 500 || answer.refusedForNow === true;
    if (failed || answer.response.status === 200) {
      await record(deps, caller, !failed, request, requestId);
    }
    return answer.response;
  });
}
