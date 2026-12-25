import { DomainError, type PrivacyRequestKind } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { transition, type Actor } from '../define-machine';
import { holding } from '../test-support';
import {
  privacyRequestMachine,
  type PrivacyRequestEvent,
  type PrivacyRequestParams,
  type PrivacyRequestRecord,
} from './privacy-request';

const NOW = new Date('2026-11-30T06:30:00.000Z');
const executive = holding([{ key: 'privacy.write', scope: 'all' }], 'executive');
const manager = holding([{ key: 'privacy.read', scope: 'entity' }]);

function record(
  state: PrivacyRequestRecord['state'],
  kind: PrivacyRequestKind = 'grievance',
  facts: Partial<PrivacyRequestRecord> = {},
): PrivacyRequestRecord {
  return { state, kind, exportRecorded: false, erased: false, waiting: false, ...facts };
}

function fire(
  rec: PrivacyRequestRecord,
  event: PrivacyRequestEvent,
  actor: Actor = executive,
  params: PrivacyRequestParams = {},
) {
  return transition(privacyRequestMachine, rec, event, { actor, now: NOW, params }).to;
}

function reasonOf(run: () => unknown): unknown {
  try {
    run();
  } catch (e) {
    return e instanceof DomainError ? (e.details?.reason ?? e.code) : e;
  }
  return undefined;
}

describe('privacy request machine', () => {
  it('logs, takes in hand and answers a grievance', () => {
    expect(fire(record(null), 'log')).toBe('received');
    expect(fire(record('received'), 'start')).toBe('in_progress');
    expect(fire(record('in_progress'), 'answer', executive, { answer: 'We fixed it.' })).toBe(
      'answered',
    );
  });

  it('refuses from received or in hand, only with a reason', () => {
    expect(fire(record('received'), 'refuse', executive, { reason: 'Not our customer.' })).toBe(
      'refused',
    );
    expect(fire(record('in_progress'), 'refuse', executive, { reason: 'Not our customer.' })).toBe(
      'refused',
    );
    expect(reasonOf(() => fire(record('received'), 'refuse', executive, { reason: ' ' }))).toBe(
      'transition_reason_missing',
    );
  });

  it('answers only with what the person is told', () => {
    expect(reasonOf(() => fire(record('in_progress'), 'answer'))).toBe('privacy_answer_missing');
  });

  it('answers an access request only once its export is built', () => {
    const access = record('in_progress', 'access');
    expect(reasonOf(() => fire(access, 'answer', executive, { answer: 'Attached.' }))).toBe(
      'privacy_export_missing',
    );
    expect(
      fire({ ...access, exportRecorded: true }, 'answer', executive, { answer: 'Attached.' }),
    ).toBe('answered');
  });

  it('answers an erasure request only once the records are erased', () => {
    const erasure = record('in_progress', 'erasure');
    expect(reasonOf(() => fire(erasure, 'answer', executive, { answer: 'Done.' }))).toBe(
      'privacy_erasure_missing',
    );
    expect(fire({ ...erasure, erased: true }, 'answer', executive, { answer: 'Done.' })).toBe(
      'answered',
    );
  });

  it('keeps an erasure in hand while something of it waits for an order', () => {
    const waits = record('in_progress', 'erasure', { erased: true, waiting: true });
    expect(reasonOf(() => fire(waits, 'answer', executive, { answer: 'Done.' }))).toBe(
      'privacy_erasure_waiting',
    );
    expect(reasonOf(() => fire(waits, 'refuse', executive, { reason: 'Not ours.' }))).toBe(
      'privacy_erasure_waiting',
    );
    expect(fire({ ...waits, waiting: false }, 'answer', executive, { answer: 'Done.' })).toBe(
      'answered',
    );
  });

  it('refuses no request whose records were erased', () => {
    const erased = record('in_progress', 'erasure', { erased: true });
    expect(reasonOf(() => fire(erased, 'refuse', executive, { reason: 'Not ours.' }))).toBe(
      'privacy_erased_not_refused',
    );
    expect(fire({ ...erased, erased: false }, 'refuse', executive, { reason: 'Not ours.' })).toBe(
      'refused',
    );
  });

  it('never answers a request not yet in hand, nor moves a closed one', () => {
    expect(reasonOf(() => fire(record('received'), 'answer', executive, { answer: 'x y z' }))).toBe(
      'privacy_request_transition_not_allowed',
    );
    for (const closed of ['answered', 'refused'] as const) {
      for (const event of ['start', 'answer', 'refuse'] as const) {
        expect(
          reasonOf(() => fire(record(closed), event, executive, { answer: 'a b', reason: 'a b' })),
        ).toBe('privacy_request_transition_not_allowed');
      }
    }
  });

  it('refuses a reader without privacy.write', () => {
    expect(reasonOf(() => fire(record(null), 'log', manager))).toBe('forbidden');
    expect(reasonOf(() => fire(record('received'), 'start', manager))).toBe('forbidden');
  });
});
