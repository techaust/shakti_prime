import type { WebhookErrorCode, WebhookNote, WebhookProvider } from '@shakti/contracts';
import type { WebhookPayload } from './contracts';
import { handleGoogleLeadform, handleMetaLeadgen } from './lead-forms';
import { handleExotelIncoming } from './exotel-incoming';
import { handleExotelStatus } from './exotel-status';
import { handleLiveKit } from './livekit';

/** What a handler is told besides the payload. */
export interface WebhookHandlerContext {
  /** The `webhook_inbox` row: an idempotency key for whatever the handler records. */
  inboxId: string;
  requestId: string;
  /** Which try this is, from 1. */
  attempts: number;
}

/** The systems of which one delivery may be of several companies, so that it is filed under none. */
type OfSeveralCompanies = 'meta_whatsapp' | 'livekit';

/**
 * The outcome of a handler: the company the delivery belongs to, when it names one, recorded on
 * the row, and a code the row keeps. A handler makes each item it records idempotent by the
 * provider's own id, since a delivery is processed once but its items may arrive again in another
 * delivery.
 * - With `failed`, why it was set aside for good (a lead form nobody has connected yet), shown on
 *   Integration health's failed list with Process again. Any code asks for a person.
 * - Handled, a note of `WEBHOOK_NOTES`, whose table says what the page of the connections makes of
 *   it. One that reached no company has to say why: without a word it would count as a message
 *   that went through, and what a customer sent would be lost under a Yes.
 */
export type WebhookHandled<P extends WebhookProvider = WebhookProvider> =
  | { entityId: number; code?: WebhookNote; failed?: false }
  | { entityId: null; code: WebhookNote; failed?: false }
  | { entityId: number | null; code: WebhookErrorCode; failed: true }
  | (P extends OfSeveralCompanies ? { entityId: null; code?: undefined; failed?: false } : never);

/**
 * A provider's handler (docs/03-roadmap-appendix/phase2.md §5.1). It acts only through domain
 * commands as its principal; a thrown error is retried by QStash, and the last retry's failure
 * fails the row (`handler_failed`). Payloads are untrusted provider data, already read by the
 * provider's contract.
 */
export type WebhookHandler<P extends WebhookProvider> = (
  payload: WebhookPayload<P>,
  context: WebhookHandlerContext,
) => Promise<WebhookHandled<P>>;

export type WebhookHandlers = { readonly [P in WebhookProvider]?: WebhookHandler<P> };

/**
 * The handler of each provider. A provider without one has its rows stored and marked processed
 * with the code `no_handler` until the slice that handles it (W1, I1, T3, T4, V2) adds its line
 * here. I1 handles the Lead Ads and Google lead forms (`./lead-forms.ts`).
 */
export const WEBHOOK_HANDLERS: WebhookHandlers = {
  // WhatsApp (W1, docs/03-roadmap-appendix/phase2.md §6.1): messages, statuses, template events
  // and quality updates. Its dependencies are read when a delivery comes, never at import time.
  meta_whatsapp: async (payload, context) => {
    const { whatsappHandler } = await import('./whatsapp');
    const { whatsappHandlerDeps } = await import('./whatsapp-deps');
    return whatsappHandler(whatsappHandlerDeps())(payload, context);
  },
  meta_leadgen: handleMetaLeadgen,
  google_leadform: handleGoogleLeadform,
  // T3: a click-to-dial call's status and recording (docs/03-roadmap-appendix/phase2.md §6.3).
  exotel_status: handleExotelStatus,
  // T4: a customer's call to a company's IVR or missed-call number, passed through by Exotel's
  // Passthru applet (docs/03-roadmap-appendix/phase2.md §7.4).
  exotel_incoming: handleExotelIncoming,
  // V2: a voice session's end, spend, turn timings and Teach files (docs/03-roadmap-appendix/phase2.md §7.5).
  livekit: handleLiveKit,
};
