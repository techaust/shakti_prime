import { describe, expect, it } from 'vitest';
import { dispatchActions } from './dispatch';

const BOTH = { dispatch: true, eway: true };
const FREE = { picked: true, held: false };

describe('dispatchActions()', () => {
  it('offers Mark ready only once something is picked', () => {
    expect(dispatchActions('draft', BOTH, { picked: false, held: false })).toMatchObject({
      pick: true,
      ready: false,
      cancel: true,
    });
    expect(dispatchActions('draft', BOTH, FREE).ready).toBe(true);
  });

  it('offers Send off only while nothing holds the dispatch', () => {
    const held = dispatchActions('ready', BOTH, { picked: true, held: true });
    expect(held.depart).toBe(false);
    // What is missing can still be recorded, and the dispatch still cancelled.
    expect(held).toMatchObject({ eway: true, cancel: true });
    expect(dispatchActions('ready', BOTH, FREE).depart).toBe(true);
  });

  it('offers each move only to its permission and in its state', () => {
    const accounts = { dispatch: false, eway: true };
    expect(Object.entries(dispatchActions('ready', accounts, FREE)).filter(([, on]) => on)).toEqual(
      [['eway', true]],
    );
    expect(dispatchActions('in_transit', BOTH, FREE)).toEqual({
      pick: false,
      ready: false,
      eway: true,
      depart: false,
      deliver: true,
      cancel: false,
    });
    for (const state of ['delivered', 'cancelled'] as const) {
      expect(Object.values(dispatchActions(state, BOTH, FREE)).some(Boolean)).toBe(false);
    }
  });
});
