import {
  PRIVACY_REQUEST_STATES,
  type PrivacyRequestKind,
  type PrivacyRequestState,
} from '@shakti/contracts';
import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export { PRIVACY_REQUEST_STATES };
export type { PrivacyRequestState };
export type PrivacyRequestEvent = 'log' | 'start' | 'answer' | 'refuse';

/** What the request commands preload for the guards. */
export interface PrivacyRequestRecord {
  state: PrivacyRequestState | null;
  kind: PrivacyRequestKind;
  /** An access request's export is built and recorded on the request. */
  exportRecorded: boolean;
  /** An erasure request's erasure is recorded on the request. */
  erased: boolean;
  /** Something of an erasure waits for an order under way. */
  waiting: boolean;
}

export interface PrivacyRequestParams {
  answer?: string | null;
  reason?: string | null;
}

type G = Guard<PrivacyRequestRecord, PrivacyRequestParams>;

const answerGiven: G = {
  description: 'what the person is told is given',
  check: (_record, { params }) =>
    params.answer?.trim()
      ? undefined
      : { code: 'validation_failed', reason: 'privacy_answer_missing' },
};

const exportReady: G = {
  description: "an access request's export is built",
  check: (record) =>
    record.kind !== 'access' || record.exportRecorded
      ? undefined
      : { code: 'conflict', reason: 'privacy_export_missing' },
};

const erasureDone: G = {
  description: "an erasure request's records are erased",
  check: (record) =>
    record.kind !== 'erasure' || record.erased
      ? undefined
      : { code: 'conflict', reason: 'privacy_erasure_missing' },
};

const nothingWaits: G = {
  description: 'nothing of the erasure waits for an order under way',
  check: (record) =>
    record.waiting ? { code: 'conflict', reason: 'privacy_erasure_waiting' } : undefined,
};

const nothingErased: G = {
  description: 'nothing was erased for it',
  check: (record) =>
    record.erased ? { code: 'conflict', reason: 'privacy_erased_not_refused' } : undefined,
};

/**
 * A person's rights request under the DPDP Act (DP1, docs/runs/phase7/dp1-privacy-rights.md): logged
 * as received, taken in hand, then answered or refused with the reason the person is told. While
 * in hand an access request is answered by an export of the person's records and an erasure
 * request by the erasure (each its own command); a correction goes through each record's own
 * commands.
 */
export const privacyRequestMachine = defineMachine<
  PrivacyRequestState,
  PrivacyRequestEvent,
  PrivacyRequestRecord,
  PrivacyRequestParams
>({
  name: 'privacy_request',
  title: 'Privacy request',
  summary:
    "`privacy_requests.state`. A person's request to see, correct or erase their records, a grievance or a withdrawal of consent, due by a named default pending legal advice (`WORKSHOP_DEFAULTS.privacy.requestDueDays`). Only the Executive role may hold `privacy.write`.",
  sources: [
    'BLUEPRINT §7.5',
    'SECURITY §5 (Rights)',
    'docs/03-roadmap-appendix/phase7.md §2 question 4, §4 DP1',
    'docs/runs/phase7/dp1-privacy-rights.md',
  ],
  states: PRIVACY_REQUEST_STATES,
  initial: 'received',
  terminal: ['answered', 'refused'],
  stored: { table: 'privacy_requests', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  stateNotes: {
    received: 'Logged as it reached the company, with the day it is due by.',
    in_progress:
      "In hand: an access request's export is built here, an erasure request's records erased, and a correction made through each record's own commands. What an order under way still stands on waits here until the order is cancelled or one the law keeps.",
    answered: 'The person was told what was done.',
    refused:
      'The person was told why the request is refused. One whose records were erased is answered instead.',
  },
  transitions: [
    {
      from: 'new',
      event: 'log',
      to: 'received',
      permission: 'privacy.write',
      scope: 'entity',
      note: 'The person is a lead of the company, a person of one of its customers, or someone on its staff.',
    },
    {
      from: ['received'],
      event: 'start',
      to: 'in_progress',
      permission: 'privacy.write',
      scope: 'entity',
      effects: [{ key: 'set_handler', description: 'record who took the request in hand' }],
    },
    {
      from: ['in_progress'],
      event: 'answer',
      to: 'answered',
      permission: 'privacy.write',
      scope: 'entity',
      guard: allOf(answerGiven, exportReady, erasureDone, nothingWaits),
      effects: [{ key: 'set_answer', description: 'record what the person was told' }],
    },
    {
      from: ['received', 'in_progress'],
      event: 'refuse',
      to: 'refused',
      permission: 'privacy.write',
      scope: 'entity',
      guard: allOf(reasonGiven(), nothingWaits, nothingErased),
      effects: [{ key: 'set_reason', description: 'record why, as the person is told' }],
    },
  ],
});
