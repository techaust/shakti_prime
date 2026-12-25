import { describe, expect, it, vi } from 'vitest';
import { lineOf } from './draft-lines';
import { differences } from './use-say-earlier';

vi.mock('@shakti/ui', () => ({ toast: vi.fn() }));

const chosen = (id: string, name: string, qty: string) =>
  lineOf(1, { kind: 'item', id, sku: id, name, unit: 'nos', price: '100.00' }, qty);
const made = (itemId: string, description: string, qty: string) => ({
  itemId,
  kitId: null,
  description,
  qty,
});

describe('what an earlier order differs in from the lines pressed now', () => {
  it('names a quantity that is another, a line it has more and one it lacks', () => {
    expect(
      differences(
        [made('a', 'Pump', '2.000'), made('b', 'Cable', '10.000'), made('c', 'Panel', '4.000')],
        [chosen('a', 'Pump', '9'), chosen('c', 'Panel', '4'), chosen('d', 'Clamp', '1')],
      ),
    ).toEqual([
      { name: 'Pump', made: 2, asked: 9 },
      { name: 'Cable', made: 10, asked: undefined },
      { name: 'Clamp', made: undefined, asked: 1 },
    ]);
  });

  it('names nothing where the lines are the same, however they are typed', () => {
    expect(differences([made('a', 'Pump', '1250.000')], [chosen('a', 'Pump', '1,250')])).toEqual(
      [],
    );
  });
});
