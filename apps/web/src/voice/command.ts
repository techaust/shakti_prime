import {
  IdempotencyKeySchema,
  isDomainError,
  VoiceCommandProposalDto,
  VoiceCommandRequest,
  type ErrorCode,
  type Principal,
} from '@shakti/contracts';
import type { ClientMeta, KeyValue } from '@shakti/domain';
import { apiFailure } from '../api-failure';
import { clientMeta } from '../auth/client-address';
import { countRequest, type CapRule } from '../auth/request-cap';
import { logger } from '../log';
import { declaredTooLarge, readTextWithin, refuseNonJson } from '../request-body';
import { incomingRequestId } from '../request-id';

// Voice Command mode (VC1, docs/03-roadmap-appendix/phase6.md §5, SECURITY §3.4):
// `POST /api/v1/voice/command` takes one spoken request from the voice worker, with the
// session's voice token, and files it through `voice.command.propose` as the session. It files
// proposals and nothing more: no command of the action type runs here, and the answer names no
// person, lead or record, only what the filing came to and the group the page reads itself.

/** A spoken form is a few short fields: well under this. */
export const VOICE_COMMAND_BODY_MAX_BYTES = 2048;

/** Filings one session may make in five minutes: a talk's pace, never a burst. */
export const VOICE_COMMAND_CAP: CapRule = { window: 5 * 60, max: 30 };

const ANSWERED: readonly ErrorCode[] = ['validation_failed', 'forbidden', 'not_found', 'conflict'];

export interface CommandRouteDeps {
  /** The voice principal a token speaks for, while its session is live; undefined otherwise. */
  voicePrincipal: (token: string) => Promise<{ principal: Principal } | undefined>;
  /** Runs `voice.command.propose` as the voice principal, in the session's companies. */
  propose: (
    principal: Principal,
    input: VoiceCommandRequest,
    meta: { requestId: string; client: ClientMeta; idempotencyKey: string },
  ) => Promise<VoiceCommandProposalDto>;
  keyValue: KeyValue;
}

/** The token after `Bearer `, of the characters a JWT uses; undefined for anything else. */
function bearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization');
  return header === null ? undefined : /^Bearer ([\w.~+/=-]{1,4096})$/.exec(header)?.[1];
}

/** `POST /api/v1/voice/command`: one spoken request of a live Command session, filed. */
export async function voiceCommandRoute(
  request: Request,
  deps: CommandRouteDeps,
): Promise<Response> {
  const requestId = incomingRequestId(request.headers);
  const token = bearerToken(request);
  if (token === undefined) return apiFailure('unauthorized', requestId);
  if (declaredTooLarge(request.headers, VOICE_COMMAND_BODY_MAX_BYTES)) {
    return apiFailure('validation_failed', requestId);
  }
  // The turn's own key, so a retry of the same turn files nothing twice.
  const key = IdempotencyKeySchema.safeParse(request.headers.get('idempotency-key') ?? '');
  if (!key.success) return apiFailure('validation_failed', requestId);

  let principal: Principal | undefined;
  try {
    principal = (await deps.voicePrincipal(token))?.principal;
  } catch (error) {
    logger.log('error', 'voice.command_principal_failed', { requestId, error });
    return apiFailure('internal', requestId);
  }
  if (principal === undefined) return apiFailure('unauthorized', requestId);

  try {
    const counted = await countRequest(
      deps.keyValue,
      `voice-command:${principal.voiceSessionId ?? principal.id}`,
      VOICE_COMMAND_CAP,
    );
    if (!counted.allowed) {
      return apiFailure('rate_limited', requestId, undefined, {
        'retry-after': String(counted.retryAfter),
      });
    }
  } catch (error) {
    logger.log('error', 'voice.command_cap_failed', { requestId, error });
    return apiFailure('integration_unavailable', requestId);
  }

  const notJson = refuseNonJson(request, requestId);
  if (notJson !== undefined) return notJson;
  const text = await readTextWithin(request, VOICE_COMMAND_BODY_MAX_BYTES).catch(() => undefined);
  if (text === undefined) return apiFailure('validation_failed', requestId);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return apiFailure('validation_failed', requestId);
  }
  const input = VoiceCommandRequest.safeParse(body);
  if (!input.success) return apiFailure('validation_failed', requestId);

  try {
    const filed = await deps.propose(principal, input.data, {
      requestId,
      client: clientMeta(request.headers),
      idempotencyKey: key.data,
    });
    return Response.json(VoiceCommandProposalDto.parse(filed), {
      headers: { 'cache-control': 'no-store', 'x-request-id': requestId },
    });
  } catch (error) {
    if (isDomainError(error) && ANSWERED.includes(error.code)) {
      const reason = error.details?.reason;
      return apiFailure(error.code, requestId, typeof reason === 'string' ? { reason } : undefined);
    }
    logger.log('error', 'voice.command_failed', { requestId, error });
    return apiFailure('internal', requestId);
  }
}
