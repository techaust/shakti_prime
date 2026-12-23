import {
  API_HEADERS,
  CheckInRequest,
  CheckInResponse,
  CreateExpenseRequest,
  CreateExpenseResponse,
  DomainError,
  IdempotencyKeySchema,
  isDomainError,
  type ErrorCode,
  type ExpenseClaimDto,
  type Principal,
} from '@shakti/contracts';
import {
  checkIn,
  createExpenseClaim,
  executeCommand,
  submitExpenseClaim,
  type ClientMeta,
  type ExecuteOptions,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { apiFailure } from '../api-failure';
import { withBearerOrSession, type BearerOrSessionDeps } from '../auth/bearer-or-session';
import { clientMeta } from '../auth/client-address';
import { logger } from '../log';
import { declaredTooLarge, readTextWithin, refuseNonJson } from '../request-body';

/**
 * The field app's capture routes (docs/06-api.md §3.2, docs/03-roadmap-appendix/phase4.md §8.5):
 * `POST /api/v1/attendance/check-in` and `POST /api/v1/expenses`, for the field app's bearer and
 * the web session alike, each through `executeCommand()` as the person. A check-in outside the
 * geofence is recorded and marked for review, never refused. Nothing of a position, an amount or
 * a file is logged.
 */

/** A check-in is a few short fields. */
export const CHECK_IN_BODY_MAX_BYTES = 4 * 1024;
/** A claim of 30 lines, each with a description of up to 200 characters. */
export const EXPENSES_BODY_MAX_BYTES = 32 * 1024;

export interface CaptureRouteDeps extends BearerOrSessionDeps {
  /** The command options: the audit client, the outbox nudge, the idempotency key. */
  options: (meta: { client: ClientMeta }, idempotencyKey?: string) => ExecuteOptions;
}

/** The codes a command may answer that these routes pass on; anything else is `internal`. */
const DOMAIN_ANSWERS: readonly ErrorCode[] = [
  'validation_failed',
  'forbidden',
  'not_found',
  'conflict',
];

function answer(body: unknown, requestId: string): Response {
  return Response.json(body, {
    headers: { 'cache-control': 'no-store', 'x-request-id': requestId },
  });
}

function domainFailure(error: unknown, requestId: string, event: string): Response {
  if (isDomainError(error) && DOMAIN_ANSWERS.includes(error.code)) {
    const reason = error.details?.reason;
    return apiFailure(error.code, requestId, typeof reason === 'string' ? { reason } : undefined);
  }
  logger.log('error', event, { requestId, error });
  return apiFailure('internal', requestId);
}

type Body =
  { ok: true; body: unknown; key: string | undefined } | { ok: false; response: Response };

/** The body as JSON within its cap, and the call's `Idempotency-Key` when it sends one. */
async function readBody(request: Request, maxBytes: number, requestId: string): Promise<Body> {
  const refused = { ok: false as const, response: apiFailure('validation_failed', requestId) };
  const rawKey = request.headers.get(API_HEADERS.idempotencyKey);
  const key = rawKey === null ? undefined : IdempotencyKeySchema.safeParse(rawKey);
  if (key?.success === false) return refused;
  const notJson = refuseNonJson(request, requestId);
  if (notJson !== undefined) return { ok: false, response: notJson };
  if (declaredTooLarge(request.headers, maxBytes)) return refused;
  const text = await readTextWithin(request, maxBytes).catch(() => undefined);
  if (text === undefined) return refused;
  try {
    return { ok: true, body: JSON.parse(text) as unknown, key: key?.data };
  } catch {
    return refused;
  }
}

/**
 * A key of its own for one step of a call that runs two commands, derived from the call's key so
 * the same call sent again replays both steps (a version-8 UUID of the key and the step).
 */
export function stepKey(key: string, step: string): string {
  const hex = createHash('sha256').update(`${key}\n${step}`).digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/** `POST /api/v1/attendance/check-in`: a check-in or check-out, recorded whatever its distance. */
export function checkInRoute(request: Request, deps: CaptureRouteDeps): Promise<Response> {
  return withBearerOrSession(
    request,
    deps,
    'attendance.check_in_failed',
    async (principal, requestId) => {
      const read = await readBody(request, CHECK_IN_BODY_MAX_BYTES, requestId);
      if (!read.ok) return read.response;
      const input = CheckInRequest.safeParse(read.body);
      if (!input.success) return apiFailure('validation_failed', requestId);
      try {
        const event = await executeCommand(
          principal,
          { entityIds: principal.entityIds, requestId },
          checkIn,
          input.data,
          deps.options({ client: clientMeta(request.headers) }, read.key),
        );
        return answer(
          CheckInResponse.parse({
            id: event.id,
            recordedAt: event.recordedAt,
            withinGeofence: event.withinGeofence,
            distanceM: event.distanceM,
            needsReview: event.needsReview,
          }),
          requestId,
        );
      } catch (error) {
        return domainFailure(error, requestId, 'attendance.check_in_failed');
      }
    },
  );
}

/**
 * The claim the call names, as stored, has exactly the call's lines: an id already used for a
 * draft with other lines (one the phone pushed, or one made on the web) is refused, never filed
 * with the call's lines silently dropped.
 */
function sameLines(stored: ExpenseClaimDto, input: CreateExpenseRequest): boolean {
  if (stored.lines.length !== input.lines.length) return false;
  const byId = new Map(stored.lines.map((line) => [line.id, line]));
  return input.lines.every((line) => {
    const kept = byId.get(line.id);
    return (
      kept?.category === line.category &&
      kept.spentOn === line.spentOn &&
      Number(kept.amount) === Number(line.amount) &&
      kept.description === line.description &&
      kept.receiptFileId === line.receiptFileId &&
      kept.projectId === input.projectId
    );
  });
}

/** Makes the claim a draft with its lines, then submits it, each step once by the call's key. */
async function fileClaim(
  principal: Principal,
  request: Request,
  deps: CaptureRouteDeps,
  input: CreateExpenseRequest,
  key: string | undefined,
  requestId: string,
): Promise<ExpenseClaimDto> {
  const client = clientMeta(request.headers);
  const draft = await executeCommand(
    principal,
    { entityIds: principal.entityIds, requestId },
    createExpenseClaim,
    {
      id: input.id,
      entityId: input.entityId,
      lines: input.lines.map((line) => ({
        id: line.id,
        category: line.category,
        spentOn: line.spentOn,
        amount: line.amount,
        description: line.description,
        receiptFileId: line.receiptFileId,
        projectId: input.projectId,
      })),
    },
    deps.options({ client }, key === undefined ? undefined : stepKey(key, 'create')),
  );
  if (!sameLines(draft, input)) {
    throw new DomainError('conflict', `claim ${draft.id} is stored with other lines`, {
      reason: 'expense_claim_lines_differ',
    });
  }
  // The same claim sent again after its answer was lost: already submitted, nothing more to do.
  if (draft.state !== 'draft') return draft;
  return executeCommand(
    principal,
    { entityIds: principal.entityIds, requestId },
    submitExpenseClaim,
    { id: draft.id, entityId: draft.entityId },
    deps.options({ client }, key === undefined ? undefined : stepKey(key, 'submit')),
  );
}

/**
 * `POST /api/v1/expenses`: a claim with a receipt on every line, made and submitted for approval
 * in one call.
 */
export function expensesRoute(request: Request, deps: CaptureRouteDeps): Promise<Response> {
  return withBearerOrSession(
    request,
    deps,
    'expenses.create_failed',
    async (principal, requestId) => {
      const read = await readBody(request, EXPENSES_BODY_MAX_BYTES, requestId);
      if (!read.ok) return read.response;
      const input = CreateExpenseRequest.safeParse(read.body);
      if (!input.success) return apiFailure('validation_failed', requestId);
      try {
        const claim = await fileClaim(principal, request, deps, input.data, read.key, requestId);
        return answer(
          CreateExpenseResponse.parse({
            id: claim.id,
            state: 'submitted',
            total: claim.total,
            overLimitLineIds: claim.lines.filter((l) => l.overLimit).map((l) => l.id),
          }),
          requestId,
        );
      } catch (error) {
        return domainFailure(error, requestId, 'expenses.create_failed');
      }
    },
  );
}
