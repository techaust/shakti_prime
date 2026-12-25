import { IST_OFFSET_MS } from '../numbering/financial-year';
/**
 * Outbound calling rules (docs/07-security.md §7, BLUEPRINT §9.3 hard guardrails): TRAI calling hours,
 * the DLT number series and recorded consent. Pure functions: the dial command calls them with the
 * clock, the caller id it is about to use, the call's purpose and the lead's consent and DND state.
 */

import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

/** India has one time zone and no daylight saving: a fixed offset is exact. */
const IST_OFFSET_MINUTES = IST_OFFSET_MS / 60_000;

/** Calls may start from 09:00 IST and must start before 21:00 IST (TRAI, TCCCPR 2018). */
export const CALLING_WINDOW_IST = { startMinute: 9 * 60, endMinute: 21 * 60 } as const;

/** Why a call is made: promotional (selling) or service (about something the person asked for). */
export type CallPurpose = 'promotional' | 'service';

/** The DLT series of a caller id: 140 for promotional, 160 for service and transactional calls. */
export type NumberSeries = '140' | '160' | 'other';

/** Why the policy refuses a call. Internal codes; a screen maps each to a sentence. */
export type DialRefusal =
  | 'outside_calling_hours'
  | 'recipient_not_a_mobile_number'
  | 'call_consent_withdrawn'
  | 'company_number_missing'
  | 'caller_id_not_promotional'
  | 'caller_id_not_service'
  | 'service_call_without_consent'
  | 'recipient_on_dnd'
  | 'dnd_unknown'
  | 'dnd_not_set_up';

/** Every refusal, in the order `checkDial` lists them. */
export const DIAL_REFUSALS: readonly DialRefusal[] = [
  'outside_calling_hours',
  'recipient_not_a_mobile_number',
  'call_consent_withdrawn',
  'company_number_missing',
  'caller_id_not_promotional',
  'caller_id_not_service',
  'service_call_without_consent',
  'recipient_on_dnd',
  'dnd_unknown',
  'dnd_not_set_up',
];

export type DialDecision = { allowed: true } | { allowed: false; refusals: DialRefusal[] };

export interface DialRequest {
  at: Date;
  purpose: CallPurpose;
  /**
   * The number the customer sees, as registered on DLT for the entity; null when the company has
   * no number in use for the call's purpose.
   */
  callerId: string | null;
  /** The person being called. */
  to: string;
  /** A consent for calls from this entity is recorded and not withdrawn. */
  hasRecordedConsent: boolean;
  /**
   * The last DND scrub found the number on the NCPR preference register; `unknown` when no fresh
   * answer could be had (the register did not answer); `not_set_up` when this runtime has no
   * register (production until the final phase).
   */
  onDnd: boolean | 'unknown' | 'not_set_up';
  /**
   * A contact of the customer, or anyone holding the number, withdrew consent to calls and gave
   * none since (CRM-10): no call of either purpose. Required, so no caller can leave it out.
   */
  callConsentWithdrawn: boolean;
}

/** Minutes since midnight in IST. */
export function istMinuteOfDay(at: Date): number {
  const minutes = Math.floor(at.getTime() / 60_000) + IST_OFFSET_MINUTES;
  return ((minutes % 1440) + 1440) % 1440;
}

/** True from 09:00 up to, not including, 21:00 IST. */
export function withinCallingHours(at: Date): boolean {
  const minute = istMinuteOfDay(at);
  return minute >= CALLING_WINDOW_IST.startMinute && minute < CALLING_WINDOW_IST.endMinute;
}

/** When the calling hours next begin or end: the next 09:00 or 21:00 IST after `at`. */
export function callingHoursTurn(at: Date): Date {
  if (!withinCallingHours(at)) return nextCallingWindowStart(at);
  const left = CALLING_WINDOW_IST.endMinute - istMinuteOfDay(at);
  return new Date((Math.floor(at.getTime() / 60_000) + left) * 60_000);
}

const DAY_MS = 86_400_000;

/** Why a logged call is refused: it started outside calling hours, or is logged too long after. */
export type CallLogRefusal = 'outside_calling_hours' | 'call_logged_too_late';

