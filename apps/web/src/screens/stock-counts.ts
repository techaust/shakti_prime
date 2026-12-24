// H3's stock count screens (docs/03-roadmap-appendix/phase3.md §7.3): links, tones and reading what
// a counter types or scans. Pure functions, so the screens and their tests share them.

import type {
  CountWorkView,
  StockCountPostRefusal,
  StockCountReviewLineDto,
  StockCountSheetRowDto,
  StockCountState,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';

/** The counting screen of a count, in its company, on one bin when one is named. */
export function countHref(entityId: number, countId: string, binId?: string): Route {
  const bin = binId === undefined ? '' : `&bin=${binId}`;
  return `/inventory/counts/${countId}?company=${String(entityId)}${bin}` as Route;
}

/**
 * Up to this many items in bins, the counting screen shows every bin at once; above it, one bin
 * at a time, so a whole hub's count stays light on a phone.
 */
export const ALL_BINS_UP_TO = 100;

/** A bin of a count as the counting screen offers it: how many of its items are left to count. */
export interface CountBin {
  binId: string;
  binCode: string;
  left: number;
}

/** The bins of a counter's sheet in its order, each with its items still to count or again. */
export function countBins(rows: readonly StockCountSheetRowDto[]): CountBin[] {
  const bins = new Map<string, CountBin>();
  for (const row of rows) {
    const bin = bins.get(row.binId) ?? { binId: row.binId, binCode: row.binCode, left: 0 };
    if (row.state !== 'counted') bin.left += 1;
    bins.set(row.binId, bin);
  }
  return [...bins.values()];
}

/**
 * The bin the counting screen shows: the one asked for when the sheet has it; otherwise every
 * bin (null) for a small count, or the first bin with items left (else the first) for a large one.
 */
export function shownBin(
  rows: readonly StockCountSheetRowDto[],
  asked: string | undefined,
): string | null {
  const bins = countBins(rows);
  if (asked !== undefined && bins.some((b) => b.binId === asked)) return asked;
  if (rows.length <= ALL_BINS_UP_TO) return null;
  return (bins.find((b) => b.left > 0) ?? bins[0])?.binId ?? null;
}

/**
 * What the list's address asks for: its tab, and one state of it. A state named alone, as notices,
 * bookmarks and Home's cards do, opens the tab that holds it.
 */
export function countsAsk(
  view: string | string[] | undefined,
  state: string | string[] | undefined,
): { view: CountWorkView; state?: StockCountState } {
  const named = COUNT_STATES.find((each) => each === state);
  if (named !== undefined) return { view: STATE_VIEW[named], state: named };
  return { view: view === 'finished' ? 'finished' : 'open' };
}

const STATE_VIEW = {
  open: 'open',
  counting: 'open',
  review: 'open',
  posted: 'finished',
  cancelled: 'finished',
} as const satisfies Record<StockCountState, CountWorkView>;
const COUNT_STATES = Object.keys(STATE_VIEW) as StockCountState[];

/** The states a tab of the list holds, for its filter. */
export const statesOf = (view: CountWorkView): StockCountState[] =>
  COUNT_STATES.filter((state) => STATE_VIEW[state] === view);

/** The review of a count, in its company. */
export function countReviewHref(entityId: number, countId: string): Route {
  return `/inventory/counts/${countId}/review?company=${String(entityId)}` as Route;
}

/** The printable sheet of a count, in its company. */
export function countSheetHref(entityId: number, countId: string): Route {
  return `/inventory/counts/${countId}/sheet?company=${String(entityId)}` as Route;
}

/** The badge tone of a count's state. */
export function countStateTone(state: StockCountState): StatusTone {
  switch (state) {
    case 'open':
      return 'neutral';
    case 'counting':
      return 'info';
    case 'review':
      return 'warning';
    case 'posted':
      return 'success';
    case 'cancelled':
      return 'neutral';
  }
}

/** How many of a count's lines change stock when it is posted: those that differ. */
export function linesChangingStock(lines: readonly { variance: string | null }[]): number {
  return lines.filter((l) => l.variance !== null && Number(l.variance) !== 0).length;
}

/** A counted quantity as the record command takes it: zero or more, up to three decimals. */
export function countedQtyFromTyped(typed: string): string | undefined {
  const text = typed.trim().replaceAll(',', '');
  return /^\d{1,9}(\.\d{1,3})?$/.test(text) ? text : undefined;
}

/**
 * What a code scanned or typed into the serial field is, in the shape the scan field's `resolve`
 * answers (U2, question 8 (a)): a serial to add, a repeat of one already added, or a code that
 * does not fit the item's serial pattern. Whether the company knows the serial is said when the
 * count is saved, by the server.
 */
export type SerialResolution =
  | { status: 'ok'; code: string }
  | { status: 'repeat'; code: string }
  | { status: 'pattern'; code: string }
  | { status: 'empty' };

/** The item's serial pattern as the catalogue keeps it, anchored, or null when it has none. */
function patternOf(pattern: string | null): RegExp | null {
  if (pattern === null || pattern === '') return null;
  try {
    return new RegExp(`^(?:${pattern})$`, 'u');
  } catch {
    // A pattern the catalogue refused cannot be stored; one that fails here checks nothing.
    return null;
  }
}

/** Resolves a scanned or typed code against the serials already added and the item's pattern. */
export function resolveSerial(
  typed: string,
  added: readonly string[],
  pattern: string | null,
): SerialResolution {
  const code = typed.trim();
  if (code === '') return { status: 'empty' };
  if (added.some((s) => s.toLowerCase() === code.toLowerCase())) return { status: 'repeat', code };
  const rule = patternOf(pattern);
  if (rule !== null && !rule.test(code)) return { status: 'pattern', code };
  return { status: 'ok', code };
}

/** A ledger quantity that may be below zero (`-2.500`) as a person reads it, with its sign. */
export function formatSignedQty(qty: string, format: (unsigned: string) => string): string {
  if (qty.startsWith('-')) {
    const rest = qty.slice(1);
    return /^0*(\.0*)?$/.test(rest) ? format(rest) : `-${format(rest)}`;
  }
  return Number(qty) > 0 ? `+${format(qty)}` : format(qty);
}

/** An item in a bin as the review shows it: its lines together, one a serial number for some. */
export interface ReviewItem {
  id: string;
  binId: string;
  binCode: string;
  itemId: string;
  itemName: string;
  sku: string;
  /** What the records held when it was counted, with what moved in the bin during the count. */
  expected: string;
  /** Null while any of it is uncounted or asked for again. */
  counted: string | null;
  difference: string | null;
  /** What moved into the bin less what moved out during the count. */
  moved: string;
  /** The count before the one that stands, once it was counted again. */
  firstCount: string | null;
  countedTwice: boolean;
  recountOpen: boolean;
  differs: boolean;
  /** Serial numbers the records have and the shelf had not, and the other way round. */
  missing: string[];
  extra: string[];
  /** The serial numbers found here that the records had in another bin, and which bin that is. */
  found: { serialNo: string; binCode: string; hubName: string; inCount: boolean }[];
  value: string | null;
  refusal: StockCountPostRefusal | null;
}

/** The sum of the ledger's quantities or amounts, each kept with `digits` decimals. */
function sum(values: readonly string[], digits: number): string {
  const unit = 10 ** digits;
  const total = values.reduce((all, value) => all + Math.round(Number(value) * unit), 0);
  return (total / unit).toFixed(digits);
}

/** The sum, or null as soon as one of them is not known. */
function sumOrNull(values: readonly (string | null)[], digits: number): string | null {
  const known = values.filter((value) => value !== null);
  return known.length < values.length ? null : sum(known, digits);
}

/**
 * The review's lines by item and bin, in their order: an item tracked by serial has a line for each
 * serial number, and is counted again as one. It differs when any of its lines does, also when one
 * serial is missing and another too many.
 */
export function reviewItems(lines: readonly StockCountReviewLineDto[]): ReviewItem[] {
  const groups = new Map<string, StockCountReviewLineDto[]>();
  for (const line of lines) {
    const id = `${line.binId}/${line.itemId}`;
    const group = groups.get(id);
    if (group === undefined) groups.set(id, [line]);
    else group.push(line);
  }
  return [...groups].flatMap(([id, group]) => {
    const [first] = group;
    if (first === undefined) return [];
    const serials = (sign: -1 | 1) =>
      group
        .filter((line) => line.serialNo !== null && Math.sign(Number(line.variance ?? 0)) === sign)
        .map((line) => line.serialNo ?? '');
    const countedTwice = group.some((line) => line.recount !== null);
    return [
      {
        id,
        binId: first.binId,
        binCode: first.binCode,
        itemId: first.itemId,
        itemName: first.itemName,
        sku: first.sku,
        expected: sum(
          group.map((line) => line.expectedAtCount),
          3,
        ),
        counted: sumOrNull(
          group.map((line) => line.counted),
          3,
        ),
        difference: sumOrNull(
          group.map((line) => line.variance),
          3,
        ),
        moved: sum(
          group.map((line) => line.movedDuringCount),
          3,
        ),
        // Of an item with a line for each serial number, the lines say which ones, not how many.
        firstCount: countedTwice && first.serialId === null ? first.firstCount : null,
        countedTwice,
        recountOpen: group.some((line) => line.recountOpen),
        differs: linesChangingStock(group) > 0,
        missing: serials(-1),
        extra: serials(1),
        found: group.flatMap(({ serialNo, foundFrom }) =>
          serialNo === null || foundFrom === null
            ? []
            : [
                {
                  serialNo,
                  binCode: foundFrom.binCode,
                  hubName: foundFrom.hubName,
                  inCount: foundFrom.inCount,
                },
              ],
        ),
        value: sumOrNull(
          group.map((line) => line.value),
          2,
        ),
        refusal: group.find((line) => line.postRefusal !== null)?.postRefusal ?? null,
      },
    ];
  });
}

/**
 * Whether something was found here that the records had in a bin this count leaves out: moving it
 * leaves the company's stock as it was, which the net value of the differences then does not say.
 */
export const foundOutsideCount = (items: readonly ReviewItem[]): boolean =>
  items.some((item) => item.found.some((place) => !place.inCount));
