import { describe, expect, it } from 'vitest';
import { forbiddenFields } from './sweep';

const ID = '01a2a594-6018-75f1-9819-1fef1a812000';

describe('forbiddenFields', () => {
  it('finds a figure in a text, a number and beside an id, and not inside an id', () => {
    const texts = ['12000'];
    expect(forbiddenFields({ id: ID, note: `see ${ID}` }, { texts })).toEqual([]);
    expect(forbiddenFields({ note: `${ID} costs 12000.00`, n: 12000 }, { texts })).toEqual([
      'note',
      'n',
    ]);
  });

  it('still finds an id that must not be there', () => {
    expect(forbiddenFields({ lines: [{ to: `/x/${ID}` }] }, { texts: [ID] })).toEqual([
      'lines[0].to',
    ]);
  });
});
