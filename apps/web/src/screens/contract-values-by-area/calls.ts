import type {
  CallTranscriptFailure,
  CopilotFact,
  CopilotNoteKind,
  CopilotOutcomeAgreement,
  CopilotTemplateOccasion,
  DialPurpose,
  InboundCallSeries,
  ProviderCallStatus,
  VoiceCommandState,
  VoiceSessionMode,
} from '@shakti/contracts';

// Calls, the Caller Co-pilot and voice: the contract values browser code reads (see `contract-values.ts`).

/** Why a call is made (`CALL_PURPOSES`): selling, or about something the customer asked for. */
export const CALL_PURPOSE_VALUES = [
  'promotional',
  'service',
] as const satisfies readonly DialPurpose[];

/** What a Caller Co-pilot note is (`COPILOT_NOTE_KINDS`): a brief, or a call's summary. */
export const COPILOT_NOTE_KIND_VALUES = [
  'brief',
  'call_summary',
] as const satisfies readonly CopilotNoteKind[];

/** The qualification facts the Caller Co-pilot hears in a call (`COPILOT_FACTS`), in order. */
export const COPILOT_FACT_VALUES = [
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
] as const satisfies readonly CopilotFact[];

/** How a call summary's outcome compares with the logged call (`COPILOT_OUTCOME_AGREEMENTS`). */
export const COPILOT_OUTCOME_AGREEMENT_VALUES = [
  'agree',
  'disagree',
  'pending',
  'none',
] as const satisfies readonly CopilotOutcomeAgreement[];

/** Why the Caller Co-pilot proposes a WhatsApp template (`COPILOT_TEMPLATE_OCCASIONS`). */
export const TEMPLATE_OCCASION_VALUES = [
  'nurture',
  'quote_expiry',
] as const satisfies readonly CopilotTemplateOccasion[];

/** Where a click-to-dial call stands (`PROVIDER_CALL_STATUSES`), first to last. */
export const PROVIDER_CALL_STATUS_VALUES = [
  'dialling',
  'ringing',
  'in_progress',
  'completed',
  'no_answer',
  'busy',
  'failed',
  'canceled',
] as const satisfies readonly ProviderCallStatus[];

/** The lines a customer calls a company on (`INBOUND_CALL_SERIES`): the IVR and the missed-call number. */
export const INBOUND_CALL_SERIES_VALUES = [
  'ivr',
  'missed_call',
] as const satisfies readonly InboundCallSeries[];

/** The modes of a Talk to Shakti session (`VOICE_SESSION_MODES`). */
export const VOICE_SESSION_MODE_VALUES = [
  'teach',
  'ask',
  // VC1 Voice Command mode
  'command',
] as const satisfies readonly VoiceSessionMode[];

// VC1 Voice Command mode
/** The states of a spoken task's proposal (`voice_command` machine). */
export const VOICE_COMMAND_STATE_VALUES = [
  'proposed',
  'confirmed',
  'discarded',
] as const satisfies readonly VoiceCommandState[];

/** Why a call has no transcript (`CALL_TRANSCRIPT_FAILURES`). */
export const CALL_TRANSCRIPT_FAILURE_VALUES = [
  'service_unavailable',
  'timed_out',
  'unreadable',
  'day_limit',
  'switched_off',
  'too_long',
  'not_wav',
  'recording_gone',
] as const satisfies readonly CallTranscriptFailure[];

/** The flag that turns calling from the screen on or off (`admin.flag.set`). */
export const CLICK_TO_DIAL_FLAG = 'calls.click_to_dial';
