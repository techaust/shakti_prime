// QR labels for serials, bins and packages (docs/03-roadmap-appendix/phase3.md §7.4, question 9
// (a)), one label per page at the label stock's exact size, as thermal label printers expect.
// Light theme only. The QR code carries `SP1:<kind>:<id>` (`labelPayload()` in @shakti/domain),
// so a scan opens the record whatever its name or code says by then.
import type { LabelSize } from '@shakti/contracts';
import { labelColors } from '@shakti/tokens';
import { printCopy } from './copy';
import { html, trusted, type Html } from './html';
import {
  binCodeParts,
  breakable,
  CODE_GAP,
  LABEL_BOX,
  labelStep,
  linesAtMost,
  mayBeCut,
  START_SHARE,
  stepClass,
  typeOf,
  type LabelPart,
  type LabelRow,
  type LabelStep,
} from './label-fit';
import { QUIET_ZONE, qrSvg } from './qr';
import { baseCss, type TemplateOptions } from './styles';

/** A serial's label: its item, SKU and serial number, and its company. */
export interface SerialLabelPrint {
  kind: 'serial';
  qrPayload: string;
  companyName: string;
  itemName: string;
  sku: string;
  serialNo: string;
}

/** A bin's label: the end of its code large, for reading across an aisle, and its hub. */
export interface BinLabelPrint {
  kind: 'bin';
  qrPayload: string;
  hubName: string;
  hubCode: string;
  binCode: string;
}

/**
 * A dispatch package's label (D2): the dispatch's challan, the package's place among its packages,
 * and who and where it goes to; no place on one the customer collects at the hub.
 */
export interface PackageLabelPrint {
  kind: 'package';
  qrPayload: string;
  hubName: string;
  hubCode: string;
  challanNo: string;
  packageNo: number;
  packageCount: number;
  toName: string;
  place: string | null;
}

export type LabelPrint = SerialLabelPrint | BinLabelPrint | PackageLabelPrint;

/** The label stock in millimetres, by size. */
export const LABEL_STOCK: Record<LabelSize, { widthMm: number; heightMm: number }> = {
  '50x25': { widthMm: 50, heightMm: 25 },
  '100x50': { widthMm: 100, heightMm: 50 },
};

// Label text is set in points for the printed size (`LABEL_BOX`); the design's smallest is 6.5 pt
// (about 1.7 mm cap height), readable on a 203 dpi thermal print. Codes too long for it are set
// smaller, never cut (`labelStep()`). Every word and the code are pure black on white
// (`labelColors`): a thermal printer prints black or nothing, and a grey becomes loose dots.
//
// The code's picture holds its own four-module quiet zone, so it sits at the label's edge with no
// padding on that side. Every payload is 42 characters, a version 3 code of 29 modules, 37 with
// the quiet zone: on 50 × 25 mm stock the picture is 18.5 mm, a module 0.5 mm, which is 4 dots of
// a 203 dpi printer; on 100 × 50 mm it is 46 mm, a module about 1.24 mm.
const frame: Record<LabelSize, string> = {
  '50x25': `
@page{size:50mm 25mm;margin:0;}
.label{width:50mm;height:25mm;padding:1mm 1.5mm 1mm 0;gap:0.5mm;}
.label .qr svg{width:18.5mm;height:18.5mm;display:block;}
`,
  '100x50': `
@page{size:100mm 50mm;margin:0;}
.label{width:100mm;height:50mm;padding:2mm 3mm 2mm 0;gap:1mm;}
.label .qr svg{width:46mm;height:46mm;display:block;}
`,
};

const shared = `
.label{display:flex;align-items:center;overflow:hidden;break-after:page;color:${labelColors.ink};background:${labelColors.paper};}
.label .qr{flex:none;}
.label .text{flex:1;min-width:0;display:flex;flex-direction:column;font-variant-numeric:tabular-nums;}
.label .text div{overflow-wrap:anywhere;}
.label .text .over{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.label .text .long{display:flex;flex-wrap:wrap;column-gap:${String(CODE_GAP)}em;overflow:visible;}
.label .long .start{flex:1 1 ${String(START_SHARE * 100)}%;min-width:0;overflow:hidden;text-overflow:ellipsis;}
.label .long .value{flex:none;white-space:normal;}
.label .name,.label .before,.label .place{font-weight:510;}
.label .lead,.package .name{font-weight:590;}
.label .name{text-wrap:balance;}
.label .value{display:inline-block;max-width:100%;}
`;

/** One step's rules for one kind of label: its type sizes, and where the name ends. */
function stepCss(kind: LabelPrint['kind'], step: LabelStep, size: LabelSize): string {
  const { gap, type } = LABEL_BOX[size];
  const at = `.${kind}.${stepClass(step)}`;
  const parts = Object.keys(type[kind]) as LabelPart[];
  return `
${at} .text{gap:${(gap * step.rest).toFixed(2)}mm;}
${parts
  .map((part) => {
    const { size: pt, line } = typeOf(kind, part, size, step);
    return `${at} .${part}{font-size:${pt.toFixed(2)}pt;line-height:${line.toFixed(2)}pt;}`;
  })
  .join('\n')}
${step.nameLines === null ? '' : `${at} .name{display:-webkit-box;-webkit-line-clamp:${String(step.nameLines)};-webkit-box-orient:vertical;overflow:hidden;}`}
`;
}

