import { describe, expect, it } from 'vitest';
import { dispatchActions } from './dispatch';

const BOTH = { dispatch: true, eway: true, labels: false };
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
    const accounts = { dispatch: false, eway: true, labels: false };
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
      labels: false,
    });
    for (const state of ['delivered', 'cancelled'] as const) {
      expect(Object.values(dispatchActions(state, BOTH, FREE)).some(Boolean)).toBe(false);
    }
  });
});

describe('what a dispatch offers', () => {
  const everything = { dispatch: true, eway: true, labels: true };

  it('offers its package labels from packed until it arrives (INV-07)', () => {
    const offered = (['draft', 'ready', 'in_transit', 'delivered', 'cancelled'] as const).filter(
      (state) => dispatchActions(state, everything, FREE).labels,
    );
    expect(offered).toEqual(['ready', 'in_transit']);
  });

  it('offers them only to whoever prints the other labels', () => {
    expect(dispatchActions('ready', { ...everything, labels: false }, FREE).labels).toBe(false);
  });
});
