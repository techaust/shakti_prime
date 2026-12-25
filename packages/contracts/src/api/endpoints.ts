import type { z } from 'zod';
import type { ErrorCode } from '../errors';
import {
  IntegrationHealthQuery,
  IntegrationHealthResponse,
  IntegrationReplayRequest,
  IntegrationReplayResponse,
} from './admin-integrations';
import { CheckInRequest, CheckInResponse } from './attendance';
import { WebhookAck } from './common';
import {
  ConnectorBatchRequest,
  ConnectorBatchResponse,
  ConnectorCursorQuery,
  ConnectorCursorResponse,
  ConnectorHeartbeatRequest,
  ConnectorHeartbeatResponse,
  ConnectorReleaseResponse,
  ConnectorSnapshotRequest,
  ConnectorSnapshotResponse,
} from './connector';
import { CreateExpenseRequest, CreateExpenseResponse } from './expenses';
import {
  FileCompleteParams,
  FileCompleteRequest,
  FileCompleteResponse,
  FilePresignRequest,
  FilePresignResponse,
} from './files';
import { HealthResponse, ReadyResponse } from './health';
import { IngestHealthResponse, IngestLeadRequest, IngestLeadResponse } from './ingest';
import { MeResponse } from './me';
import {
  MobileCheckRequest,
  MobileCheckResponse,
  MobileRefreshRequest,
  MobileRefreshResponse,
  MobilePushTokenRequest,
  MobilePushTokenResponse,
  MobileRevokeRequest,
  MobileRevokeResponse,
  MobileSecondFactorRequest,
  MobileTokenRequest,
  MobileTokenResponse,
} from './mobile-auth';
import { AskInput, AskStreamEvent } from '../ask';
import { ScreenPopDto } from '../commands/calls/inbound';
import { RealtimeTokenRequest, RealtimeTokenResponse } from './realtime';
import { SyncPullQuery, SyncPullResponse, SyncPushRequest, SyncPushResponse } from './sync';
import {
  VoiceRecordingCompleteRequest,
  VoiceRecordingCompleteResponse,
  VoiceRecordingRequest,
  VoiceSessionRequest,
  VoiceSessionResponse,
  VoiceTokenRequest,
  VoiceTokenResponse,
} from './voice';
import { VoiceCommandProposalDto, VoiceCommandRequest } from '../commands/voice/commands';
import {
  ExotelCallStatusWebhook,
  ExotelIncomingParams,
  ExotelIncomingWebhook,
} from './webhooks-exotel';
import { GoogleLeadFormWebhook } from './webhooks-google';
import { LiveKitWebhook } from './webhooks-livekit';
import { MetaLeadgenWebhook, MetaVerifyQuery, WhatsAppWebhook } from './webhooks-meta';
import {
  AgentRunJob,
  AgentRunParams,
  AgentRunResult,
  EmbeddingsIndexJob,
  EmbeddingsIndexResult,
  MessagingSendJob,
  MessagingSendResult,
  NotifyJob,
  NotifyResult,
  OutboxEventDelivery,
  OutboxFailureCallback,
  OutboxFailureResult,
  OutboxEventParams,
  OutboxEventResult,
  PdfRenderJob,
  PdfRenderResult,
  SttTranscribeJob,
  SttTranscribeResult,
  WebhookProcessJob,
  WebhookProcessResult,
} from './worker-jobs';
import {
  ImportCommitWorkerBody,
  ImportCommitWorkerResponse,
  OutboxPublishResponse,
} from './workers';

/** How a caller proves who it is (docs/06-api.md §2). */
export type ApiAuth =
  | 'none'
  | 'credentials'
  | 'refresh_token'
  | 'bearer'
  /** The bearer, or the phone's own refresh token in the body when it has none (sign-out). */
  | 'bearer_or_refresh_token'
  | 'session_or_bearer'
  | 'session'
  /** The screen-pop's ticket in `x-ringing-ticket`, then the session when a call is waiting. */
  | 'ringing_ticket'
  | 'ingest_key'
  | 'provider_signature'
  | 'connector_hmac'
  | 'qstash_signature';

