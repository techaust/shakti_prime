import { describe, expect, it } from 'vitest';
import { dispatchActions } from './dispatch';

describe('what a dispatch offers', () => {
  const everything = { dispatch: true, eway: true, labels: true };

  it('offers its package labels from packed until it arrives (INV-07)', () => {
    const offered = (['draft', 'ready', 'in_transit', 'delivered', 'cancelled'] as const).filter(
      (state) => dispatchActions(state, everything).labels,
    );
    expect(offered).toEqual(['ready', 'in_transit']);
  });

  it('offers them only to whoever prints the other labels', () => {
    expect(dispatchActions('ready', { ...everything, labels: false }).labels).toBe(false);
  });
});