/**
 * Whether a call that started at `startedAt` may be logged at `loggedAt` (DOM-6): calling hours
 * hold for the call's start, as TRAI's do, so a call that started before 09:00 or from 21:00 IST
 * is refused whenever it is logged, and a call that started in hours is logged by 21:00 IST that
 * day plus `graceMinutes` (`WORKSHOP_DEFAULTS.calling.logGraceMinutes`, workshop CALL-8).
 */
export function callLogRefusal(
  startedAt: Date,
  loggedAt: Date,
  graceMinutes: number = WORKSHOP_DEFAULTS.calling.logGraceMinutes,
): CallLogRefusal | undefined {
  if (!withinCallingHours(startedAt)) return 'outside_calling_hours';
  const local = startedAt.getTime() + IST_OFFSET_MS;
  const dayStart = local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - IST_OFFSET_MS;
  const lastLog = dayStart + (CALLING_WINDOW_IST.endMinute + graceMinutes) * 60_000;
  return loggedAt.getTime() > lastLog ? 'call_logged_too_late' : undefined;
}

/** The digits of an Indian number without the country code or trunk prefix. */
export function nationalNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/**
 * The DLT series of a caller id. 140-series numbers are ten digits starting 140 (promotional);
 * 160-series numbers are ten digits starting 160 (service and transactional, allotted from 2025).
 */
export function numberSeries(callerId: string): NumberSeries {
  const national = nationalNumber(callerId);
  if (national.length !== 10) return 'other';
  if (national.startsWith('140')) return '140';
  if (national.startsWith('160')) return '160';
  return 'other';
}

/** An Indian mobile number: ten digits starting 6 to 9. */
export function isIndianMobile(raw: string): boolean {
  return /^[6-9]\d{9}$/.test(nationalNumber(raw));
}

/**
 * Whether a call may be placed now, and every rule it breaks when it may not.
 * - Every call: only within TRAI hours, only to an Indian mobile number, never to a customer who
 *   withdrew consent to calls, and only on a number the company has for the purpose.
 * - Promotional: a 140-series caller id, and never to a number on DND or whose DND state could not
 *   be had fresh.
 * - Service: a 160-series caller id and a recorded consent; consent is what makes a service call
 *   to a number on DND lawful, so DND, known or not, does not refuse a service call that has it.
 */
export function checkDial(request: DialRequest): DialDecision {
  const refusals: DialRefusal[] = [];
  if (!withinCallingHours(request.at)) refusals.push('outside_calling_hours');
  if (!isIndianMobile(request.to)) refusals.push('recipient_not_a_mobile_number');
  if (request.callConsentWithdrawn) refusals.push('call_consent_withdrawn');
  const series = request.callerId === null ? null : numberSeries(request.callerId);
  if (series === null) refusals.push('company_number_missing');
  if (request.purpose === 'promotional') {
    if (series !== null && series !== '140') refusals.push('caller_id_not_promotional');
    if (request.onDnd === true) refusals.push('recipient_on_dnd');
    if (request.onDnd === 'unknown') refusals.push('dnd_unknown');
    if (request.onDnd === 'not_set_up') refusals.push('dnd_not_set_up');
  } else {
    if (series !== null && series !== '160') refusals.push('caller_id_not_service');
    if (!request.hasRecordedConsent) refusals.push('service_call_without_consent');
  }
  return refusals.length === 0 ? { allowed: true } : { allowed: false, refusals };
}

/** The next instant calls may start, for a call refused only by the hour. */
export function nextCallingWindowStart(at: Date): Date {
  const minute = istMinuteOfDay(at);
  if (minute < CALLING_WINDOW_IST.startMinute) {
    return new Date(
      at.getTime() + (CALLING_WINDOW_IST.startMinute - minute) * 60_000 - (at.getTime() % 60_000),
    );
  }
  if (minute >= CALLING_WINDOW_IST.endMinute) {
    return new Date(
      at.getTime() +
        (1440 - minute + CALLING_WINDOW_IST.startMinute) * 60_000 -
        (at.getTime() % 60_000),
    );
  }
  return at;
}
