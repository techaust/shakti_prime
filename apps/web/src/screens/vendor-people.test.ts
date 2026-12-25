import { describe, expect, it } from 'vitest';
import { followedPeople, keyedAlike, type PersonDraft } from './vendor-people';

const person = (key: string, name: string, over: Partial<PersonDraft> = {}): PersonDraft => ({
  key,
  name,
  role: '',
  phone: '',
  email: '',
  ...over,
});
const was = [
  person('1', 'Anil Mehta', { phone: '+91 98290 11111' }),
  person('2', 'Bina Rao', { role: 'Accounts' }),
];
/** The people as a colleague left them, each with an id of its own, as every save makes. */
const follow = (mine: PersonDraft[], now: PersonDraft[]) =>
  followedPeople(mine, was, keyedAlike(now, was)).map(({ key, name, role }) => [key, name, role]);

describe('the people of a vendor a colleague changed meanwhile', () => {
  it('finds the same person by name, or else by their number', () => {
    const now = [
      person('x', 'Bina Rao', { role: 'Sales' }),
      person('y', 'Anil Kumar Mehta', { phone: '+91 98290 11111' }),
      person('z', 'Chetan Jain'),
    ];
    expect(keyedAlike(now, was).map((p) => p.key)).toEqual(['2', '1', 'z']);
  });

  it('follows where nothing was written, in the colleague’s order', () => {
    const now = [person('x', 'Bina Rao', { role: 'Sales' }), person('z', 'Chetan Jain')];
    expect(follow(was, now)).toEqual([
      ['2', 'Bina Rao', 'Sales'],
      ['z', 'Chetan Jain', ''],
    ]);
  });

  it('keeps what was written here, whom was added here, and who was taken off here', () => {
    const now = [person('x', 'Anil Mehta'), person('y', 'Bina Rao', { role: 'Sales' })];
    const mine = [person('2', 'Bina Rao', { role: 'Owner' }), person('n', 'Deepa Shah')];
    expect(follow(mine, now)).toEqual([
      ['2', 'Bina Rao', 'Owner'],
      ['n', 'Deepa Shah', ''],
    ]);
    // Somebody written in here stays, though the colleague took them off.
    expect(follow(mine, [])).toEqual([
      ['2', 'Bina Rao', 'Owner'],
      ['n', 'Deepa Shah', ''],
    ]);
  });
});
