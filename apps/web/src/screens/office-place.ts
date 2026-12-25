// The place of an office as a map app copies it, "28.022900, 73.311900" (HR › Offices,
// docs/03-roadmap-appendix/phase5.md §7.4): what the box holds, read into the two numbers a
// check-in is measured from. Pure; the command keeps its own limits.

/** India's bounds, a little wide. No number is in both, so a pair the wrong way round is seen. */
const INDIA = { lat: { min: 6, max: 38 }, lng: { min: 68, max: 98 } } as const;

export interface PlaceNumbers {
  lat: number;
  lng: number;
}

export type ReadPlace =
  | { kind: 'empty' }
  /** A place in India. */
  | ({ kind: 'place' } & PlaceNumbers)
  /** A place, but not in India: asked about, not refused. */
  | ({ kind: 'outside_india' } & PlaceNumbers)
  /** The two numbers the wrong way round; `lat` and `lng` are them put right. */
  | ({ kind: 'swapped' } & PlaceNumbers)
  /** One number alone. */
  | { kind: 'one_number' }
  /** Two numbers that are no place on Earth. */
  | { kind: 'no_such_place' }
  /** A link of a map app, which the product does not open. */
  | { kind: 'link' }
  /** Anything else: words, more than two numbers, degrees with minutes. */
  | { kind: 'unreadable' };

/** A number as typed, with a degree sign and a compass letter after it if there is one. */
const NUMBER = String.raw`([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?`;
const ONE = new RegExp(`^,?\\s*${NUMBER}\\s*,?$`, 'i');
const TWO = new RegExp(`^${NUMBER}(?:\\s*,\\s*|\\s+)${NUMBER}$`, 'i');
const LINK = /^(?:[a-z]+:\/\/|geo:|www\.|maps\.|goo\.gl)/i;
/** The marks for the direction of text some phones copy with a number; none is seen. */
const UNSEEN = /[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g;

const within = (value: number, range: { min: number; max: number }) =>
  value >= range.min && value <= range.max;

/** Six decimals, as a place is kept: about ten centimetres. */
const kept = (value: number) => Number(value.toFixed(6));

/** A number with its compass letter: south and west are below nought. */
const signed = (digits: string, letter: string | undefined) =>
  letter !== undefined && 'SW'.includes(letter) ? -Math.abs(Number(digits)) : Number(digits);

/** What the box holds. */
export function readPlace(typed: string): ReadPlace {
  const text = typed
    .replace(UNSEEN, '')
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .trim();
  if (text === '') return { kind: 'empty' };
  if (LINK.test(text)) return { kind: 'link' };
  if (ONE.test(text)) return { kind: 'one_number' };
  const match = TWO.exec(text);
  if (match === null) return { kind: 'unreadable' };
  const [, first = '', firstLetter, second = '', secondLetter] = match;
  const [a, b] = [firstLetter?.toUpperCase(), secondLetter?.toUpperCase()];
  const isLng = (letter: string | undefined) => letter !== undefined && 'EW'.includes(letter);
  const isLat = (letter: string | undefined) => letter !== undefined && 'NS'.includes(letter);
  // The same direction twice names no place.
  if ((isLat(a) && isLat(b)) || (isLng(a) && isLng(b))) return { kind: 'unreadable' };
  const x = kept(signed(first, a));
  const y = kept(signed(second, b));
  // Letters may say that east comes first.
  const [lat, lng] = isLng(a) || isLat(b) ? [y, x] : [x, y];
  if (within(lat, INDIA.lng) && within(lng, INDIA.lat)) {
    return { kind: 'swapped', lat: lng, lng: lat };
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { kind: 'no_such_place' };
  return within(lat, INDIA.lat) && within(lng, INDIA.lng)
    ? { kind: 'place', lat, lng }
    : { kind: 'outside_india', lat, lng };
}

/** A place as the box holds it, which `readPlace` reads back to the same two numbers. */
export function placeText({ lat, lng }: PlaceNumbers): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

/** The place on a map outside the product: the two numbers go with it, and nothing else. */
export function placeOnMap({ lat, lng }: PlaceNumbers): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
