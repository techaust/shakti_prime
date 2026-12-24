// The lines of a quote or an order while a person fills them in (docs/03-roadmap-appendix/phase1.md
// §7.3). They hold what was chosen and how many; every amount comes from the server. Browser code:
// types only from the contracts.
import type { QuoteChoiceDto, QuoteLineInput } from '@shakti/contracts';
import { QUOTE_MAX_QTY } from '../../screens/contract-values';

/** What a line sells; an item that left the customer's price list since has no price. */
export type LineChoice = Omit<QuoteChoiceDto, 'price'> & { price: string | null };

/** One line: an item or kit of the customer's price list and how many. */
export interface DraftLine {
  /** Its own for as long as the form is open. */
  key: number;
  choice: LineChoice;
  /** As typed: empty while nobody has said how many. */
  qty: string;
  worksContract: boolean;
  /** It is counted in whole ones, so it has a minus and a plus; a length or a weight is typed. */
  counted: boolean;
}

/** A quantity a line takes: at most three decimals. */
const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;

/** What is counted one by one. */
const COUNTED: readonly QuoteChoiceDto['unit'][] = ['nos', 'set'];

export type LineProblem = 'missing' | 'tooMany';

/** Why the server would not take the line's quantity, or undefined when it would. */
export function problemOf(line: Pick<DraftLine, 'qty'>): LineProblem | undefined {
  const qty = line.qty.trim();
  if (!QUANTITY.test(qty) || Number(qty) <= 0) return 'missing';
  return Number(qty) > QUOTE_MAX_QTY ? 'tooMany' : undefined;
}

export const sameChoice = (a: LineChoice, b: LineChoice): boolean =>
  a.kind === b.kind && a.id === b.id;

const nextKey = (lines: readonly DraftLine[]) => Math.max(0, ...lines.map((l) => l.key)) + 1;

/** A line of the item or kit, a whole number as it is written by hand: "2.000" is "2". */
export function lineOf(
  key: number,
  choice: LineChoice,
  qty: string,
  worksContract = false,
): DraftLine {
  const typed = QUANTITY.test(qty) ? String(Number(qty)) : qty;
  const counted = COUNTED.includes(choice.unit) && !typed.includes('.');
  return { key, choice, qty: typed, worksContract, counted };
}

/**
 * The lines with one more of the item or kit: a line of its own, or one more on the line it already
 * has. `key` is the line whose quantity the person types next.
 */
export function added(
  lines: readonly DraftLine[],
  choice: LineChoice,
): { lines: DraftLine[]; key: number } {
  const there = lines.find((line) => sameChoice(line.choice, choice));
  if (there === undefined) {
    const key = nextKey(lines);
    return { lines: [...lines, lineOf(key, choice, '1')], key };
  }
  const more = problemOf(there) === 'missing' ? 1 : Number((Number(there.qty) + 1).toFixed(3));
  return {
    lines: lines.map((line) => (line === there ? { ...line, qty: String(more) } : line)),
    key: there.key,
  };
}

/** Where the keyboard goes once the line is gone: the line in its place, the last one, or none. */
export function afterRemoving(lines: readonly DraftLine[], key: number): number | undefined {
  const at = lines.findIndex((line) => line.key === key);
  const left = lines.filter((line) => line.key !== key);
  return (left[at] ?? left.at(-1))?.key;
}

/** A line as the commands take it. */
export const inputOf = ({ choice, qty, worksContract }: DraftLine): QuoteLineInput => ({
  ...(choice.kind === 'kit' ? { kitId: choice.id } : { itemId: choice.id }),
  qty: qty.trim(),
  worksContract,
});

/** The lines filled in so far, which the running total is of. */
export const complete = (lines: readonly DraftLine[]): DraftLine[] =>
  lines.filter((line) => problemOf(line) === undefined);

/** What tells two sets of lines apart: the items, how many and how they are sold. */
export const linesKey = (lines: readonly DraftLine[]): string => JSON.stringify(lines.map(inputOf));
