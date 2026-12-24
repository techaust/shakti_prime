import {
  API_HEADERS,
  ErrorEnvelope,
  FIELD_STATUS_HEADER,
  FileCompleteResponse,
  FilePresignResponse,
  MeResponse,
  MobileCheckResponse,
  MobilePushTokenResponse,
  MobileRevokeResponse,
  MobileTokenResponse,
  SyncPullResponse,
  SyncPushResponse,
  formatFieldStatus,
  type FieldStatus,
  type MobileDevice,
  type SyncCommand,
} from '@shakti/contracts';
import { File, UploadType } from 'expo-file-system';
import { apiBaseUrl, appVersion } from '../config';
import type { PhotoUpload, SignedUpload } from '../sync/engine';

/**
 * The field app's calls to the BOS (docs/06-api.md §3.1). Each sends the app's version, which the
 * server's update gate reads, and answers either the parsed body or why it failed: the server's
 * reason (`invalid_credentials`, `device_revoked`, `app_update_required` and the rest), the error
 * code when it gave none, or `offline` when the phone could not reach the server at all.
 */
export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; reason: string; status?: number; retryAfterMs?: number };

/** The server's `Retry-After` in milliseconds, when it gave one in seconds (F2's sync back-off). */
function retryAfter(headers: Headers): { retryAfterMs?: number } {
  const seconds = Number(headers.get('retry-after') ?? '');
  return Number.isFinite(seconds) && seconds > 0 ? { retryAfterMs: seconds * 1000 } : {};
}

/**
 * F4: a photo the phone no longer has as it was taken (its cache cleared): that one record's
 * problem, which the sync engine sends to To check, never `offline`.
 */
export const PHOTO_MISSING = 'photo_missing';

interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

async function call<T>(
  path: string,
  init: {
    method: 'GET' | 'POST';
    body?: unknown;
    accessToken?: string;
    headers?: Record<string, string>;
  },
  parser: Parser<T>,
  fetchImpl: typeof fetch,
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    ...init.headers,
    [API_HEADERS.appVersion]: appVersion(),
  };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.accessToken !== undefined) headers.authorization = `Bearer ${init.accessToken}`;
  let response: Response;
  try {
    response = await fetchImpl(`${apiBaseUrl()}${path}`, {
      method: init.method,
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  } catch {
    return { ok: false, reason: 'offline' };
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    json = undefined;
  }
  if (response.ok) {
    const parsed = parser.safeParse(json);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, reason: 'unexpected' };
  }
  const envelope = ErrorEnvelope.safeParse(json);
  if (!envelope.success) {
    return {
      ok: false,
      reason: 'unexpected',
      status: response.status,
      ...retryAfter(response.headers),
    };
  }
  const reason = envelope.data.error.details?.reason;
  return {
    ok: false,
    reason: typeof reason === 'string' ? reason : envelope.data.error.code,
    status: response.status,
    ...retryAfter(response.headers),
  };
}

export interface SignInBody {
  email: string;
  password: string;
  totpCode?: string;
  device: MobileDevice;
}

