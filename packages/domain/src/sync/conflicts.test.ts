import { DomainError } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  answerFailure,
  fieldStamps,
  fieldsNewerOnServer,
  isRecordRemoved,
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

  it('treats a change at the very moment the engineer acted as not later', () => {
    expect(
      fieldsNewerOnServer({
        sent: { pin: '302003' },
        server: { pin: '302002' },
        stamps: { pin: { at: clientTime, by: OFFICE } },
        editedAt: { pin: clientTime },
        personId: ME,
      }),
    ).toEqual([]);
  });
});

describe('the answer to a failed command', () => {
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
    expect(answerFailure(conflict('stock_insufficient'), 'fields', true)).toEqual({
      status: 'rejected',
      code: 'conflict',
      reason: 'stock_insufficient',
    });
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
