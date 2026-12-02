import type { ThreadVisitOfferDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { offerGroups, offerOutcome } from './visit-offers';

// J9: what the conversation says became of the assistant's visit offers.

const NOW = new Date('2026-12-01T06:00:00Z');
const time = (over: Partial<ThreadVisitOfferDto>): ThreadVisitOfferDto => ({
  id: '01990000-0000-7000-8000-0000000000f1',
  batchId: '01990000-0000-7000-8000-0000000000b1',
  position: 1,
  projectId: '01990000-0000-7000-8000-0000000000a1',
  projectNo: 'PRJ/0001',
  startsAt: '2026-12-03T05:00:00.000Z',
  endsAt: '2026-12-03T07:00:00.000Z',
  offeredAt: '2026-12-01T05:00:00.000Z',
  expiresAt: '2026-12-03T05:00:00.000Z',
  chosenAt: null,
  slotId: null,
  slotState: null,
  replySent: true,
  ...over,
});

describe('offerOutcome', () => {
  it('says an offer whose reply never reached the customer was not sent (the re-check’s N2)', () => {
    expect(offerOutcome([time({ replySent: false })], NOW)).toBe('unsent');
    expect(
      offerOutcome([time({ replySent: false, expiresAt: '2026-12-01T05:30:00.000Z' })], NOW),
    ).toBe('unsent');
  });

  it('waits for the customer while open, and lapses when every time is past its offer', () => {
    expect(offerOutcome([time({})], NOW)).toBe('open');
    expect(offerOutcome([time({ expiresAt: '2026-12-01T05:30:00.000Z' })], NOW)).toBe('lapsed');
  });

  it('follows the visit the pick made: waiting for a person, booked, or not booked', () => {
    const picked = {
      chosenAt: '2026-12-01T05:10:00.000Z',
      slotId: '01990000-0000-7000-8000-0000000000c1',
    };
    expect(offerOutcome([time({ ...picked, slotState: 'proposed' })], NOW)).toBe('proposed');
    expect(offerOutcome([time({ ...picked, slotState: 'confirmed' })], NOW)).toBe('booked');
    expect(offerOutcome([time({ ...picked, slotState: 'done' })], NOW)).toBe('booked');
    expect(offerOutcome([time({ ...picked, slotState: 'cancelled' })], NOW)).toBe('closed');
    // A visit the viewer does not read is not claimed as booked.
    expect(offerOutcome([time({ ...picked, slotState: null })], NOW)).toBe('closed');
  });
});

describe('offerGroups', () => {
  it('groups the times by offer, newest offer first, each by its place', () => {
    const older = '01990000-0000-7000-8000-0000000000b2';
    const groups = offerGroups([
      time({ id: '01990000-0000-7000-8000-0000000000f2', position: 2 }),
      time({
        id: '01990000-0000-7000-8000-0000000000f3',
        batchId: older,
        offeredAt: '2026-11-30T05:00:00.000Z',
      }),
      time({}),
    ]);
    expect(groups.map((g) => g.map((o) => [o.batchId.slice(-2), o.position]))).toEqual([
      [
        ['b1', 1],
        ['b1', 2],
      ],
      [['b2', 1]],
    ]);
  });
});
