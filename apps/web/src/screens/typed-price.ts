// What a price typed on a list means, before anything is sent (docs/01-blueprint.md §8.3).
import { moneyFromTyped } from './typed-money';

/** What to do with what was typed over a price: nothing, send it, or say what is wrong. */
export type TypedPrice =
  { do: 'nothing' } | { do: 'emptied' } | { do: 'wrong' } | { do: 'save'; price: string };

/**
 * A price is sent only when it is one, above zero, and another than the one there. An emptied box
 * asks for nothing where there was no price, and otherwise says that a price is not taken away.
 */
export function readTypedPrice(typed: string, stored: string | null): TypedPrice {
  if (typed.trim() === '') return stored === null ? { do: 'nothing' } : { do: 'emptied' };
  const price = moneyFromTyped(typed);
  if (price === undefined || /^0+\.00$/.test(price)) return { do: 'wrong' };
  return price === stored ? { do: 'nothing' } : { do: 'save', price };
}

/** A price as a person types it: without paise where there are none. */
export const editablePrice = (price: string | null): string =>
  price === null ? '' : price.replace(/\.00$/, '');
