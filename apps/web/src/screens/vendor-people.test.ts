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
  it('finds the same person by name, or else by their number and one more thing of theirs', () => {
    const shop = { phone: '+91 98290 11111' };
    const owner = { ...shop, role: 'Owner', email: 'anil@example.in' };
    const known = [person('1', 'Anil Mehta', owner), person('2', 'Bina Rao', { role: 'Accounts' })];
    const keys = (over: Partial<PersonDraft>) =>
      keyedAlike(
        [person('x', 'Bina Rao', { role: 'Sales' }), person('y', 'Anil Kumar Mehta', over)],
        known,
      ).map((p) => p.key);
    expect(keys({ ...shop, role: 'Owner' })).toEqual(['2', '1']);
    expect(keys({ ...shop, email: owner.email })).toEqual(['2', '1']);
    expect(keys({ role: 'Owner', email: owner.email })).toEqual(['2', '1']);
    for (const one of [shop, { role: 'Owner' }, { email: owner.email }]) {
      expect(keys(one)).toEqual(['2', 'y']);
    }
  });

  it('looks for everybody’s own name first, before a number they share', () => {
    const shop = { phone: '+91 98290 11111', role: 'Sales' };
    const known = [person('1', 'Anil Mehta', shop), person('2', 'Bina Rao', shop)];
    const now = [person('x', 'Bina Rao', shop), person('y', 'Anil K Mehta', shop)];
    expect(keyedAlike(now, known).map((p) => p.key)).toEqual(['2', '1']);
  });

  it('writes nothing typed about one person on another who has the shop’s number', () => {
    const shop = { phone: '+91 98290 11111' };
    const ramesh = person('1', 'Ramesh Jain', shop);
    const mine = { ...ramesh, email: 'ramesh@example.in', role: 'Owner, call after 5' };
    const now = [person('v', 'Vikas Soni', shop)];
    expect(followedPeople([mine], [ramesh], keyedAlike(now, [ramesh]))).toEqual([now[0], mine]);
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
