import type { PermissionGrant } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { orderWriterCompanies, startCompany } from './companies';

const WRITE: PermissionGrant = { key: 'procurement.po.write', scope: 'entity' };
const RATES: PermissionGrant = { key: 'procurement.rate.read', scope: 'entity' };
const company = (entityId: number, grants: PermissionGrant[]) => ({
  entityId,
  entityName: `Company ${String(entityId)}`,
  grants,
});

describe('orderWriterCompanies', () => {
  it('lists the companies of the request the person writes orders in, and where they enter rates', () => {
    const entities = [company(1, [WRITE, RATES]), company(2, [WRITE]), company(3, [RATES])];
    expect(orderWriterCompanies({ entityIds: [1, 2, 3] }, entities)).toEqual([
      { id: 1, name: 'Company 1', canRate: true },
      { id: 2, name: 'Company 2', canRate: false },
    ]);
    expect(orderWriterCompanies({ entityIds: [2] }, entities)).toHaveLength(1);
  });
});

describe('startCompany', () => {
  const two = [{ id: 1 }, { id: 2 }];

  it('takes the company asked for, or the only one', () => {
    expect(startCompany(two, 2)).toBe(2);
    expect(startCompany([{ id: 4 }], undefined)).toBe(4);
  });

  it('leaves the choice to the person when there are several, never the first', () => {
    expect(startCompany(two, undefined)).toBeUndefined();
  });

  it('is none for a company the person writes no order in', () => {
    expect(startCompany(two, 3)).toBeNull();
    expect(startCompany([], undefined)).toBeNull();
  });
});
