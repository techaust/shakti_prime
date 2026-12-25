import { DomainError } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  answerFailure,
  fieldStamps,
  fieldsNewerOnServer,
  isRecordRemoved,
  isRetryLater,
  isStateChanged,
  isStockShort,
  sameValue,
} from './conflicts';

const ME = '01990000-0000-7000-8000-000000000c01';
const OFFICE = '01990000-0000-7000-8000-000000000c02';
const conflict = (reason: string) => new DomainError('conflict', 'x', { reason });

describe('state_changed', () => {
  it("is a move the record's state no longer allows", () => {
    expect(isStateChanged(conflict('milestone_out_of_order'))).toBe(true);
    expect(isStateChanged(conflict('project_not_active'))).toBe(true);
    expect(isStateChanged(new DomainError('conflict', 'x'))).toBe(true);
  });

  it('is not a reused key, a lost race or another kind of refusal', () => {
    expect(isStateChanged(conflict('idempotency_mismatch'))).toBe(false);
    expect(isStateChanged(conflict('concurrent_change'))).toBe(false);
    expect(
      isStateChanged(new DomainError('validation_failed', 'x', { reason: 'documents_missing' })),
    ).toBe(false);
    expect(isStateChanged(new Error('boom'))).toBe(false);
  });
});

describe('stock_short', () => {
  it('is the ledger refusing a movement it cannot cover', () => {
    expect(isStockShort(new DomainError('conflict', 'x', { reason: 'stock_insufficient' }))).toBe(
      true,
    );
    expect(isStockShort(conflict('milestone_out_of_order'))).toBe(false);
  });

  it("is a reservation the stock cannot cover (H2's reason)", () => {
    expect(isStockShort(conflict('reservation_stock_short'))).toBe(true);
    expect(answerFailure(conflict('reservation_stock_short'), 'stock', true)).toEqual({
      status: 'conflict',
      reason: 'stock_short',
    });
  });
});

describe('a refusal for now', () => {
  it('is a lost race, a server error or a service down, never a change of the record', () => {
    expect(isRetryLater(conflict('concurrent_change'))).toBe(true);
    expect(isRetryLater(new DomainError('internal', 'x'))).toBe(true);
    expect(isRetryLater(new DomainError('integration_unavailable', 'x'))).toBe(true);
    expect(isRetryLater(new DomainError('rate_limited', 'x'))).toBe(true);
    expect(isRetryLater(new Error('boom'))).toBe(true);
    expect(isRetryLater(conflict('milestone_out_of_order'))).toBe(false);
    expect(isRetryLater(new DomainError('forbidden', 'x'))).toBe(false);
  });
});

describe('record_removed', () => {
  it('is a record not found that the person no longer reads', () => {
    const missing = new DomainError('not_found', 'x', { reason: 'project_missing' });
    expect(isRecordRemoved(missing, false)).toBe(true);
    expect(isRecordRemoved(missing, true)).toBe(false);
    expect(isRecordRemoved(new DomainError('forbidden', 'x'), false)).toBe(false);
  });
});

