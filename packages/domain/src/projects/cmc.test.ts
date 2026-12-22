import { describe, expect, it } from 'vitest';
import {
  addYears,
  cmcAnniversary,
  cmcEndsOn,
  cmcRenewalStart,
  cmcRunStep,
  type CmcTerm,
} from './cmc';

/** A five-year term from 30-11-2026: anniversaries on 30-11 each year, the last 30-11-2031. */
const term: CmcTerm = {
  state: 'active',
  startsOn: '2026-11-30',
  endsOn: '2031-11-29',
  termYears: 5,
  remindedYear: 0,
};

describe('the CMC calendar', () => {
  it('adds years as the database does, 29 February becoming 28 February', () => {
    expect(addYears('2026-11-30', 1)).toBe('2027-11-30');
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
    expect(addYears('2028-02-29', 4)).toBe('2032-02-29');
    expect(addYears('2026-12-31', 5)).toBe('2031-12-31');
  });

  it('ends a term the day before its last anniversary', () => {
    expect(cmcEndsOn('2026-11-30', 5)).toBe('2031-11-29');
    expect(cmcEndsOn('2027-01-01', 1)).toBe('2027-12-31');
    expect(cmcEndsOn('2028-02-29', 1)).toBe('2029-02-27');
    expect(cmcAnniversary('2026-11-30', 5)).toBe('2031-11-30');
  });

  it('reminds each year once, from the reminder days before its anniversary', () => {
    // 30 days before the first anniversary (30-11-2027) is 31-10-2027.
    expect(cmcRunStep(term, '2027-10-30', 30)).toEqual({
      to: 'active',
      remindYear: null,
      last: false,
    });
    expect(cmcRunStep(term, '2027-10-31', 30)).toEqual({
      to: 'active',
      remindYear: 1,
      last: false,
    });
    // Reminded already: nothing again.
    expect(cmcRunStep({ ...term, remindedYear: 1 }, '2027-11-15', 30).remindYear).toBeNull();
  });

  it('catches up after missed days with the latest year only', () => {
    expect(cmcRunStep(term, '2029-11-05', 30)).toEqual({
      to: 'active',
      remindYear: 3,
      last: false,
    });
  });

  it('falls due the reminder days before the end, with the last year’s reminder', () => {
    // 29-11-2031 minus 30 days is 30-10-2031; the last anniversary's reminder day is 31-10-2031.
    expect(cmcRunStep({ ...term, remindedYear: 4 }, '2031-10-29', 30)).toEqual({
      to: 'active',
      remindYear: null,
      last: false,
    });
    expect(cmcRunStep({ ...term, remindedYear: 4 }, '2031-10-30', 30)).toEqual({
      to: 'due',
      remindYear: null,
      last: false,
    });
    expect(cmcRunStep({ ...term, remindedYear: 4 }, '2031-10-31', 30)).toEqual({
      to: 'due',
      remindYear: 5,
      last: true,
    });
  });

  it('expires the day after its end, from active or due, and catches up', () => {
    const reminded = { ...term, remindedYear: 5 };
    expect(cmcRunStep({ ...reminded, state: 'due' }, '2031-11-29', 30).to).toBe('due');
    expect(cmcRunStep({ ...reminded, state: 'due' }, '2031-11-30', 30).to).toBe('expired');
    expect(cmcRunStep(term, '2032-03-01', 30)).toEqual({
      to: 'expired',
      remindYear: 5,
      last: true,
    });
  });

  it('starts a renewal after the old end when due, and on the renewal day when expired', () => {
    expect(cmcRenewalStart('due', '2031-11-29', '2031-11-10')).toBe('2031-11-30');
    expect(cmcRenewalStart('expired', '2031-11-29', '2032-01-15')).toBe('2032-01-15');
    expect(cmcRenewalStart('expired', '2031-11-29', '2031-11-30')).toBe('2031-11-30');
  });
});
