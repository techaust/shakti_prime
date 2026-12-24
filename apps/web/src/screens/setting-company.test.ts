import { describe, expect, it, vi } from 'vitest';
import type { ScreenAccess } from './access';
import { settingCompany } from './setting-company';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
}));
vi.mock('./access', () => ({
  companyNames: (access: { names: Record<number, string> }) => access.names,
}));

const screen = (entityIds: number[]) =>
  ({
    principal: { entityIds },
    access: { names: { 1: 'One', 2: 'Two', 3: 'Three' } },
  }) as unknown as Pick<ScreenAccess, 'principal' | 'access'>;

describe('the company of a setting', () => {
  it('is the address’s, among those being viewed', () => {
    expect(settingCompany(screen([1, 2]), '2')).toEqual({
      company: { id: 2, name: 'Two' },
      companies: [
        { id: 1, name: 'One' },
        { id: 2, name: 'Two' },
      ],
    });
  });

  it('is the first where the address names none, or nothing that is a number', () => {
    expect(settingCompany(screen([2, 1]), undefined).company.id).toBe(2);
    expect(settingCompany(screen([2, 1]), 'x').company.id).toBe(2);
  });

  it('is not found where it is not being viewed, or none is', () => {
    expect(() => settingCompany(screen([1, 2]), '3')).toThrow('not found');
    expect(() => settingCompany(screen([]), undefined)).toThrow('not found');
  });
});
