/** A mark's place in a day: minutes from midnight; without `to` it is a moment, not a stretch. */
export interface TimeSpan {
  from: number;
  to?: number;
}

/** Where a mark stands: its row in the lane, and its left edge and width in percent. */
export interface Placed<T> {
  item: T;
  row: number;
  left: number;
  width: number;
}

/**
 * The least width of a mark, in percent of the day: a short visit still shows its first words, and
 * the marks after it are placed as if it were this wide, so that none ever covers another.
 */
export const LEAST_WIDTH = 14;

function clamp(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), most);
}

/** Where a time stands on the line, in percent; one before or after the line stands at its end. */
export function placeOf(minutes: number, from: number, to: number): number {
  return clamp(((minutes - from) / (to - from)) * 100, 0, 100);
}

/**
 * Lays a lane's marks out over a day that goes `from` one minute `to` another: each in the first
 * row where it covers no other, so two at one hour stand one under the other. One that starts
 * before the line or ends after it is cut at the line's end; a late one stays inside it.
 */
export function placeMarks<T extends TimeSpan>(
  items: readonly T[],
  from: number,
  to: number,
): { placed: Placed<T>[]; rows: number } {
  const ends: number[] = [];
  const placed = [...items]
    .sort((a, b) => a.from - b.from)
    .map((item) => {
      const start = placeOf(item.from, from, to);
      const width = Math.max(placeOf(item.to ?? item.from, from, to) - start, LEAST_WIDTH);
      const left = Math.min(start, 100 - width);
      const free = ends.findIndex((end) => end <= left);
      const row = free === -1 ? ends.length : free;
      ends[row] = left + width;
      return { item, row, left, width };
    });
  return { placed, rows: Math.max(ends.length, 1) };
}
