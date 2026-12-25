import { describe, expect, it } from 'vitest';
import {
  deliveredFrom,
  dispatchActHref,
  dispatchActions,
  dispatchAsk,
  formerSection,
} from './dispatch';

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

describe('the list’s address', () => {
  it('names a tab and, on To do, a kind of work', () => {
    expect(dispatchAsk(undefined, undefined)).toEqual({ view: 'to_do' });
    expect(dispatchAsk('to_do', 'ready')).toEqual({ view: 'to_do', kind: 'ready' });
    expect(dispatchAsk('on_the_road', 'ready')).toEqual({ view: 'on_the_road' });
    expect(dispatchAsk('on_the_road', 'bill_ends')).toEqual({
      view: 'on_the_road',
      kind: 'bill_ends',
    });
    expect(dispatchAsk('to_do', 'bill_ends')).toEqual({ view: 'to_do' });
    expect(dispatchAsk('delivered', undefined)).toEqual({ view: 'delivered' });
    expect(dispatchAsk('anything', 'anything')).toEqual({ view: 'to_do' });
    expect(dispatchAsk(['delivered', 'to_do'], undefined)).toEqual({ view: 'to_do' });
  });

  it('opens what each section of before named', () => {
    expect(formerSection('to_pick')).toEqual({ view: 'to_do', kind: 'to_pick' });
    expect(formerSection('ready')).toEqual({ view: 'to_do', kind: 'ready' });
    expect(formerSection('in_transit')).toEqual({ view: 'on_the_road' });
    expect(formerSection('delivered_today')).toEqual({ view: 'delivered', since: 'today' });
    expect(formerSection('delivered')).toBeUndefined();
    expect(formerSection(undefined)).toBeUndefined();
  });

  it('counts back whole days in India', () => {
    // 02:00 of 24-12-2026 in India, still the 23rd in UTC.
    const now = new Date('2026-12-23T20:30:00.000Z');
    expect(deliveredFrom('today', now)).toBe('2026-12-24');
    expect(deliveredFrom('week', now)).toBe('2026-12-18');
    expect(deliveredFrom('month', now)).toBe('2026-11-25');
  });

  it('opens one form of a dispatch', () => {
    expect(dispatchActHref('d1', 'eway')).toBe('/inventory/dispatch/d1?act=eway');
  });
});
