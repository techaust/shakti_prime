import { describe, expect, it } from 'vitest';
import { AsReadChange, ExpectedUpdatedAtSchema } from './as-read';

const change = {
  changed: ['qty'],
  by: { kind: 'person', name: 'Meera' },
  at: '2026-12-24T11:20:00.000Z',
  now: { qty: '60', notes: null },
};

describe('AsReadChange', () => {
  it('takes what changed, with nobody and no time where the page shows none', () => {
    expect(AsReadChange.parse(change)).toEqual(change);
    expect(AsReadChange.safeParse({ ...change, by: null, at: null }).success).toBe(true);
  });

  it.each([
    ['nothing changed', { changed: [] }],
    ['a changed fact that is not given', { changed: ['rate'] }],
    ['a sentence for a name', { changed: ['The rate is 88'], now: { 'The rate is 88': 1 } }],
    ['a name for a worker', { by: { kind: 'system', name: 'system:workers' } }],
    ['another kind of changer', { by: { kind: 'agent' } }],
    ['a day for a time', { at: '2026-12-24' }],
    ['a detail of its own', { cost: '88' }],
  ])('refuses %s', (_, wrong) => {
    expect(AsReadChange.safeParse({ ...change, ...wrong }).success).toBe(false);
  });
});

it('a page names the time of the last change as it was given it', () => {
  expect(ExpectedUpdatedAtSchema.safeParse(change.at).success).toBe(true);
  expect(ExpectedUpdatedAtSchema.safeParse('24-12-2026').success).toBe(false);
});
