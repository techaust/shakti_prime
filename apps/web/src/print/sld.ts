// The single-line diagram of a DISCOM pack (J10, docs/03-roadmap-appendix/phase4.md §8.3): a
// rooftop system drawn from its records, from the solar array through the DC side, the
// inverter (and a battery where one is recorded) and the AC side to the net meter and the
// DISCOM's grid, with the earthing marks. It draws only the components and ratings the records
// name: a component with no record is a dashed box marked "Not recorded yet", and no fuse,
// isolator or surge-protector rating appears, since none is recorded. Inline SVG whose colours
// are the print page's light tokens (classes the template styles), so it prints light.
import type { PrintCopy } from './copy';
import { html, type Html } from './html';
import { linesAtMost } from './label-fit';

/** An inverter of the order, by its recorded rating. */
export interface SldInverter {
  kw: number;
  phase: 'single' | 'three' | null;
  count: number;
}

/** What the diagram draws, each fact as the records hold it (null when they do not). */
export interface SldFacts {
  /** The order's solar modules: how many, each distinct Wp, and the array's kWp in all. */
  array: { modules: number; wp: readonly number[]; kwp: string | null } | null;
  inverters: readonly SldInverter[];
  /** How many batteries the order holds; 0 draws none. */
  batteries: number;
  /** The application's sanctioned load in kW, `5.00`. */
  sanctionedLoadKw: string | null;
  discom: string | null;
}

/**
 * The diagram's own size: a unit is a pixel of the page, which is this wide between its margins, so
 * the words print at the size the template gives them (12 px, 9 pt). The same margin on both sides.
 */
const SLD_WIDTH = 680;

const BOX_W = 148;
/** Room for a company's name and the sanctioned load under the grid's title, six lines. */
const BOX_H = 136;
const BOX_Y = 10;
const BUS_Y = BOX_Y + BOX_H / 2;
const COLUMNS = [2, 178, 354, 530] as const;
/** Between two lines of a box, and from its top to its title and to its first line. */
const LINE = 17;
const TITLE_AT = 22;
const DETAIL_AT = 42;
/** Under the boxes: the earthing marks, and a battery where one is recorded. */
const UNDER = 64;
const BATTERY_H = 70;
const MAX_LINES = 4;
/** The width a box's words may take, in millimetres, and their size in points. */
const ROOM = ((BOX_W - 6) * 25.4) / 96;
const SIZE = 9;

const fits = (words: string) => linesAtMost(words, ROOM, SIZE) === 1;

/** A word too wide for a box by itself, in pieces that fit. */
function pieces(word: string): string[] {
  const out: string[] = [];
  let piece = '';
  for (const letter of word) {
    if (piece !== '' && !fits(piece + letter)) {
      out.push(piece);
      piece = '';
    }
    piece += letter;
  }
  return piece === '' ? out : [...out, piece];
}