export interface ApiEndpoint {
  method: 'GET' | 'POST';
  /** Path under `/api/v1`, with `:param` placeholders. */
  path: string;
  auth: ApiAuth;
  /** A mutating call from the field app or the connector sends `Idempotency-Key`. */
  idempotencyKey: boolean;
  params?: z.core.$ZodType;
  query?: z.core.$ZodType;
  request?: z.core.$ZodType;
  /** `text` for a plain-text answer (the WhatsApp handshake echoes the challenge). */
  response: z.core.$ZodType | 'text';
  /** Codes of the error envelope this route can answer with, besides `internal`. */
  errors: readonly ErrorCode[];
}

const AUTHED: readonly ErrorCode[] = ['unauthorized', 'forbidden', 'rate_limited'];

/**
 * A provider webhook (docs/06-api.md §3.4): `validation_failed` for a body over the route's cap,
 * `unauthorized` for a failed check, `integration_unavailable` while the provider's secret or the
 * receiver's connection is not set (docs/03-roadmap-appendix/phase2.md §2, question 13) or the
 * database does not answer.
 */
const WEBHOOK_ERRORS: readonly ErrorCode[] = [
  'validation_failed',
  'unauthorized',
  'integration_unavailable',
];

/**
 * A worker answers `unauthorized` for a bad QStash signature, `validation_failed` for a body that
 * does not parse (not retried), and `integration_unavailable` for a failure QStash retries.
 */
const WORKER_ERRORS: readonly ErrorCode[] = [
  'validation_failed',
  'unauthorized',
  'integration_unavailable',
];

/**
 * Every `/api/v1` route with its contract (docs/06-api.md §3). A route handler parses with these
 * schemas and nothing else; the contract tests hold a recorded example for each entry.
 */
