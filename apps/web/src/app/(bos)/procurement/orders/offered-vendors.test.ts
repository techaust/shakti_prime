import { beforeEach, describe, expect, it, vi } from 'vitest';
import { offeredVendors } from './offered-vendors';

const getVendor = vi.hoisted(() => vi.fn());
vi.mock('../../../../actions/procurement', () => ({ getVendor }));

const offered = [{ id: 'a', name: 'Agarwal Cables' }];
beforeEach(() => {
  getVendor.mockReset();
});

describe('offeredVendors', () => {
  it('leaves the list as it is while no vendor is chosen, or a listed one', async () => {
    expect(await offeredVendors(offered, undefined, [])).toBe(offered);
    expect(await offeredVendors(offered, 'a', [])).toBe(offered);
    expect(getVendor).not.toHaveBeenCalled();
  });

  it('adds the chosen one by the name its orders show, without another read', async () => {
    const rows = [{ vendorId: 'z', vendorName: 'Zenith Motors' }];
    expect(await offeredVendors(offered, 'z', rows)).toEqual([
      { id: 'z', name: 'Zenith Motors' },
      ...offered,
    ]);
    expect(getVendor).not.toHaveBeenCalled();
  });

  it('reads its name when none of its orders is shown', async () => {
    getVendor.mockResolvedValue({ ok: true, data: { vendor: { name: 'Zenith Motors' } } });
    expect(await offeredVendors(offered, 'z', [])).toEqual([
      { id: 'z', name: 'Zenith Motors' },
      ...offered,
    ]);
    getVendor.mockResolvedValue({ ok: false, error: 'not_found' });
    expect(await offeredVendors(offered, 'z', [])).toBe(offered);
  });
});
