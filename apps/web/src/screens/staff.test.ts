import { describe, expect, it } from 'vitest';
import {
  editPersonHref,
  newPersonHref,
  personFormPlace,
  personHref,
  staffHref,
  staffPlace,
} from './staff';

const ID = '01990000-0000-7000-8000-000000000001';

describe('the addresses of staff', () => {
  it('name the view, the person and the box to fill in', () => {
    expect(staffHref({ view: 'missing', lacks: 'shift' })).toBe(
      '/hr/people?view=missing&lacks=shift',
    );
    expect(personHref(ID)).toBe(`/hr/people/${ID}`);
    expect(editPersonHref(ID)).toBe(`/hr/people/${ID}/edit`);
    expect(editPersonHref(ID, 'manager')).toBe(`/hr/people/${ID}/edit?for=manager`);
    expect(newPersonHref(undefined)).toBe('/hr/people/new');
    expect(newPersonHref('3')).toBe('/hr/people/new?company=3');
  });

  it('take only a box the form can open on', () => {
    expect(personFormPlace('shift')).toBe('shift');
    expect(personFormPlace('leave')).toBeUndefined();
    expect(personFormPlace(['shift'])).toBeUndefined();
  });
});

describe('the list an address opens', () => {
  it('starts whoever settles the staff list at what is missing, unless they search', () => {
    expect(staffPlace({}, true, false)).toEqual({
      view: 'missing',
      unnamed: true,
      lacks: undefined,
    });
    expect(staffPlace({}, true, true).view).toBe('here');
    expect(staffPlace({ view: 'left' }, true, true)).toEqual({
      view: 'left',
      unnamed: false,
      lacks: undefined,
    });
  });

  it('opens what is missing for a lack named alone, and drops the lack elsewhere', () => {
    expect(staffPlace({ lacks: 'manager' }, true, false)).toEqual({
      view: 'missing',
      unnamed: false,
      lacks: 'manager',
    });
    expect(staffPlace({ view: 'here', lacks: 'manager' }, true, false).lacks).toBeUndefined();
  });

  it('never shows what is missing to a reader who cannot settle it', () => {
    expect(staffPlace({ view: 'missing', lacks: 'shift' }, false, false)).toEqual({
      view: 'here',
      unnamed: true,
      lacks: undefined,
    });
  });
});