export function createApi(fetchImpl: typeof fetch = (...args) => fetch(...args)) {
  return {
    signIn: (body: SignInBody) =>
      call('/auth/mobile/token', { method: 'POST', body }, MobileTokenResponse, fetchImpl),
    refresh: (refreshToken: string, deviceId: string) =>
      call(
        '/auth/mobile/refresh',
        { method: 'POST', body: { refreshToken, deviceId, appVersion: appVersion() } },
        MobileTokenResponse,
        fetchImpl,
      ),
    /**
     * SR1-M1: the authenticator code given again, every 12 hours for a person with an app, with
     * the refresh token the refresh kept (docs/06-api.md §3.1); answers a new pair.
     */
    secondFactor: (refreshToken: string, deviceId: string, totpCode: string) =>
      call(
        '/auth/mobile/second-factor',
        {
          method: 'POST',
          body: { refreshToken, deviceId, appVersion: appVersion(), totpCode },
        },
        MobileTokenResponse,
        fetchImpl,
      ),
    /**
     * Signs the phone out with its own refresh token, so it needs no access token and no code: a
     * sign-out made with no signal, or while the code is due, is sent the same way later.
     */
    revoke: (refreshToken: string, deviceId: string) =>
      call(
        '/auth/mobile/revoke',
        { method: 'POST', body: { refreshToken, deviceId, appVersion: appVersion() } },
        MobileRevokeResponse,
        fetchImpl,
      ),
    /**
     * Asks whether the office has ended the sign-in this token belongs to, and whether the phone is
     * to empty itself; nothing changes by asking. `emptied` says that it has, with what had not
     * reached the office and went with it.
     */
    check: (
      refreshToken: string,
      deviceId: string,
      emptied?: { changes: number; photos: number },
    ) =>
      call(
        '/auth/mobile/check',
        {
          method: 'POST',
          body: {
            refreshToken,
            deviceId,
            appVersion: appVersion(),
            ...(emptied === undefined ? {} : { emptied }),
          },
        },
        MobileCheckResponse,
        fetchImpl,
      ),
    me: (accessToken: string) => call('/me', { method: 'GET', accessToken }, MeResponse, fetchImpl),
    // F2: the sync routes (docs/06-api.md §3.2).
    // G4: what waits on the phone goes with the pull, as counts and an age only.
    syncPull: (
      accessToken: string,
      since: string | undefined,
      limit: number,
      status?: FieldStatus,
    ) =>
      call(
        `/sync/pull?${new URLSearchParams({
          ...(since === undefined ? {} : { since }),
          limit: String(limit),
        }).toString()}`,
        {
          method: 'GET',
          accessToken,
          ...(status === undefined
            ? {}
            : { headers: { [FIELD_STATUS_HEADER]: formatFieldStatus(status) } }),
        },
        SyncPullResponse,
        fetchImpl,
      ),
    syncPush: (accessToken: string, batchKey: string, commands: readonly SyncCommand[]) =>
      call(
        '/sync/push',
        {
          method: 'POST',
          accessToken,
          body: { commands },
          headers: { [API_HEADERS.idempotencyKey]: batchKey },
        },
        SyncPushResponse,
        fetchImpl,
      ),
    /**
     * F5: this phone's FCM token for alerts, replaced whenever Firebase changes it, or none.
     * The token is never logged; the office answers only whether one is kept.
     */
    setPushToken: (accessToken: string, pushToken: string | null) =>
      call(
        '/auth/mobile/push-token',
        { method: 'POST', accessToken, body: { pushToken } },
        MobilePushTokenResponse,
        fetchImpl,
      ),
    /**
     * F4: a photo's upload, call by call (docs/06-api.md §3.2a); F5's uploader keeps each step on
     * the photo. First the signed address, keyed by the photo's upload key (its local id until a
     * new file is begun) so the same photo gets the same file.
     */
    async presignPhoto(accessToken: string, photo: PhotoUpload): Promise<ApiResult<SignedUpload>> {
      const signed = await call(
        '/files/presign',
        {
          method: 'POST',
          accessToken,
          body: {
            entityId: photo.entityId,
            purpose: photo.purpose,
            name: photo.name,
            contentType: photo.contentType,
            size: photo.size,
            sha256: photo.sha256,
            // F3: a field photo's place and time, as the phone read them.
            ...(photo.capture === undefined ? {} : { capture: photo.capture }),
          },
          headers: { [API_HEADERS.idempotencyKey]: photo.localId },
        },
        FilePresignResponse,
        fetchImpl,
      );
      return signed.ok
        ? {
            ok: true,
            data: {
              fileId: signed.data.fileId,
              uploadUrl: signed.data.uploadUrl,
              headers: signed.data.headers,
              expiresAt: signed.data.expiresAt,
            },
          }
        : signed;
    },
    /**
     * Then the bytes, from the file on the phone straight to that address (F5: `expo-file-system`'s
     * upload task, binary, never read whole into JavaScript), with exactly the headers the presign
     * answered and never the bearer or the app's own. `onProgress` hears how much is sent. A photo
     * the phone no longer has, or no longer has at its size, answers `photo_missing`, never
     * `offline`: it is that one record's problem, not the signal's. A refusal by the store keeps
     * its status (403: the address ended or was refused, and the uploader begins a new file).
     */
    async sendPhoto(
      signed: SignedUpload,
      photo: Pick<PhotoUpload, 'uri' | 'size'>,
      onProgress?: (sent: number, total: number) => void,
    ): Promise<ApiResult<null>> {
      let file: File;
      try {
        file = new File(photo.uri);
        if (!file.exists || file.size !== photo.size) return { ok: false, reason: PHOTO_MISSING };
      } catch {
        return { ok: false, reason: PHOTO_MISSING };
      }
      try {
        const task = file.createUploadTask(signed.uploadUrl, {
          httpMethod: 'PUT',
          uploadType: UploadType.BINARY_CONTENT,
          headers: { ...signed.headers },
          ...(onProgress === undefined
            ? {}
            : {
                onProgress: (p) => {
                  onProgress(p.bytesSent, p.totalBytes);
                },
              }),
        });
        const put = await task.uploadAsync();
        return put.status >= 200 && put.status < 300
          ? { ok: true, data: null }
          : { ok: false, reason: 'unexpected', status: put.status };
      } catch {
        return { ok: false, reason: 'offline' };
      }
    },
    /**
     * Then the upload marked complete, with the photo's own key, so a repeat after a lost answer
     * is answered as the first was. Answers the office's file id and how it stands (F5: `rejected`
     * when the files sweep refused it first, and the uploader begins a new file).
     */
    async completePhoto(
      accessToken: string,
      fileId: string,
      purpose: PhotoUpload['purpose'],
      key: string,
    ): Promise<ApiResult<{ fileId: string; status: FileCompleteResponse['status'] }>> {
      const completed = await call(
        `/files/${fileId}/complete`,
        {
          method: 'POST',
          accessToken,
          body: { purpose },
          headers: { [API_HEADERS.idempotencyKey]: key },
        },
        FileCompleteResponse,
        fetchImpl,
      );
      return completed.ok
        ? { ok: true, data: { fileId: completed.data.fileId, status: completed.data.status } }
        : completed;
    },
  };
}

export type Api = ReturnType<typeof createApi>;
