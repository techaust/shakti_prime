import { describe, expect, it } from 'vitest';
import { peopleHref, peopleView, rolesHeld } from './people';

describe('Admin › People, its address', () => {
  it('knows its own views and nothing else', () => {
    expect(peopleView('needs_you')).toBe('needs_you');
    expect(peopleView('toString')).toBeUndefined();
    expect(peopleView(['all'])).toBeUndefined();
    expect(peopleView(undefined)).toBeUndefined();
  });

  it('keeps the filters from one view to the next', () => {
    expect(peopleHref('all', {})).toBe('/admin/users?view=all');
    expect(peopleHref('working', { q: 'neha s', entityId: 2, roleKey: 'accounts' })).toBe(
      '/admin/users?view=working&q=neha+s&company=2&role=accounts',
    );
  });
});

describe('the roles of a person in words', () => {
  it('says a role once with every company it is held in', () => {
    expect(
      rolesHeld([
        { entityId: 1, roleKey: 'accounts', teamId: null },
        { entityId: 2, roleKey: 'tele_caller_cc', teamId: 'north' },
        { entityId: 3, roleKey: 'accounts', teamId: null },
      ]),
    ).toEqual([
      {
        roleKey: 'accounts',
        places: [
          { entityId: 1, teamId: null },
          { entityId: 3, teamId: null },
        ],
      },
      { roleKey: 'tele_caller_cc', places: [{ entityId: 2, teamId: 'north' }] },
    ]);
  });
});