/** Words broken into lines that fit a box, at most `MAX_LINES`, the last cut short with "…". */
export function wrapLines(text: string): string[] {
  const lines: string[] = [];
  let line = '';
  // A number keeps its unit: "10.00 kW" is one word here.
  const words = text.replace(/(\d)\s+(?=k?W)/g, '$1\u00a0').split(/[ \t\n]+/);
  for (const word of words.flatMap(pieces)) {
    const next = line === '' ? word : `${line} ${word}`;
    if (line === '' || fits(next)) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  if (lines.length <= MAX_LINES) return lines;
  const kept = lines.slice(0, MAX_LINES);
  kept[MAX_LINES - 1] = `${kept[MAX_LINES - 1] ?? ''}…`;
  return kept;
}

/** How many detail lines a box of height `h` holds under its title (six in a component's box). */
export const linesHeld = (h: number): number => Math.floor((h - DETAIL_AT - 6) / LINE) + 1;

/**
 * A box's detail lines, each wrapped: `details` when they fit in `held` lines, else `summary`
 * (which says where the rest is), so no line ever runs below the box.
 */
export function fitLines(
  details: readonly string[],
  summary: readonly string[],
  held = MAX_LINES,
): string[] {
  const lines = details.flatMap((d) => wrapLines(d));
  return lines.length <= held ? lines : summary.flatMap((d) => wrapLines(d));
}

/** A plain number as printed: `5`, `5.5`, `13.25`. */
const plain = (n: number) => String(Number(n.toFixed(2)));

/**
 * A component's box: its title and detail lines; dashed when the records name none. It draws
 * only the lines its height holds, the last cut short with "…" (`fitLines` keeps a box's details
 * within it first).
 */
function box(
  x: number,
  y: number,
  h: number,
  title: string,
  details: readonly string[],
  missing: boolean,
): Html {
  const wrapped = details.flatMap((d) => wrapLines(d));
  const held = linesHeld(h);
  const lines = wrapped.slice(0, held);
  if (wrapped.length > held) lines[held - 1] = `${lines[held - 1] ?? ''}…`;
  const middle = x + BOX_W / 2;
  const at = (line: number) => y + DETAIL_AT + line * LINE;
  return html`<g class="${missing ? 'sld-box sld-missing' : 'sld-box'}">
    <rect x="${x}" y="${y}" width="${BOX_W}" height="${h}" rx="6" />
    <text x="${middle}" y="${y + TITLE_AT}" class="sld-title">${title}</text>
    ${lines.map((line, i) => html`<text x="${middle}" y="${at(i)}" class="sld-detail">${line}</text>`)}
  </g>`;
}

/** The earthing mark under a point: a drop and three bars, with its word. */
function earth(x: number, from: number, word: string): Html {
  const top = from + 30;
  return html`<g class="sld-earth">
    <line x1="${x}" y1="${from}" x2="${x}" y2="${top}" />
    <line x1="${x - 14}" y1="${top}" x2="${x + 14}" y2="${top}" />
    <line x1="${x - 9}" y1="${top + 5}" x2="${x + 9}" y2="${top + 5}" />
    <line x1="${x - 4}" y1="${top + 10}" x2="${x + 4}" y2="${top + 10}" />
    <text x="${x}" y="${top + 26}" class="sld-note">${word}</text>
  </g>`;
}

/** A connection between two boxes on the bus, with the side it carries above it. */
function link(x1: number, x2: number, word: string): Html {
  return html`<g class="sld-link">
    <line x1="${x1}" y1="${BUS_Y}" x2="${x2}" y2="${BUS_Y}" />
    <text x="${(x1 + x2) / 2}" y="${BUS_Y - 8}" class="sld-note">${word}</text>
  </g>`;
}

/**
 * The single-line diagram as inline SVG, its words from the print catalogue (`t`), its
 * values from `facts` only.
 */
export function singleLineDiagram(facts: SldFacts, t: PrintCopy): Html {
  const missing = t('discomPack.missing');
  const [arrayX, inverterX, meterX, gridX] = COLUMNS;
  const array = facts.array;
  const arrayDetails =
    array === null
      ? [missing]
      : [
          array.wp.length === 1
            ? t('discomPack.sld.modules', { count: array.modules, wp: plain(array.wp[0] ?? 0) })
            : t('discomPack.sld.modulesMixed', { count: array.modules }),
          array.kwp === null ? missing : t('discomPack.sld.kwp', { kwp: array.kwp }),
        ];
  // Each inverter line of the order, or, when they need more lines than the box holds, how many
  // and their kW in all, with each one listed on the cover.
  const inverterDetails =
    facts.inverters.length === 0
      ? [missing]
      : fitLines(
          facts.inverters.map((inv) =>
            t('discomPack.sld.inverter', {
              count: inv.count,
              kw: plain(inv.kw),
              phase: inv.phase ?? 'none',
            }),
          ),
          [
            t('discomPack.sld.invertersInAll', {
              count: facts.inverters.reduce((sum, inv) => sum + inv.count, 0),
              kw: plain(facts.inverters.reduce((sum, inv) => sum + inv.count * inv.kw, 0)),
            }),
            t('discomPack.sld.invertersOnCover'),
          ],
          linesHeld(BOX_H),
        );
  const gridDetails = [
    facts.discom ?? missing,
    facts.sanctionedLoadKw === null
      ? t('discomPack.sld.loadMissing')
      : t('discomPack.sld.load', { kw: facts.sanctionedLoadKw }),
  ];
  const batteryY = BOX_Y + BOX_H + UNDER;
  const height = facts.batteries > 0 ? batteryY + BATTERY_H + 2 : BOX_Y + BOX_H + UNDER;
  return html`<svg
    class="sld"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 ${SLD_WIDTH} ${height}"
    role="img"
    aria-label="${t('discomPack.sld.title')}"
  >
    ${link(arrayX + BOX_W, inverterX, t('discomPack.sld.dc'))}
    ${link(inverterX + BOX_W, meterX, t('discomPack.sld.ac'))}
    ${link(meterX + BOX_W, gridX, t('discomPack.sld.ac'))}
    ${box(arrayX, BOX_Y, BOX_H, t('discomPack.sld.array'), arrayDetails, array === null)}
    ${box(
      inverterX,
      BOX_Y,
      BOX_H,
      t('discomPack.sld.inverterTitle'),
      inverterDetails,
      facts.inverters.length === 0,
    )}
    ${box(meterX, BOX_Y, BOX_H, t('discomPack.sld.meter'), [t('discomPack.sld.meterDetail')], false)}
    ${box(gridX, BOX_Y, BOX_H, t('discomPack.sld.grid'), gridDetails, facts.discom === null)}
    ${
      facts.batteries > 0
        ? html`<g class="sld-link">
              <line
                x1="${inverterX + BOX_W / 2}"
                y1="${BOX_Y + BOX_H}"
                x2="${inverterX + BOX_W / 2}"
                y2="${batteryY}"
              />
              <text x="${inverterX + BOX_W / 2 + 22}" y="${BOX_Y + BOX_H + 34}" class="sld-note">
                ${t('discomPack.sld.dc')}
              </text>
            </g>
            ${box(
              inverterX,
              batteryY,
              BATTERY_H,
              t('discomPack.sld.battery'),
              [t('discomPack.sld.batteries', { count: facts.batteries })],
              false,
            )}`
        : ''
    }
    ${earth(arrayX + BOX_W / 2, BOX_Y + BOX_H, t('discomPack.sld.earth'))}
    ${earth(
      facts.batteries > 0 ? inverterX + BOX_W - 20 : inverterX + BOX_W / 2,
      BOX_Y + BOX_H,
      t('discomPack.sld.earth'),
    )}
    ${earth(meterX + BOX_W / 2, BOX_Y + BOX_H, t('discomPack.sld.earth'))}
  </svg>`;
}