export const API_ENDPOINTS = {
  'auth.mobile.token': {
    method: 'POST',
    path: '/auth/mobile/token',
    auth: 'credentials',
    idempotencyKey: false,
    request: MobileTokenRequest,
    response: MobileTokenResponse,
    // The field app's key pair not set here (F1).
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  'auth.mobile.refresh': {
    method: 'POST',
    path: '/auth/mobile/refresh',
    auth: 'refresh_token',
    idempotencyKey: false,
    request: MobileRefreshRequest,
    response: MobileRefreshResponse,
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  // SR1-M1: the authenticator code again, every 12 hours, for a person with an app.
  'auth.mobile.second_factor': {
    method: 'POST',
    path: '/auth/mobile/second-factor',
    auth: 'refresh_token',
    idempotencyKey: false,
    request: MobileSecondFactorRequest,
    response: MobileTokenResponse,
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  'auth.mobile.revoke': {
    method: 'POST',
    path: '/auth/mobile/revoke',
    auth: 'bearer_or_refresh_token',
    idempotencyKey: false,
    request: MobileRevokeRequest,
    response: MobileRevokeResponse,
    // Every bearer route refuses an old app (`app_update_required`) and a suspended person, and
    // answers `integration_unavailable` while the field app has no key pair here.
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  // fu-phone-empty: whether this phone's sign-in has ended, and whether it is to empty itself.
  // The one mobile route that serves an app below the oldest version, and it signs nothing, so it
  // needs no key pair; `integration_unavailable` is its caps' store out of reach.
  'auth.mobile.check': {
    method: 'POST',
    path: '/auth/mobile/check',
    auth: 'refresh_token',
    idempotencyKey: false,
    request: MobileCheckRequest,
    response: MobileCheckResponse,
    errors: ['validation_failed', 'rate_limited', 'integration_unavailable'],
  },
  // F5: the phone's FCM token for alerts, replaced whenever Firebase changes it.
  'auth.mobile.push_token': {
    method: 'POST',
    path: '/auth/mobile/push-token',
    auth: 'bearer',
    idempotencyKey: false,
    request: MobilePushTokenRequest,
    response: MobilePushTokenResponse,
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  me: {
    method: 'GET',
    path: '/me',
    auth: 'bearer',
    idempotencyKey: false,
    response: MeResponse,
    errors: ['unauthorized', 'forbidden', 'rate_limited', 'integration_unavailable'],
  },
  'realtime.token': {
    method: 'POST',
    path: '/realtime/token',
    auth: 'session_or_bearer',
    idempotencyKey: false,
    request: RealtimeTokenRequest,
    response: RealtimeTokenResponse,
    // A body with any field; signing keys or the issuer not configured (realtime/handlers.ts).
    errors: ['validation_failed', ...AUTHED, 'integration_unavailable'],
  },
  // The screen-pop's poll (docs/03-roadmap-appendix/phase2.md §7.4): 204 with no body while
  // nothing rings; the example is a call that is waiting.
  'calls.ringing': {
    method: 'GET',
    path: '/calls/ringing',
    auth: 'ringing_ticket',
    idempotencyKey: false,
    response: ScreenPopDto,
    errors: ['unauthorized', 'forbidden', 'integration_unavailable'],
  },
  // One question to Ask the Business (docs/03-roadmap-appendix/phase2.md §6.5): the response is a
  // stream of `AskStreamEvent` lines; the example is its last line. The key answers a repeated
  // question from its record. A failure once the stream has begun is its last line instead.
  ask: {
    method: 'POST',
    path: '/ask',
    auth: 'session_or_bearer',
    idempotencyKey: true,
    request: AskInput,
    response: AskStreamEvent,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'integration_unavailable'],
  },
  'voice.session': {
    method: 'POST',
    path: '/voice/session',
    auth: 'session',
    idempotencyKey: false,
    request: VoiceSessionRequest,
    response: VoiceSessionResponse,
    errors: ['validation_failed', ...AUTHED, 'integration_unavailable'],
  },
  // The voice worker's token for its live session, refreshed before it expires.
  'voice.token': {
    method: 'POST',
    path: '/voice/token',
    auth: 'bearer',
    idempotencyKey: false,
    request: VoiceTokenRequest,
    response: VoiceTokenResponse,
    errors: ['validation_failed', ...AUTHED, 'integration_unavailable'],
  },
  // A Teach session's recording, uploaded by the worker straight to the file store, then filed.
  'voice.recording': {
    method: 'POST',
    path: '/voice/recording',
    auth: 'bearer',
    idempotencyKey: false,
    request: VoiceRecordingRequest,
    response: FilePresignResponse,
    errors: ['validation_failed', ...AUTHED, 'conflict', 'integration_unavailable'],
  },
  'voice.recording.complete': {
    method: 'POST',
    path: '/voice/recording/complete',
    auth: 'bearer',
    idempotencyKey: false,
    request: VoiceRecordingCompleteRequest,
    response: VoiceRecordingCompleteResponse,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'conflict', 'integration_unavailable'],
  },
  // VC1: a Command session's spoken request, filed as proposals the person confirms on screen.
  'voice.command': {
    method: 'POST',
    path: '/voice/command',
    auth: 'bearer',
    idempotencyKey: true,
    request: VoiceCommandRequest,
    response: VoiceCommandProposalDto,
    errors: ['validation_failed', ...AUTHED, 'conflict', 'integration_unavailable'],
  },
  'sync.pull': {
    method: 'GET',
    path: '/sync/pull',
    auth: 'bearer',
    idempotencyKey: false,
    query: SyncPullQuery,
    response: SyncPullResponse,
    errors: ['validation_failed', ...AUTHED, 'integration_unavailable'],
  },
  'sync.push': {
    method: 'POST',
    path: '/sync/push',
    auth: 'bearer',
    idempotencyKey: true,
    request: SyncPushRequest,
    response: SyncPushResponse,
    errors: ['validation_failed', ...AUTHED, 'conflict', 'integration_unavailable'],
  },
  // The web session today; the field app's bearer tokens are accepted once they exist.
  'files.presign': {
    method: 'POST',
    path: '/files/presign',
    auth: 'session_or_bearer',
    idempotencyKey: true,
    request: FilePresignRequest,
    response: FilePresignResponse,
    errors: ['validation_failed', ...AUTHED, 'conflict', 'integration_unavailable'],
  },
  'files.complete': {
    method: 'POST',
    path: '/files/:id/complete',
    auth: 'session_or_bearer',
    idempotencyKey: true,
    params: FileCompleteParams,
    request: FileCompleteRequest,
    response: FileCompleteResponse,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'conflict', 'integration_unavailable'],
  },
  'attendance.checkIn': {
    method: 'POST',
    path: '/attendance/check-in',
    auth: 'session_or_bearer',
    idempotencyKey: true,
    request: CheckInRequest,
    response: CheckInResponse,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'conflict'],
  },
  'expenses.create': {
    method: 'POST',
    path: '/expenses',
    auth: 'session_or_bearer',
    idempotencyKey: true,
    request: CreateExpenseRequest,
    response: CreateExpenseResponse,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'conflict'],
  },
  'ingest.leads': {
    method: 'POST',
    path: '/ingest/leads',
    auth: 'ingest_key',
    idempotencyKey: true,
    request: IngestLeadRequest,
    response: IngestLeadResponse,
    errors: [
      'validation_failed',
      'unauthorized',
      'forbidden',
      'rate_limited',
      'integration_unavailable',
    ],
  },
  'ingest.health': {
    method: 'GET',
    path: '/ingest/health',
    auth: 'ingest_key',
    idempotencyKey: false,
    response: IngestHealthResponse,
    errors: ['unauthorized', 'integration_unavailable'],
  },
  'webhooks.whatsapp.verify': {
    method: 'GET',
    path: '/webhooks/meta/whatsapp',
    auth: 'provider_signature',
    idempotencyKey: false,
    query: MetaVerifyQuery,
    response: 'text',
    errors: ['forbidden', 'integration_unavailable'],
  },
  'webhooks.whatsapp': {
    method: 'POST',
    path: '/webhooks/meta/whatsapp',
    auth: 'provider_signature',
    idempotencyKey: false,
    request: WhatsAppWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.leadgen.verify': {
    method: 'GET',
    path: '/webhooks/meta/leadgen',
    auth: 'provider_signature',
    idempotencyKey: false,
    query: MetaVerifyQuery,
    response: 'text',
    errors: ['forbidden', 'integration_unavailable'],
  },
  'webhooks.leadgen': {
    method: 'POST',
    path: '/webhooks/meta/leadgen',
    auth: 'provider_signature',
    idempotencyKey: false,
    request: MetaLeadgenWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.google': {
    method: 'POST',
    path: '/webhooks/google/leadform',
    auth: 'provider_signature',
    idempotencyKey: false,
    request: GoogleLeadFormWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.exotel.status': {
    method: 'POST',
    path: '/webhooks/exotel/call-status',
    auth: 'provider_signature',
    idempotencyKey: false,
    request: ExotelCallStatusWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.exotel.incoming.get': {
    method: 'GET',
    path: '/webhooks/exotel/incoming/:secret',
    auth: 'provider_signature',
    idempotencyKey: false,
    params: ExotelIncomingParams,
    query: ExotelIncomingWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.exotel.incoming': {
    method: 'POST',
    path: '/webhooks/exotel/incoming/:secret',
    auth: 'provider_signature',
    idempotencyKey: false,
    params: ExotelIncomingParams,
    request: ExotelIncomingWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'webhooks.livekit': {
    method: 'POST',
    path: '/webhooks/livekit',
    auth: 'provider_signature',
    idempotencyKey: false,
    request: LiveKitWebhook,
    response: WebhookAck,
    errors: WEBHOOK_ERRORS,
  },
  'connector.heartbeat': {
    method: 'POST',
    path: '/connector/tally/heartbeat',
    auth: 'connector_hmac',
    idempotencyKey: false,
    request: ConnectorHeartbeatRequest,
    response: ConnectorHeartbeatResponse,
    errors: ['validation_failed', 'unauthorized', 'rate_limited'],
  },
  'connector.batches': {
    method: 'POST',
    path: '/connector/tally/batches',
    auth: 'connector_hmac',
    idempotencyKey: true,
    request: ConnectorBatchRequest,
    response: ConnectorBatchResponse,
    errors: ['validation_failed', 'unauthorized', 'forbidden', 'conflict', 'rate_limited'],
  },
  'connector.snapshot': {
    method: 'POST',
    path: '/connector/tally/snapshot',
    auth: 'connector_hmac',
    idempotencyKey: true,
    request: ConnectorSnapshotRequest,
    response: ConnectorSnapshotResponse,
    errors: ['validation_failed', 'unauthorized', 'forbidden', 'conflict', 'rate_limited'],
  },
  'connector.cursor': {
    method: 'GET',
    path: '/connector/tally/cursor',
    auth: 'connector_hmac',
    idempotencyKey: false,
    query: ConnectorCursorQuery,
    response: ConnectorCursorResponse,
    errors: ['validation_failed', 'unauthorized', 'forbidden', 'rate_limited'],
  },
  'connector.release': {
    method: 'GET',
    path: '/connector/tally/release',
    auth: 'connector_hmac',
    idempotencyKey: false,
    response: ConnectorReleaseResponse,
    errors: ['unauthorized', 'not_found', 'rate_limited'],
  },
  'workers.outbox.publish': {
    method: 'POST',
    path: '/workers/outbox/publish',
    auth: 'qstash_signature',
    idempotencyKey: false,
    response: OutboxPublishResponse,
    errors: ['unauthorized', 'integration_unavailable'],
  },
  'workers.imports.commit': {
    method: 'POST',
    path: '/workers/imports/commit',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: ImportCommitWorkerBody,
    response: ImportCommitWorkerResponse,
    // `validation_failed` for a signed body that is not an `ImportCommitWorkerBody`.
    errors: ['validation_failed', 'unauthorized', 'forbidden', 'integration_unavailable'],
  },
  'workers.outbox.failed': {
    method: 'POST',
    path: '/workers/outbox/failed',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: OutboxFailureCallback,
    response: OutboxFailureResult,
    errors: WORKER_ERRORS,
  },
  'workers.outbox.event': {
    method: 'POST',
    path: '/workers/outbox/:type',
    auth: 'qstash_signature',
    idempotencyKey: false,
    params: OutboxEventParams,
    request: OutboxEventDelivery,
    response: OutboxEventResult,
    // `not_found` for a type no worker handles; a worker's own refusal answers its code, and all
    // but `validation_failed`, `forbidden` and `not_found` are retried.
    errors: [...WORKER_ERRORS, 'not_found', 'forbidden', 'conflict', 'rate_limited', 'internal'],
  },
  'workers.messaging.send': {
    method: 'POST',
    path: '/workers/messaging/send',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: MessagingSendJob,
    response: MessagingSendResult,
    // `rate_limited` for a chat over its hourly limit, delivered again later.
    errors: [...WORKER_ERRORS, 'rate_limited'],
  },
  'workers.pdf.render': {
    method: 'POST',
    path: '/workers/pdf/render',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: PdfRenderJob,
    response: PdfRenderResult,
    errors: WORKER_ERRORS,
  },
  'workers.agents.run': {
    method: 'POST',
    path: '/workers/agents/:agent',
    auth: 'qstash_signature',
    idempotencyKey: false,
    params: AgentRunParams,
    request: AgentRunJob,
    response: AgentRunResult,
    errors: WORKER_ERRORS,
  },
  'workers.stt.transcribe': {
    method: 'POST',
    path: '/workers/stt/transcribe',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: SttTranscribeJob,
    response: SttTranscribeResult,
    errors: WORKER_ERRORS,
  },
  'workers.embeddings.index': {
    method: 'POST',
    path: '/workers/embeddings/index',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: EmbeddingsIndexJob,
    response: EmbeddingsIndexResult,
    errors: WORKER_ERRORS,
  },
  'workers.notify': {
    method: 'POST',
    path: '/workers/notify',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: NotifyJob,
    response: NotifyResult,
    errors: WORKER_ERRORS,
  },
  'workers.webhooks.process': {
    method: 'POST',
    path: '/workers/webhooks/process',
    auth: 'qstash_signature',
    idempotencyKey: false,
    request: WebhookProcessJob,
    response: WebhookProcessResult,
    errors: WORKER_ERRORS,
  },
  'admin.integrations': {
    method: 'GET',
    path: '/admin/integrations',
    auth: 'session',
    idempotencyKey: false,
    query: IntegrationHealthQuery,
    response: IntegrationHealthResponse,
    errors: ['validation_failed', ...AUTHED],
  },
  'admin.integrations.replay': {
    method: 'POST',
    path: '/admin/integrations/replay',
    auth: 'session',
    idempotencyKey: false,
    request: IntegrationReplayRequest,
    response: IntegrationReplayResponse,
    errors: ['validation_failed', ...AUTHED, 'not_found', 'conflict'],
  },
  health: {
    method: 'GET',
    path: '/health',
    auth: 'none',
    idempotencyKey: false,
    response: HealthResponse,
    errors: [],
  },
  'health.ready': {
    method: 'GET',
    path: '/health/ready',
    auth: 'none',
    idempotencyKey: false,
    response: ReadyResponse,
    // 503 when a dependency is down, naming none (the checks are logged); 429 past the cap.
    errors: ['integration_unavailable', 'rate_limited'],
  },
} as const satisfies Record<string, ApiEndpoint>;

export type ApiEndpointId = keyof typeof API_ENDPOINTS;
