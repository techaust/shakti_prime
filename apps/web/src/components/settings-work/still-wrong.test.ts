import { expect, it } from 'vitest';
import { stillWrong } from './still-wrong';

it('says what Save found until the box is put right, and nothing new', () => {
  const said = new Map([
    ['a', 'missing'],
    ['b', 'missing'],
    ['c', 'missing'],
  ]);
  const now = new Map([
    ['b', 'missing'],
    ['c', 'twice'],
    ['d', 'missing'],
  ]);
  expect([...stillWrong(said, now)]).toEqual([['b', 'missing']]);
});
