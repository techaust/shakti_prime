import { ERROR_HTTP_STATUS, ErrorEnvelope, type ErrorCode } from '@shakti/contracts';
import en from '../messages/en.json';

/**
 * A JSON answer of an `/api/v1` route. `Content-Disposition: attachment` tells a browser that
 * opens the address directly to save the answer rather than render it, so an answer that echoes
 * what a caller sent can never be read as a page (SR1-L9, ASVS 14.4.2); `fetch()` ignores it.
 */
export function apiJson(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-disposition', 'attachment');
  return Response.json(body, { ...init, headers });
}

/** The envelope's body: the code, the catalogue's sentence for its reason, the request id. */
function envelope(code: ErrorCode, requestId: string, details?: { reason: string }) {
  const catalogue: Readonly<Record<string, string>> = en.errors;
  // A reason with its own sentence reads better than the code's general one.
  const message = (details && catalogue[details.reason]) ?? catalogue[code] ?? en.errors.internal;
  return ErrorEnvelope.parse({
    error: { code, message, requestId, ...(details === undefined ? {} : { details }) },
  });
}

/**
 * The error envelope of an `/api/v1` route (docs/06-api.md §1): the code, the catalogue's sentence
 * for its reason (or for the code), the request id, and the HTTP status the code maps to. The one
 * catalogue is English (ADR 0014), and a route handler has no request locale to resolve.
 */
export function apiFailure(
  code: ErrorCode,
  requestId: string,
  details?: { reason: string },
  extraHeaders: Readonly<Record<string, string>> = {},
): Response {
  return apiJson(envelope(code, requestId, details), {
    status: ERROR_HTTP_STATUS[code],
    headers: { 'cache-control': 'no-store', 'x-request-id': requestId, ...extraHeaders },
  });
}

/**
 * 415 for a body that does not say it is JSON (SR1-L9, ASVS 13.2.5): `validation_failed` with the
 * reason `content_type_not_json`, the one answer whose status is not its code's.
 */
export function notJsonFailure(requestId: string): Response {
  return apiJson(envelope('validation_failed', requestId, { reason: 'content_type_not_json' }), {
    status: 415,
    headers: { 'cache-control': 'no-store', 'x-request-id': requestId },
  });
}
