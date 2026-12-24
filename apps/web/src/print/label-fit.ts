// How large a label's words are set, so that nothing that tells one record from another is cut
// (INV-07): a serial, an item code or a bin code prints whole up to the longest the contracts
// allow. The page runs no script, so the lines are counted here from the widest each letter of
// Inter can be. The count is close, not exact: Chromium may break a code elsewhere and take up to
// a line more, which the margin left around the words takes in. `print.spec.ts` checks on the
// longest labels that nothing leaves the paper. An ordinary label keeps the first step, the
// design's own sizes.
import type { LabelKind, LabelSize } from '@shakti/contracts';

/** The largest letters or figures a bin label sets large: the shelf at the end of its code. */
const LARGE_PART = 5;

/**
 * A bin's code in two: the end, which tells one shelf from the next and is set large, and what
 * comes before it. The end is the code's last pieces, cut after its dashes, for as long as they
 * hold five letters or figures at most; a piece is never cut, so a last piece longer than that is
 * the end by itself, and a short code is all end.
 */
export function binCodeParts(code: string): { before: string; end: string } {
  const pieces = code.match(/[^-]*-+|[^-]+$/g) ?? [code];
  const letters = (piece: string) => piece.replaceAll('-', '').length;
  let from = pieces.length - 1;
  let held = letters(pieces[from] ?? '');
  while (from > 0 && held + letters(pieces[from - 1] ?? '') <= LARGE_PART) {
    from -= 1;
    held += letters(pieces[from] ?? '');
  }
  return { before: pieces.slice(0, from).join(''), end: pieces.slice(from).join('') };
}

/** What a row of a label is, which sets its type. */
export type LabelPart =
  /** Whose it is: the company, or the hub, on one line. */
  | 'over'
  /** What the label is read for: a serial, a bin's end, a package's place among the others. */
  | 'lead'
  /** The item's name, or whom a package goes to. */
  | 'name'
  /** What a bin's code says before its end. */
  | 'before'
  /** Where a package goes. */
  | 'place'
  /** An item's code, a hub's, a challan's number. */
  | 'field'
  /** What the row under it is. */
  | 'caption';

/** One row of a label's words, from the top. */
export interface LabelRow {
  part: Exclude<LabelPart, 'caption' | 'before'>;
  /** What the value is, before it on its own line ("Challan number"). */
  title?: string;
  text: string;
  /** What tells it from another that begins alike, printed whole wherever its one line may be cut. */
  code?: string;
  /** A line of its own over the text, close to it: a caption may go, a code's beginning never. */
  above?: { part: 'caption' | 'before'; text: string };
}

/** One way to set a label: the scale of its type, and what goes first when room is short. */
export interface LabelStep {
  /** The size of what the label is read for, as a share of the design's. */
  lead: number;
  /** That it stands on one line. */
  leadOnOneLine: boolean;
  /** The name's size and the other words', as a share of the design's. */
  name: number;
  rest: number;
  /** Whether the captions print. */
  captions: boolean;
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
  type: Record<LabelKind, Partial<Record<LabelPart, TypeSize>>>;
}

const type = (size: number, line: number): TypeSize => ({ size, line });

/** Each stock's room beside the code and the design's type for each kind of label, in points. */
export const LABEL_BOX: Record<LabelSize, LabelBox> = {
  '50x25': {
    width: 29.5,
    height: 23,
    gap: 0.6,
    type: {
      serial: {
        name: type(7, 8.5),
        field: type(6.5, 7.5),
        caption: type(6.5, 7.5),
        lead: type(9, 10.5),
        over: type(6.5, 7.5),
      },
      bin: {
        over: type(6.5, 7.5),
        before: type(9, 10.5),
        lead: type(30, 29),
        field: type(6.5, 7.5),
      },
      package: {
        over: type(6.5, 7.5),
        lead: type(14, 15),
        caption: type(6.5, 7.5),
        name: type(8, 9.5),
        place: type(7, 8.5),
        field: type(6.5, 7.5),
      },
    },
  },
  '100x50': {
    width: 50,
    height: 46,
    gap: 1.2,
    type: {
      serial: {
        name: type(12, 14.5),
        field: type(10, 12),
        caption: type(8, 10),
        lead: type(15, 18),
        over: type(8, 10),
      },
      bin: {
        over: type(9, 11),
        before: type(16, 19),
        lead: type(52, 51),
        field: type(9, 11),
      },
      package: {
        over: type(8.5, 10.5),
        lead: type(28, 30),
        caption: type(8, 10),
        name: type(13, 15.5),
        place: type(10.5, 13),
        field: type(9, 11),
      },
    },
  },
};

const step = (
  lead: number,
  leadOnOneLine: boolean,
  name: number,
  rest: number,
  captions: boolean,
  nameLines: number | null = null,
): LabelStep => ({ lead, leadOnOneLine, name, rest, captions, nameLines });

/**
 * Each kind's steps, from the design's sizes down, and its last, which holds the widest letters.
 * What the label is read for stays larger than everything else in every step.
 */
