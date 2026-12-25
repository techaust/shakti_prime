// @vitest-environment jsdom
import type { EntityDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, field, mount, settled, type, unmount } from '../../testing/mount';
import { CompanyDetailsForm } from './company-details-form';

// Every box that is wrong is marked at the first try (docs/runs/phase7/vs-settings.md, N3).

const updateEntity = vi.hoisted(() => vi.fn());
vi.mock('../../actions/org', () => ({ updateEntity }));
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  usePathname: () => '/settings/companies/3',
}));
// jsdom has none; the page of a form measures its bar with it.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = () => undefined;
    disconnect = () => undefined;
  },
);

const company = {
  id: 3,
  legalName: 'Agro Solar Hub',
  brandName: 'Agro Solar',
  stateCode: '08',
} as EntityDto;
const wrong = (id: string) => field(`company-${id}`).getAttribute('aria-invalid') === 'true';
const said = (id: string) => document.getElementById(`company-${id}-error`)?.textContent;

afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a company’s details', () => {
  it('mark every box the save finds wrong, each with its own sentence, and go to the first', async () => {
    updateEntity.mockResolvedValue({
      ok: false,
      error: 'gstin_invalid',
      field: 'gstin',
      others: [
        { error: 'pin_invalid', field: 'pin' },
        { error: 'website_invalid', field: 'website' },
      ],
    });
    await mount(<CompanyDetailsForm company={company} start="details" />);
    await type(field('company-gstin'), '08ABCDE1243F1Z0');
    await type(field('company-pin'), '30');
    await type(field('company-website'), 'no site');
    await click(button('Save changes'));
    await vi.waitFor(() => {
      expect(wrong('gstin')).toBe(true);
    });
    expect(said('gstin')).toContain('Check this GSTIN');
    expect([wrong('pin'), wrong('website')]).toEqual([true, true]);
    expect(said('pin')).toContain('PIN');
    expect(said('website')).not.toBe('');
    expect(wrong('city')).toBe(false);
    expect(document.activeElement?.id).toBe('company-gstin');
    // Put right, no box is marked any more.
    updateEntity.mockResolvedValue({ ok: true, data: company });
    await click(button('Save changes'));
    await settled();
    expect(push).toHaveBeenCalledWith('/settings/companies/3');
  });
});