describe('field_newer_on_server', () => {
  const clientTime = '2026-11-24T06:00:00.000Z';
  const later = { at: '2026-11-25T06:00:00.000+00:00', by: OFFICE };
  const earlier = { at: '2026-11-23T06:00:00.000+00:00', by: OFFICE };
  const NOW = new Date('2026-11-28T06:00:00.000Z');

  it('names only the fields someone else changed later, to another value', () => {
    expect(
      fieldsNewerOnServer({
        sent: { village: 'mine', pin: '302003', district: 'same', tehsil: 'mine' },
        server: { village: 'theirs', pin: '302002', district: 'same', tehsil: 'old' },
        stamps: { village: later, pin: later, district: later, tehsil: earlier },
        editedAt: {
          village: clientTime,
          pin: clientTime,
          district: clientTime,
          tehsil: clientTime,
        },
        personId: ME,
        now: NOW,
      }),
    ).toEqual(['pin', 'village']);
  });

  it('takes no field the person changed last themselves, nor one with no stamp', () => {
    expect(
      fieldsNewerOnServer({
        sent: { village: 'second edit', pin: '302003' },
        server: { village: 'first edit', pin: '302002' },
        stamps: { village: { at: later.at, by: ME }, pin: later },
        // The PIN carries no time: an edit from the website, applied as it is.
        editedAt: { village: clientTime },
        personId: ME,
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('reads the stamps a row keeps, skipping any it cannot read', () => {
    expect(
      fieldStamps({ village: later, pin: { at: later.at }, tehsil: 'x', district: null }),
    ).toEqual({ village: later, pin: { at: later.at, by: null } });
    expect(fieldStamps(null)).toEqual({});
  });

  it('compares a map point by value, whatever the order of its parts', () => {
    expect(sameValue({ lat: 26.5, lng: 75.5 }, { lng: 75.5, lat: 26.5 })).toBe(true);
    expect(sameValue(null, undefined)).toBe(true);
    expect(sameValue({ lat: 26.5, lng: 75.5 }, null)).toBe(false);
  });

  it("reads a time after the server's own as the server's", () => {
    // The phone's clock says the edit came after the office's; the server received it before.
    const ahead = '2026-12-01T06:00:00.000Z';
    const received = new Date('2026-11-25T05:00:00.000Z');
    const args = {
      sent: { pin: '302003' },
      server: { pin: '302002' },
      stamps: { pin: later },
      editedAt: { pin: ahead },
      personId: ME,
    };
    expect(fieldsNewerOnServer({ ...args, now: received })).toEqual(['pin']);
    expect(fieldsNewerOnServer({ ...args, now: NOW })).toEqual([]);
  });

  it('treats a change at the very moment the engineer acted as not later', () => {
    expect(
      fieldsNewerOnServer({
        sent: { pin: '302003' },
        server: { pin: '302002' },
        stamps: { pin: { at: clientTime, by: OFFICE } },
        editedAt: { pin: clientTime },
        personId: ME,
        now: NOW,
      }),
    ).toEqual([]);
  });
});

describe('the answer to a failed command', () => {
  it('gives a refusal of the command’s own its words, also for a record the phone never held', () => {
    const visit = new DomainError('not_found', 'x', { reason: 'attendance_visit_missing' });
    expect(answerFailure(visit, 'state', false, ['attendance_visit_missing'])).toEqual({
      status: 'rejected',
      code: 'not_found',
      reason: 'attendance_visit_missing',
    });
  });

  it('reads a removed record first, then the collection rule, then rejects with the reason', () => {
    const missing = new DomainError('not_found', 'x', { reason: 'project_missing' });
    expect(answerFailure(missing, 'state', false)).toEqual({
      status: 'conflict',
      reason: 'record_removed',
    });
    expect(answerFailure(missing, 'state', true)).toEqual({
      status: 'rejected',
      code: 'not_found',
      reason: 'project_missing',
    });
    expect(answerFailure(conflict('milestone_out_of_order'), 'state', true)).toEqual({
      status: 'conflict',
      reason: 'state_changed',
    });
    expect(answerFailure(conflict('stock_insufficient'), 'stock', true)).toEqual({
      status: 'conflict',
      reason: 'stock_short',
    });
    // A rule a collection does not follow is no conflict there.
    expect(answerFailure(conflict('stock_insufficient'), 'state', true)).toEqual({
      status: 'conflict',
      reason: 'state_changed',
    });
    expect(answerFailure(conflict('stock_insufficient'), 'none', true)).toEqual({
      status: 'rejected',
      code: 'conflict',
      reason: 'stock_insufficient',
    });
    // F3: an edit that merges by field, on a record whose state moved on (a survey submitted).
    expect(answerFailure(conflict('survey_transition_not_allowed'), 'fields', true)).toEqual({
      status: 'conflict',
      reason: 'state_changed',
    });
    // F3: a command's own refusal keeps its reason, under either rule; another is a change of state.
    for (const rule of ['state', 'fields'] as const) {
      expect(
        answerFailure(conflict('qc_checklist_changed'), rule, false, ['qc_checklist_changed']),
      ).toEqual({ status: 'rejected', code: 'conflict', reason: 'qc_checklist_changed' });
    }
    expect(
      answerFailure(conflict('qc_step_closed'), 'state', true, ['qc_checklist_changed']),
    ).toEqual({ status: 'conflict', reason: 'state_changed' });
    expect(answerFailure(conflict('concurrent_change'), 'state', true)).toEqual({
      status: 'rejected',
      code: 'conflict',
      reason: 'concurrent_change',
    });
    expect(answerFailure(new Error('database down'), 'state', true)).toEqual({
      status: 'rejected',
      code: 'internal',
    });
  });
});