/** The stylesheet of a sheet: only the steps its labels use. */
function labelCss(
  set: readonly { kind: LabelPrint['kind']; step: LabelStep }[],
  size: LabelSize,
): string {
  const used = new Map(set.map((s) => [`${s.kind} ${stepClass(s.step)}`, s]));
  const steps = [...used.values()].map(({ kind, step }) => stepCss(kind, step, size));
  return `${frame[size]}${shared}${steps.join('')}`;
}

/**
 * The words of one label, from the top, by what its reader looks for: an item's name and the
 * number that is its own, the shelf at the end of a bin's code, which package of how many this is
 * and where it goes.
 */
export function labelRows(label: LabelPrint): LabelRow[] {
  const t = printCopy();
  switch (label.kind) {
    case 'serial':
      return [
        { part: 'name', text: label.itemName },
        { part: 'field', text: label.sku },
        {
          part: 'lead',
          text: label.serialNo,
          above: { part: 'caption', text: t('label.serial') },
        },
        { part: 'over', text: label.companyName },
      ];
    case 'bin': {
      const { before, end } = binCodeParts(label.binCode);
      return [
        { part: 'over', text: label.hubName },
        {
          part: 'lead',
          text: end,
          ...(before === '' ? {} : { above: { part: 'before', text: before } }),
        },
        { part: 'field', title: t('label.hub'), text: label.hubCode },
      ];
    }
    case 'package':
      return [
        { part: 'over', text: label.hubName, code: label.hubCode },
        {
          part: 'lead',
          text: t('label.packageOf', { n: label.packageNo, count: label.packageCount }),
        },
        {
          part: 'name',
          text: label.toName,
          ...(label.place === null ? {} : { above: { part: 'caption', text: t('label.place') } }),
        },
        ...(label.place === null ? [] : [{ part: 'place' as const, text: label.place }]),
        { part: 'field', title: t('label.challan'), text: label.challanNo },
      ];
  }
}

/** Text of more than one line, which may break after a hyphen or a stroke before anywhere else. */
function words(text: string, width: number, size: number): Html {
  if (linesAtMost(text, width, size) === 1) return html`${text}`;
  const pieces = breakable(text);
  return html`${pieces.map((piece, i) =>
    i < pieces.length - 1 && /[-/]$/.test(piece) ? html`${piece}<wbr />` : piece,
  )}`;
}

function rowHtml(kind: LabelPrint['kind'], row: LabelRow, size: LabelSize, step: LabelStep): Html {
  const { width } = LABEL_BOX[size];
  const line = (part: LabelPart, text: string, title?: string) => {
    const said = words(text, width, typeOf(kind, part, size, step).size);
    return html`<div class="${part}">
      ${title === undefined ? said : html`${title} <span class="value">${said}</span>`}
    </div>`;
  };
  // One line holds whose it is: a name that may end in "…" there has its code whole beside it, or
  // under it where the code is long.
  if (row.code !== undefined && mayBeCut(row, width, typeOf(kind, row.part, size, step).size)) {
    return html`<div class="${row.part} long">
      <span class="start">${row.text}</span> <span class="value">${row.code}</span>
    </div>`;
  }
  const text = line(row.part, row.text, row.title);
  if (row.above === undefined) return text;
  if (row.above.part === 'caption') {
    return html`<div>${step.captions && line('caption', row.above.text)}${text}</div>`;
  }
  // A bin's code is one word however it is set, so it is named whole to whoever hears the page.
  return html`<div role="group" aria-label="${row.above.text}${row.text}">
    ${line('before', row.above.text)}${text}
  </div>`;
}

/** One HTML document holding every label, one per page, in the order given. */
export async function renderLabelsHtml(
  labels: readonly LabelPrint[],
  size: LabelSize,
  options: TemplateOptions = {},
): Promise<string> {
  const ink = { dark: labelColors.ink, light: labelColors.paper };
  const codes = await Promise.all(labels.map((l) => qrSvg(l.qrPayload, QUIET_ZONE, ink)));
  const set = labels.map((label) => {
    const rows = labelRows(label);
    return { kind: label.kind, rows, step: labelStep(label.kind, rows, size) };
  });
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <style>
          ${trusted(baseCss(options))}${trusted(labelCss(set, size))}
        </style>
      </head>
      <body>
        ${set.map(
          ({ kind, rows, step }, i) =>
            html`<div class="label ${kind} ${stepClass(step)}">
              <div class="qr">${trusted(codes[i] ?? '')}</div>
              <div class="text">${rows.map((row) => rowHtml(kind, row, size, step))}</div>
            </div>`,
        )}
      </body>
    </html>`.value;
}