const STEPS: Record<LabelKind, { steps: readonly LabelStep[]; last: LabelStep }> = {
  // The item's name is in words beside two codes that identify the record: it ends in "…" after
  // its second line before the type gets small, and after its first before it gets smaller still.
  serial: {
    steps: [
      step(1, true, 1, 1, true),
      step(0.89, false, 1, 1, true),
      step(0.89, false, 1, 1, false),
      step(0.89, false, 1, 1, false, 2),
      step(0.83, false, 0.92, 0.92, false, 2),
      step(0.83, false, 0.92, 0.92, false, 1),
      step(0.78, false, 0.85, 0.85, false, 1),
      step(0.7, false, 0.77, 0.77, false, 1),
      step(0.62, false, 0.77, 0.77, false, 1),
      step(0.6, false, 0.69, 0.69, false, 1),
      step(0.55, false, 0.69, 0.69, false, 1),
    ],
    last: step(0.5, false, 0.62, 0.62, false, 1),
  },
  // A bin has no name: the end of its code shrinks until it stands on one line, then breaks.
  bin: {
    steps: [
      ...[1, 0.87, 0.75, 0.64, 0.54, 0.45, 0.39, 0.34].map((lead) => step(lead, true, 1, 1, true)),
      ...[0.45, 0.4, 0.36].map((lead) => step(lead, false, 1, 1, true)),
      step(0.36, false, 0.9, 0.9, true),
      step(0.32, false, 0.8, 0.8, true),
    ],
    last: step(0.28, false, 0.7, 0.7, true),
  },
  // Whom a package goes to and where matter as much as its codes: whole down to the smallest
  // type, which holds the longest of both. Only past that does the name end in "…", so that the
  // place under it stays on the label.
  package: {
    steps: [
      step(1, true, 1, 1, true),
      step(1, true, 1, 1, false),
      step(0.85, true, 0.85, 0.92, false),
      step(0.72, true, 0.77, 0.85, false),
      step(0.6, true, 0.69, 0.77, false),
      step(0.5, true, 0.62, 0.69, false),
      step(0.45, true, 0.55, 0.62, false),
      step(0.4, true, 0.48, 0.55, false),
      step(0.36, true, 0.42, 0.5, false),
      step(0.3, true, 0.4, 0.45, false),
    ],
    last: step(0.3, true, 0.4, 0.45, false, 2),
  },
};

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

/** Beside its code a cut name keeps at least this share of the line; a longer code goes under it. */
export const START_SHARE = 0.5;
/** The room between the two, as a share of the type's size. */
export const CODE_GAP = 0.5;

/** Whether a row's one line may be too short for its text, so that it ends in "…". */
export const mayBeCut = ({ text }: Pick<LabelRow, 'text'>, width: number, size: number): boolean =>
  linesAtMost(text, width, size) > 1;

/** The lines a cut name's code is counted to take under it: none when it stands beside the name. */
function codeLines(code: string, width: number, size: number): number {
  const beside = width * (1 - START_SHARE) - CODE_GAP * size * MM_PER_POINT;
  return linesAtMost(code, beside, size) === 1 ? 0 : linesAtMost(code, width, size);
}

/** The share of the design's size a row's part has in a step. */
export function shareOf(part: LabelPart, s: LabelStep): number {
  if (part === 'lead') return s.lead;
  return part === 'name' ? s.name : s.rest;
}

/** A row's text as it is printed: its title before it, when it has one. */
export const rowText = ({ title, text }: Pick<LabelRow, 'title' | 'text'>): string =>
  title === undefined ? text : `${title} ${text}`;

/** The type of a kind's part on a stock, at a step's share. */
export function typeOf(
  kind: LabelKind,
  part: LabelPart,
  size: LabelSize,
  s: LabelStep,
): TypeSize & { share: number } {
  const at = LABEL_BOX[size].type[kind][part];
  if (at === undefined) throw new Error(`a ${kind} label has no ${part}`);
  const share = shareOf(part, s);
  return { size: at.size * share, line: at.line * share, share };
}

/** How tall a label's words are counted to be in a step, in millimetres. */
export function heightAtMost(
  kind: LabelKind,
  rows: readonly LabelRow[],
  size: LabelSize,
  s: LabelStep,
): number {
  const { width, gap } = LABEL_BOX[size];
  const height = (part: LabelPart, row: Pick<LabelRow, 'title' | 'text'>, most: number | null) => {
    const { size: pt, line } = typeOf(kind, part, size, s);
    // A value that does not fit beside its title stands whole under it.
    const beside = linesAtMost(rowText(row), width, pt);
    const lines =
      row.title === undefined || beside === 1 ? beside : 1 + linesAtMost(row.text, width, pt);
    return Math.min(lines, most ?? lines) * line;
  };
  const points = rows.reduce((sum, row) => {
    const most = row.part === 'over' ? 1 : row.part === 'name' ? s.nameLines : null;
    const over =
      row.above === undefined || (row.above.part === 'caption' && !s.captions)
        ? 0
        : height(row.above.part, row.above, null);
    const { size: pt, line } = typeOf(kind, row.part, size, s);
    const under =
      row.code !== undefined && mayBeCut(row, width, pt)
        ? codeLines(row.code, width, pt) * line
        : 0;
    return sum + over + height(row.part, row, most) + under;
  }, 0);
  return points * MM_PER_POINT + gap * s.rest * (rows.length - 1);
}

/** The first step, from the design's own sizes down, whose words fit the stock. */
export function labelStep(kind: LabelKind, rows: readonly LabelRow[], size: LabelSize): LabelStep {
  const { steps, last } = STEPS[kind];
  const lead = rows.find((row) => row.part === 'lead')?.text ?? '';
  const { width, height } = LABEL_BOX[size];
  return (
    steps.find(
      (s) =>
        (!s.leadOnOneLine || linesAtMost(lead, width, typeOf(kind, 'lead', size, s).size) === 1) &&
        heightAtMost(kind, rows, size, s) <= height,
    ) ?? last
  );
}

/** A step's class name on a label. */
export function stepClass(s: LabelStep): string {
  const share = (n: number) => String(Math.round(n * 100));
  return `fit-${share(s.lead)}-${share(s.name)}-${share(s.rest)}-${s.captions ? 'captions' : 'plain'}-${s.nameLines === null ? 'all' : String(s.nameLines)}`;
}
