import { expect, it } from 'vitest';
import { changesBetween } from './use-form-changes';

it('counts the boxes that hold something else than when the form opened', () => {
  const first = new Map([
    ['name', 'Pump'],
    ['hsn', '8413'],
  ]);
  expect(changesBetween(first, new Map(first))).toBe(0);
  // One changed, one emptied, one filled.
  expect(
    changesBetween(
      first,
      new Map([
        ['name', 'Pump 5 HP'],
        ['barcode', '890'],
      ]),
    ),
  ).toBe(3);
});
