import { describe, expect, it } from 'vitest';
import { changedBoxes } from './form-changes';

describe('the count of what is not saved', () => {
  it('counts a box that differs, and not one put back as it was', () => {
    const before = { name: '["Shakti"]', phone: '[""]' };
    expect(changedBoxes(before, before)).toBe(0);
    expect(changedBoxes(before, { ...before, phone: '["98"]' })).toBe(1);
    expect(changedBoxes(before, { name: '["S"]', phone: '["98"]' })).toBe(2);
  });

  it('counts a tick given or taken away, which a form sends only while it is given', () => {
    expect(changedBoxes({ on: '["on"]' }, {})).toBe(1);
    expect(changedBoxes({}, { on: '["on"]' })).toBe(1);
  });
});
