// How large a label's words are set, so that nothing that tells one record from another is cut
// (INV-07): a serial, an item code or a bin code prints whole up to the longest the contracts
// allow. The page runs no script, so the lines are counted here from the widest each letter of
// Inter can be. The count is close, not exact: Chromium may break a code elsewhere and take up to
// a line more, which the margin left around the words takes in. `print.spec.ts` checks on the
// longest labels that nothing leaves the paper. An ordinary label keeps the first step, the
// design's own sizes.
import type { LabelSize } from '@shakti/contracts';

/** The words of a label beside its code: one line over the name, the name, and its fields. */
export interface LabelWords {
  /** The name is itself a code (a bin's): it is never cut, and shrinks before the rest. */
  nameIsCode: boolean;
  /** Every word of the name counts (whom a package goes to), before the type's size. */
  nameWhole: boolean;
  name: string;
  fields: readonly { caption: string; value: string }[];
}

/** One way to set a label: the scale of its type, and where its captions and name's end go. */
export interface LabelStep {
  /** The name's size, as a share of the design's. */
  name: number;
  /** The other words' size, as a share of the design's. */
  rest: number;
  /** A field's caption above its value, or before it on the same line. */
  captions: 'above' | 'beside';
  /** The most lines the name takes before "…"; null prints it whole. */
  nameLines: number | null;
}

interface TypeSize {
  size: number;
  line: number;
}

interface LabelBox {
  /** The room for the words, in millimetres. */
  width: number;
  height: number;
  gap: number;
  over: TypeSize;
  name: TypeSize;
  binName: TypeSize;
  field: TypeSize;
  caption: TypeSize;
}

/** Each stock's room beside the code and the design's type, in points. */
export const LABEL_BOX: Record<LabelSize, LabelBox> = {
  '50x25': {
    width: 25,
    height: 23,
    gap: 0.5,
    over: { size: 6.5, line: 7.5 },
    name: { size: 7, line: 8.5 },
    binName: { size: 13, line: 15 },
    field: { size: 6.5, line: 7.5 },
    caption: { size: 6.5, line: 7.5 },
  },
  '100x50': {
    width: 50,
    height: 46,
    gap: 1.5,
    over: { size: 8, line: 10 },
    name: { size: 11, line: 13 },
    binName: { size: 24, line: 27 },
    field: { size: 9, line: 11 },
    caption: { size: 7.5, line: 9 },
  },
};

const step = (
  name: number,
  rest: number,
  captions: LabelStep['captions'],
  nameLines: number | null,
): LabelStep => ({ name, rest, captions, nameLines });

/**
 * From the design's sizes down. Each list below ends in its own last step (under 4 pt on the small
 * stock), which holds a serial of 100 of the widest letters.
 */
const SMALLER = [0.85, 0.77, 0.69, 0.62] as const;

/** A name in words beside codes that identify the record: shortened before the type gets small. */
const NAMED: readonly LabelStep[] = [
  step(1, 1, 'above', null),
  step(1, 1, 'beside', null),
  step(0.92, 0.92, 'beside', null),
  step(1, 1, 'beside', 2),
  step(0.92, 0.92, 'beside', 2),
  step(0.92, 0.92, 'beside', 1),
  ...SMALLER.map((k) => step(k, k, 'beside', 1)),
];
const NAMED_LAST = step(0.58, 0.58, 'beside', 1);

/**
 * A name that matters as much as the codes: whole down to the smallest type, which holds the
 * longest name and place in ordinary letters. Only past that (both long and in capitals) does the
 * name end in "…", so that the place under it stays on the label.
 */
const WHOLE: readonly LabelStep[] = [
  step(1, 1, 'above', null),
  step(1, 1, 'beside', null),
  ...[0.92, ...SMALLER, 0.58, 0.54].map((k) => step(k, k, 'beside', null)),
];
const WHOLE_LAST = step(0.54, 0.54, 'beside', 2);

/** A name that is a code. */
const CODED: readonly LabelStep[] = [
  ...[1, 0.85, 0.77, 0.69, 0.6, 0.5].map((k) => step(k, 1, 'above', null)),
  step(0.5, 1, 'beside', null),
];
const CODED_LAST = step(0.42, 0.77, 'beside', null);

const MM_PER_POINT = 25.4 / 72;

/** The widest a letter of the label's type is, as a share of its size (measured in Chromium). */
function letterWidth(letter: string): number {
  if (/[Iijl.,:; ]/.test(letter)) return 0.29;
  if (/[BEFJKLPRSTZ]/.test(letter)) return 0.71;
  if (/[A-Z]/.test(letter)) return letter === 'W' ? 1.06 : letter === 'M' ? 0.94 : 0.79;
  if (/[a-z]/.test(letter)) return letter === 'm' ? 0.93 : letter === 'w' ? 0.86 : 0.65;
  if (/[0-9]/.test(letter)) return 0.67;
  return /[-/_()]/.test(letter) ? 0.67 : 1.06;
}

/** The pieces a line may break between: after a space, a hyphen or a stroke. */
export function breakable(text: string): string[] {
  return text.match(/[^\s\-/]*[\s\-/]|[^\s\-/]+$/g) ?? [];
}

/** The lines `text` is counted to take in `width` millimetres at `size` points; a long piece breaks inside. */
export function linesAtMost(text: string, width: number, size: number): number {
  const em = size * MM_PER_POINT;
  let lines = 1;
  let used = 0;
  for (const piece of breakable(text)) {
    const letters = Array.from(piece, (c) => letterWidth(c) * em);
    const whole = letters.reduce((sum, w) => sum + w, 0);
    if (used > 0 && used + whole > width) {
      lines += 1;
      used = 0;
    }
    if (whole <= width) {
      used += whole;
      continue;
    }
    for (const w of letters) {
      if (used + w > width) {
        lines += 1;
        used = 0;
      }
      used += w;
    }
  }
  return lines;
}

/** How tall a label's words are counted to be in a step, in millimetres. */
export function heightAtMost(words: LabelWords, size: LabelSize, s: LabelStep): number {
  const box = LABEL_BOX[size];
  const nameType = words.nameIsCode ? box.binName : box.name;
  const nameLines = linesAtMost(words.name, box.width, nameType.size * s.name);
  const fields = words.fields.map(({ caption, value }) =>
    s.captions === 'above'
      ? box.caption.line * s.rest +
        linesAtMost(value, box.width, box.field.size * s.rest) * box.field.line * s.rest
      : linesAtMost(`${caption} ${value}`, box.width, box.field.size * s.rest) *
        box.field.line *
        s.rest,
  );
  const points =
    box.over.line * s.rest +
    Math.min(nameLines, s.nameLines ?? nameLines) * nameType.line * s.name +
    fields.reduce((sum, h) => sum + h, 0);
  return points * MM_PER_POINT + box.gap * s.rest * (1 + fields.length);
}

/** The first step, from the design's own sizes down, whose words fit the stock. */
export function labelStep(words: LabelWords, size: LabelSize): LabelStep {
  const [steps, last] = words.nameIsCode
    ? [CODED, CODED_LAST]
    : words.nameWhole
      ? [WHOLE, WHOLE_LAST]
      : [NAMED, NAMED_LAST];
  return steps.find((s) => heightAtMost(words, size, s) <= LABEL_BOX[size].height) ?? last;
}

/** A step's class name on a label. */
export function stepClass(s: LabelStep): string {
  const share = (n: number) => String(Math.round(n * 100));
  return `fit-${share(s.name)}-${share(s.rest)}-${s.captions}-${s.nameLines === null ? 'all' : String(s.nameLines)}`;
}
