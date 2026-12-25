import type { UserAccess } from '@shakti/domain';
import type { Principal } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';
import { callResultsPlace } from './call-results';
import { settingCompany } from './setting-company';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: () => undefined,
}));
vi.mock('../auth/current-principal', () => ({ currentSession: () => Promise.resolve(undefined) }));

const screen = (entityIds: number[]) => ({
  principal: { entityIds } as unknown as Principal,
  access: {
    entities: [
      { entityId: 1, entityName: 'Shakti Supreme' },
      { entityId: 4, entityName: 'RCREF' },
    ],
  } as unknown as UserAccess,
  activeEntityId: entityIds.length === 1 ? entityIds[0] : undefined,
});

describe('the company a setting shows', () => {
  it('is the one in the address, else the first in view', () => {
    expect(settingCompany(screen([1, 4]), '4')).toMatchObject({ entityId: 4, name: 'RCREF' });
    expect(settingCompany(screen([1, 4]), undefined).entityId).toBe(1);
    expect(settingCompany(screen([4]), undefined).entityId).toBe(4);
  });
  it('is not found when it is out of view, with the same answer as one that is not there', () => {
    for (const asked of ['1', '99', 'abc', '']) {
      expect(() => settingCompany(screen([4]), asked)).toThrow('not found');
    }
    expect(() => settingCompany(screen([]), undefined)).toThrow('not found');
  });
});

describe('whose call results are shown', () => {
  it('are the shared ones, or those of the company chosen at the top', () => {
    expect(callResultsPlace(screen([1, 4]), {})).toMatchObject({ entityId: null, segment: null });
    expect(callResultsPlace(screen([4]), {})).toMatchObject({
      entityId: 4,
      companyName: 'RCREF',
    });
    expect(callResultsPlace(screen([4]), { company: 'shared' }).entityId).toBeNull();
  });
  it('keep the company and the business line in every address', () => {
    const place = callResultsPlace(screen([1, 4]), { company: '4', line: 'farmer_pumps' });
    expect(place.segment).toBe('farmer_pumps');
    expect(place.href('/x')).toBe('/x?company=4&line=farmer_pumps');
    expect(place.href('/x', { entityId: null })).toBe('/x?company=shared&line=farmer_pumps');
    expect(place.href('/x', { segment: null })).toBe('/x?company=4');
  });
  it('are not found for a company out of view; a line that is none is every line', () => {
    expect(() => callResultsPlace(screen([4]), { company: '1' })).toThrow('not found');
    expect(callResultsPlace(screen([1, 4]), { line: 'pumps' }).segment).toBeNull();
  });
});
