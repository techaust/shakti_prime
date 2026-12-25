import { describe, expect, it } from 'vitest';
import { draftLineKey } from './keys';

describe('draftLineKey', () => {
  it('reads the draft again for a new message and on each read of the chat', () => {
    const newest = '01990000-0000-7000-8000-00000000e001';
    expect(draftLineKey(newest, 1)).not.toBe(draftLineKey(newest, 0));
    expect(draftLineKey('01990000-0000-7000-8000-00000000e002', 0)).not.toBe(
      draftLineKey(newest, 0),
    );
    expect(draftLineKey(newest, 2)).toBe(draftLineKey(newest, 2));
  });
});
