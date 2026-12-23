// QR labels for serials, bins and packages (docs/03-roadmap-appendix/phase3.md §7.4, question 9
// (a)), one label per page at the label stock's exact size, as thermal label printers expect.
// Light theme only. The QR code carries `SP1:<kind>:<id>` (`labelPayload()` in @shakti/domain),
// so a scan opens the record whatever its name or code says by then.
import type { LabelSize } from '@shakti/contracts';
import { printCopy } from './copy';
import { html, trusted, type Html } from './html';
import {
  breakable,
  LABEL_BOX,
  labelStep,
  linesAtMost,
  stepClass,
  type LabelStep,
  type LabelWords,
} from './label-fit';
import { QUIET_ZONE, qrSvg } from './qr';
import { baseCss, type TemplateOptions } from './styles';

/** A serial's label: its company, item, SKU and serial number. */
export interface SerialLabelPrint {
  kind: 'serial';
  qrPayload: string;
  companyName: string;
  itemName: string;
  sku: string;
  serialNo: string;
}

/** A bin's label: its code large, for reading across an aisle, and its hub. */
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
// smaller, never cut (`labelStep()`).
//
// The code's picture holds its own four-module quiet zone, so it sits at the label's edge with no
// padding on that side. Every payload is 42 characters, a version 3 code of 29 modules, 37 with
// the quiet zone: on 50 × 25 mm stock the picture is 23 mm, a module about 0.62 mm (5 dots of a
// 203 dpi printer) and the code 18 mm; on 100 × 50 mm it is 46 mm, a module about 1.24 mm.
const frame: Record<LabelSize, string> = {
  '50x25': `
@page{size:50mm 25mm;margin:0;}
.label{width:50mm;height:25mm;padding:1mm 1.5mm 1mm 0;gap:0.5mm;}
.label .qr svg{width:23mm;height:23mm;display:block;}
`,
  '100x50': `
@page{size:100mm 50mm;margin:0;}
.label{width:100mm;height:50mm;padding:2mm 3mm 2mm 0;gap:1mm;}
.label .qr svg{width:46mm;height:46mm;display:block;}
`,
};

const shared = `
.label{display:flex;align-items:center;overflow:hidden;break-after:page;}
.label .text{min-width:0;display:flex;flex-direction:column;}
.label .over{color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.label .name{font-weight:590;overflow-wrap:anywhere;}
.label .field span{color:var(--text-muted);}
.label .field b{font-weight:590;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
`;

/** One step's rules: its type sizes, its captions, and where the name ends. */
function stepCss(step: LabelStep, size: LabelSize): string {
  const box = LABEL_BOX[size];
  const at = `.${stepClass(step)}`;
  const type = ({ size: pt, line }: { size: number; line: number }, share: number) =>
    `font-size:${(pt * share).toFixed(2)}pt;line-height:${(line * share).toFixed(2)}pt;`;
  const above = step.captions === 'above';
  return `
${at} .text{gap:${(box.gap * step.rest).toFixed(2)}mm;}
${at} .over{${type(box.over, step.rest)}}
${at} .name{${type(box.name, step.name)}}
.bin${at} .name{${type(box.binName, step.name)}}
${at} .field{${type(box.field, step.rest)}}
${above ? `${at} .field span{display:block;${type(box.caption, step.rest)}}` : ''}
${step.nameLines === null ? '' : `${at} .name{display:-webkit-box;-webkit-line-clamp:${String(step.nameLines)};-webkit-box-orient:vertical;overflow:hidden;}`}
`;
}

/** The stylesheet of a sheet: only the steps its labels use. */
function labelCss(steps: readonly LabelStep[], size: LabelSize): string {
  const used = new Map(steps.map((s) => [stepClass(s), s]));
  return `${frame[size]}${shared}${[...used.values()].map((s) => stepCss(s, size)).join('')}`;
}

/** What a label says beside its code. */
interface LabelText extends LabelWords {
  over: string;
}

/** The words of one label. */
export function labelText(label: LabelPrint): LabelText {
  const t = printCopy();
  switch (label.kind) {
    case 'serial':
      return {
        nameIsCode: false,
        nameWhole: false,
        over: label.companyName,
        name: label.itemName,
        fields: [
          { caption: t('label.item'), value: label.sku },
          { caption: t('label.serial'), value: label.serialNo },
        ],
      };
    case 'bin':
      return {
        nameIsCode: true,
        nameWhole: true,
        over: label.hubName,
        name: label.binCode,
        fields: [{ caption: t('label.hub'), value: label.hubCode }],
      };
    case 'package':
      return {
        nameIsCode: false,
        nameWhole: true,
        over: label.hubName,
        name: label.toName,
        fields: [
          { caption: t('label.challan'), value: label.challanNo },
          {
            caption: t('label.package'),
            value: t('label.packageOf', { n: label.packageNo, count: label.packageCount }),
          },
          ...(label.place === null ? [] : [{ caption: t('label.place'), value: label.place }]),
        ],
      };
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

function labelHtml(text: LabelText, size: LabelSize, step: LabelStep): Html {
  const box = LABEL_BOX[size];
  const name = (text.nameIsCode ? box.binName : box.name).size * step.name;
  const field = box.field.size * step.rest;
  return html`<div class="over">${text.over}</div>
    <div class="name">${words(text.name, box.width, name)}</div>
    ${text.fields.map(
      ({ caption, value }) =>
        html`<div class="field">
          <span>${caption}</span> <b>${words(value, box.width, field)}</b>
        </div>`,
    )}`;
}

/** One HTML document holding every label, one per page, in the order given. */
export async function renderLabelsHtml(
  labels: readonly LabelPrint[],
  size: LabelSize,
  options: TemplateOptions = {},
): Promise<string> {
  const codes = await Promise.all(labels.map((l) => qrSvg(l.qrPayload, QUIET_ZONE)));
  const texts = labels.map(labelText);
  const set = texts.map((text) => ({ text, step: labelStep(text, size) }));
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <style>
          ${trusted(baseCss(options))}${trusted(
            labelCss(
              set.map((s) => s.step),
              size,
            ),
          )}
        </style>
      </head>
      <body>
        ${set.map(
          ({ text, step }, i) =>
            html`<div class="label ${labels[i]?.kind ?? ''} ${stepClass(step)}">
              <div class="qr">${trusted(codes[i] ?? '')}</div>
              <div class="text">${labelHtml(text, size, step)}</div>
            </div>`,
        )}
      </body>
    </html>`.value;
}
