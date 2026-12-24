import { CreateQuoteInput, newId, type QuoteChoiceDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { added, afterRemoving, complete, inputOf, lineOf, problemOf } from './draft-lines';

const choice = (name: string, more: Partial<QuoteChoiceDto> = {}): QuoteChoiceDto => ({
  kind: 'item',
  id: newId(),
  sku: name,
  name,
  unit: 'nos',
  price: '100.00',
  ...more,
});
const pump = choice('Pump');
const cable = choice('Cable', { unit: 'metre' });
const set = choice('Pump set', { kind: 'kit', unit: 'set' });

describe('adding an item or a kit', () => {
  it('gives it a line of its own with one, and one more on the line it has', () => {
    const first = added([], pump);
    expect(first.lines.map((l) => [l.choice.name, l.qty])).toEqual([['Pump', '1']]);
    const second = added(first.lines, cable);
    expect(second.key).not.toBe(first.key);
    const again = added(second.lines, pump);
    expect(again.key).toBe(first.key);
    expect(again.lines.map((l) => l.qty)).toEqual(['2', '1']);
    // A kit is not the item of the same id.
    expect(added(first.lines, { ...set, id: pump.id }).lines).toHaveLength(2);
  });

  it('adds one to three decimals exactly, and starts an empty line at one', () => {
    const line = lineOf(1, cable, '0.1');
    expect(added([line], cable).lines[0]?.qty).toBe('1.1');
    expect(added([{ ...line, qty: '' }], cable).lines[0]?.qty).toBe('1');
  });
});

describe('a line', () => {
  it('needs a number above none with at most three decimals, and at most what one line takes', () => {
    for (const qty of ['', ' ', '0', '0.000', 'two', '1.2345', '-1']) {
      expect(problemOf({ qty }), qty).toBe('missing');
    }
    expect(problemOf({ qty: '100001' })).toBe('tooMany');
    for (const qty of ['1', '0.125', '100000', ' 2 ']) expect(problemOf({ qty })).toBeUndefined();
  });

  it('is counted for pieces and sets, and typed for a length or a part of one', () => {
    expect(lineOf(1, pump, '2.000')).toMatchObject({ qty: '2', counted: true });
    expect(lineOf(1, pump, '1.500')).toMatchObject({ qty: '1.5', counted: false });
    expect(lineOf(1, cable, '60').counted).toBe(false);
  });

  it('is what the command takes', () => {
    const lines = [lineOf(1, set, '1', true), lineOf(2, cable, '60.5')].map(inputOf);
    expect(lines).toEqual([
      { kitId: set.id, qty: '1', worksContract: true },
      { itemId: cable.id, qty: '60.5', worksContract: false },
    ]);
    expect(
      CreateQuoteInput.safeParse({ entityId: 1, opportunityId: newId(), scheme: 'none', lines })
        .success,
    ).toBe(true);
  });
});

describe('taking a line away', () => {
  const lines = [lineOf(1, pump, '1'), lineOf(2, cable, ''), lineOf(3, set, '1')];

  it('sends the keyboard to the line that takes its place, else the last, else none', () => {
    expect(afterRemoving(lines, 1)).toBe(2);
    expect(afterRemoving(lines, 3)).toBe(2);
    expect(afterRemoving(lines.slice(0, 1), 1)).toBeUndefined();
  });

  it('leaves an unfilled line out of the total', () => {
    expect(complete(lines).map((l) => l.key)).toEqual([1, 3]);
  });
});
