/**
 * The settings the journeys' production server starts with, shared by playwright.config.ts's own
 * server and e2e:snap's (snap-in-linux.ts), so the two serve the same pages: a local production
 * run (apps/web/src/auth/deps.ts), the stand-in AI transport, so the Knowledge Vault indexes and
 * searches without a key, and LiveKit named with phrases no service accepts, so /voice offers a
 * talk; its journey answers the session route itself and puts a fake room in the browser
 * (voice.spec.ts); a phrase for a WhatsApp quote's Accept button, so a quote can be sent on
 * WhatsApp (whatsapp-quotes.spec.ts); and .env.example's field key of 32 zero bytes, so a value
 * that is sealed (a Tally connector's key, tally.spec.ts) can be; and the webhook routes' phrases,
 * low-entropy test ones as `src/webhooks/signed-deliveries.ts` has them, so a journey sends a real
 * delivery signed with them (webhooks.spec.ts). CI's journeys job sets the same values (ci.yml),
 * which `e2e/support/ci-journeys.test.ts` checks.
 */
export const JOURNEY_SERVER_ENV = {
  BOS_ENVIRONMENT: 'local',
  AI_TRANSPORT: 'fake',
  LIVEKIT_URL: 'wss://livekit.journeys.invalid',
  LIVEKIT_API_KEY: 'journeys livekit key',
  LIVEKIT_API_SECRET: 'journeys livekit secret, accepted by no livekit project',
  WHATSAPP_BUTTON_SECRET: 'journeys whatsapp button phrase, accepted nowhere else',
  FIELD_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  WHATSAPP_APP_SECRET: 'journeys whatsapp app phrase, accepted nowhere else',
  WHATSAPP_VERIFY_TOKEN: 'journeys whatsapp verify phrase, accepted nowhere else',
  META_LEADGEN_APP_SECRET: 'journeys lead ads app phrase, accepted nowhere else',
  META_LEADGEN_VERIFY_TOKEN: 'journeys lead ads verify phrase, accepted nowhere else',
  GOOGLE_LEADFORM_KEY: 'journeys google form phrase, accepted nowhere else',
  EXOTEL_CALLBACK_SECRET: 'journeys exotel callback phrase, accepted nowhere else',
  // A path segment of the address Exotel calls, so without spaces.
  EXOTEL_INCOMING_SECRET: 'journeys-exotel-incoming-path',
} as const;

/**
 * The file in apps/web that holds the journeys' server's output, kept by whoever starts it:
 * playwright.config.ts, `e2e:snap` and CI's journeys job. A journey reads its own mail there
 * (`e2e/support/mail.ts`).
 */
export const SERVER_LOG = 'next.log';
