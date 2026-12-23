import { describe, expect, it } from 'vitest';
import { playerError } from './player-error';

const MINUTE = 60_000;
const error = (over: Partial<Parameters<typeof playerError>[0]>) =>
  playerError({ code: 2, age: MINUTE, at: 4, renewedAt: undefined, ...over });

describe('what a player’s error means', () => {
  it('asks for a new address when the connection drops or the address runs out', () => {
    expect(error({})).toBe('renew');
    // Paused, and gone back to after the 15 minutes: some browsers say the kind is not known.
    expect(error({ code: 4, age: 16 * MINUTE })).toBe('renew');
    expect(error({ code: undefined, age: 16 * MINUTE })).toBe('renew');
    // It went on for a while after the last new address, so another is worth asking for.
    expect(error({ at: 9, renewedAt: 4 })).toBe('renew');
  });

  it('stops asking when the new address got no further', () => {
    expect(error({ renewedAt: 4 })).toBe('stopped');
    expect(error({ at: 0, renewedAt: 0 })).toBe('stopped');
  });

  it('calls only a file the browser cannot read unplayable', () => {
    for (const code of [3, 4]) expect(error({ code })).toBe('unplayable');
    expect(error({ code: 4, at: 0 })).toBe('unplayable');
  });
});
