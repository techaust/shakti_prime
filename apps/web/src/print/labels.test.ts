import { LABEL_SIZES, newId, type LabelSize } from '@shakti/contracts';
import { parseLabelPayload, WORKSHOP_DEFAULTS } from '@shakti/domain';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { labelPrintsOf } from './documents';
import {
  longestLabels,
  spikeBinLabels,
  spikeLabels,
  spikePackageLabels,
} from './fixtures/spike-documents';
import {
  binCodeParts,
  breakable,
  heightAtMost,
  LABEL_BOX,
  labelStep,
  linesAtMost,
  typeOf,
  type LabelPart,
} from './label-fit';
import { labelRows, renderLabelsHtml, type LabelPrint } from './label-template';
import { QUIET_ZONE, qrMatrix } from './qr';

/**
 * INV-07 (docs/03-roadmap-appendix/phase3.md §7.4): every label's QR code, as the template prints
 * it, decodes back to its payload with jsQR, and the payload back to its record. The code is read
 * from the label's own SVG: its path is drawn into pixels here, module by module, so the test
 * needs no browser; the journeys' snapshots and the batch measure print it with Chromium.
 */

/** Each QR code's SVG in a label page, in order. */
function svgsOf(page: string): string[] {
  return page.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
}

/**
 * The dark modules of a code `qrcode` drew as SVG: one path of horizontal runs, `M x y` and
 * `m dx dy` moving the pen, `h n` a run of n modules on the row at y - 0.5.
 */
function modulesOf(svg: string): { size: number; dark: Set<string> } {
  const size = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)?.[1]);
  const d = /<path stroke="[^"]+" d="([^"]+)"/.exec(svg)?.[1];
  if (!Number.isInteger(size) || d === undefined) throw new Error('not a QR code drawn by qrcode');
  const dark = new Set<string>();
  let x = 0;
  let y = 0;
  for (const [, op, args] of d.matchAll(/([MmHh])([^MmHh]*)/g)) {
    const n = (args ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (op === 'M') [x, y] = [n[0] ?? 0, n[1] ?? 0];
    else if (op === 'm') [x, y] = [x + (n[0] ?? 0), y + (n[1] ?? 0)];
    else {
      const run = op === 'h' ? (n[0] ?? 0) : (n[0] ?? 0) - x;
      for (let i = 0; i < run; i += 1) dark.add(`${String(x + i)},${String(Math.floor(y))}`);
      x += run;
    }
  }
  return { size, dark };
}

/**
 * The code as RGBA pixels, 6 to a module, exactly as drawn: the quiet zone round it is only the
 * one the label's own picture holds, so a code drawn without one is not helped to a read.
 */
function decode(svg: string): string | undefined {
  const { size, dark } = modulesOf(svg);
  const scale = 6;
  const width = size * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const cell of dark) {
    const [mx, my] = cell.split(',').map(Number) as [number, number];
    for (let py = 0; py < scale; py += 1) {
      for (let px = 0; px < scale; px += 1) {
        const at = ((my * scale + py) * width + mx * scale + px) * 4;
        pixels[at] = 17;
        pixels[at + 1] = 17;
        pixels[at + 2] = 17;
      }
    }
  }
  return jsQR(pixels, width, width)?.data;
}

const KINDS: [string, LabelPrint[]][] = [
  ['serial', spikeLabels(3)],
  ['bin', spikeBinLabels(3)],
  ['package', spikePackageLabels(3)],
];

describe('every label’s QR code decodes back to its payload (INV-07)', () => {
  for (const [kind, labels] of KINDS) {
    for (const size of LABEL_SIZES) {
      it(`a ${kind} label at ${size} mm`, async () => {
        const codes = svgsOf(await renderLabelsHtml(labels, size));
        expect(codes).toHaveLength(labels.length);
        for (const [i, label] of labels.entries()) {
          const read = decode(codes[i] ?? '');
          expect(read).toBe(label.qrPayload);
          expect(parseLabelPayload(read ?? '')).toMatchObject({ kind: 'label', labelKind: kind });
        }
      });

      it(`a ${kind} label at ${size} mm keeps four light modules round its code`, async () => {
        const codes = svgsOf(await renderLabelsHtml(labels, size));
        for (const [i, label] of labels.entries()) {
          const { size: drawn, dark } = modulesOf(codes[i] ?? '');
          expect(drawn).toBe(qrMatrix(label.qrPayload).length + 2 * QUIET_ZONE);
          const inside = (n: number) => n >= QUIET_ZONE && n < drawn - QUIET_ZONE;
          const outside = [...dark].filter((cell) => {
            const [x, y] = cell.split(',').map(Number) as [number, number];
            return !inside(x) || !inside(y);
          });
          expect(outside).toEqual([]);
        }
      });
    }
  }

  it('reads the record’s id back from a sheet the worker loaded', async () => {
    const ids = [newId(), newId()];
    const labels = labelPrintsOf({
      labelKind: 'bin',
      labels: ids.map((id, i) => ({
        id,
        binCode: `R01-S0${String(i + 1)}`,
        hubCode: 'JPR',
        hubName: 'Jaipur godown',
      })),
    });
    const codes = svgsOf(await renderLabelsHtml(labels, '50x25'));
    expect(codes.map((svg) => parseLabelPayload(decode(svg) ?? ''))).toEqual(
      ids.map((id) => ({ kind: 'label', labelKind: 'bin', id })),
    );
  });
});

describe('the label kinds', () => {
  it('print on the stock the workshop default names: 50 × 25 mm, packages 100 × 50 mm', () => {
    const sizes: Record<string, LabelSize> = WORKSHOP_DEFAULTS.labels.sizeByKind;
    expect(sizes).toEqual({ serial: '50x25', bin: '50x25', package: '100x50' });
  });

  /** Each text of a label where it first stands on the page: in this order, from the top. */
  const inOrder = (page: string, texts: readonly string[]) => {
    const at = texts.map((text) => page.indexOf(text, page.indexOf('<body>')));
    expect(at).not.toContain(-1);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
  };

  it('a serial label names the item, SKU and serial number, and the company last', async () => {
    inOrder(await renderLabelsHtml(spikeLabels(1), '50x25'), [
      'Pump controller with remote monitoring, 7.5 HP',
      'ASH-PC-075',
      en.print.label.serial,
      'ASH26C000001',
      'Agro Solar Hub',
    ]);
  });

  it('a bin label names the bin and its hub', async () => {
    const page = await renderLabelsHtml(spikeBinLabels(1), '50x25');
    expect(page).toContain('<div class="label bin ');
    // Its code whole for whoever hears the page, and in two on the paper.
    inOrder(page, [
      'Jaipur godown',
      'R04-S01',
      'R04-',
      'S01',
      `${en.print.label.hub} <span class="value">JPR`,
    ]);
    expect(page).toMatch(/<div class="before">\s*R04-\s*<\/div><div class="lead">\s*S01\s*<\/div>/);
  });

  it('a package label names the dispatch, the package of how many, the customer and place', async () => {
    inOrder(await renderLabelsHtml(spikePackageLabels(4).slice(1, 2), '100x50'), [
      'Jaipur godown',
      '2 of 4',
      en.print.label.place,
      'Ramesh Kumar Meena',
      'Village Rampura, Chomu',
      `${en.print.label.challan} <span class="value">ASH/DC/2026-27/000127`,
    ]);
  });

  it('a package the customer collects names no place to deliver to', async () => {
    const [label] = spikePackageLabels(1);
    if (label === undefined) throw new Error('a label');
    const page = await renderLabelsHtml([{ ...label, place: null }], '100x50');
    expect(page).toContain('Ramesh Kumar Meena');
    expect(page).not.toContain(en.print.label.place);
  });

  it('escapes what a person typed, so a name cannot become markup', async () => {
    const [label] = spikeLabels(1);
    if (label === undefined) throw new Error('a label');
    const page = await renderLabelsHtml([{ ...label, itemName: '<img src=x>' }], '50x25');
    expect(page).not.toContain('<img src=x>');
    expect(page).toContain('&lt;img src=x&gt;');
  });
});

describe('the end of a bin’s code, set large', () => {
  // The last pieces, cut after the dashes, for as long as they hold five letters or figures.
  it.each([
    ['RACK-12-SHELF-04-B', 'RACK-12-SHELF-', '04-B'],
    ['R04-S01', 'R04-', 'S01'],
    // Five fit, six do not.
    ['A-12-34', '', 'A-12-34'],
    ['AB-12-34', 'AB-', '12-34'],
    ['R1-ABCDE', 'R1-', 'ABCDE'],
    // A short code is large whole, and so is one with no dash; a piece is never cut.
    ['A1', '', 'A1'],
    ['DISPATCH', '', 'DISPATCH'],
    ['HALL-DISPATCH', 'HALL-', 'DISPATCH'],
    // Dashes are kept where they stand and count for nothing.
    ['SHELF--B-', 'SHELF--', 'B-'],
    ['RACK-04-B-', 'RACK-', '04-B-'],
  ])('%s: %s and %s', (code, before, end) => {
    expect(binCodeParts(code)).toEqual({ before, end });
    expect(before + end).toBe(code);
  });
});

describe('a label holds the longest words the contracts allow (INV-07)', () => {
  const at = (label: LabelPrint) => {
    const size = WORKSHOP_DEFAULTS.labels.sizeByKind[label.kind];
    const rows = labelRows(label);
    return { size, rows, step: labelStep(label.kind, rows, size) };
  };
  const [serial] = spikeLabels(1);
  const [bin] = spikeBinLabels(1);
  const [parcel] = spikePackageLabels(1);
  if (serial === undefined || bin === undefined || parcel === undefined) throw new Error('labels');

  it('keeps the design’s sizes for an ordinary label of each kind', () => {
    const design = { lead: 1, leadOnOneLine: true, name: 1, rest: 1, captions: true };
    for (const label of [serial, bin, parcel]) {
      expect(at(label).step, label.kind).toEqual({ ...design, nameLines: null });
    }
  });

  it('sets the item’s name on two lines, before a code and a serial of a real length get small', () => {
    const { step } = at({
      ...serial,
      itemName: 'Submersible pump set, 7.5 HP three phase, 100 metre head, stainless steel body',
      sku: 'SMP-SUB-075-3PH-100M',
      serialNo: 'SMP26C-0001A-000123-045',
    });
    expect(step.rest).toBeGreaterThanOrEqual(0.92);
    expect(step.nameLines).toBe(2);
  });

  it('keeps a bin’s one long word on one line, set smaller', () => {
    const { size, rows, step } = at({ ...bin, binCode: 'QUARANTINE' });
    const lead = typeOf('bin', 'lead', size, step).size;
    expect(rows.find((row) => row.part === 'lead')?.text).toBe('QUARANTINE');
    expect(linesAtMost('QUARANTINE', LABEL_BOX[size].width, lead)).toBe(1);
  });

  it('sets what a label is read for larger than anything else on it, in every step', () => {
    const labels = [false, true].flatMap((widest) => Object.values(longestLabels(widest)).flat());
    for (const label of [serial, bin, parcel, ...labels]) {
      const { size, rows, step } = at(label);
      const parts = (Object.keys(LABEL_BOX[size].type[label.kind]) as LabelPart[]).filter(
        (part) => part !== 'lead' && rows.some((r) => r.part === part || r.above?.part === part),
      );
      const lead = typeOf(label.kind, 'lead', size, step).size;
      for (const part of parts) {
        expect(lead, `${label.kind} ${part}`).toBeGreaterThan(
          typeOf(label.kind, part, size, step).size,
        );
      }
    }
  });

  for (const widest of [false, true]) {
    for (const kind of ['serial', 'bin', 'package'] as const) {
      it(`fits the longest ${kind} label${widest ? ', in the widest letters' : ''}`, async () => {
        const [label] = longestLabels(widest)[kind] as LabelPrint[];
        if (label === undefined) throw new Error('no label');
        const { size, rows, step } = at(label);
        expect(heightAtMost(kind, rows, size, step)).toBeLessThanOrEqual(LABEL_BOX[size].height);
        // Only a serial label's item name may end in "…".
        if (kind !== 'serial') expect(step.nameLines).toBeNull();
        // Whole on the page: every word, whatever tags let a code break between lines.
        const page = (await renderLabelsHtml([label], size)).replaceAll('<wbr />', '');
        for (const row of rows) {
          expect(page).toContain(row.text);
          if (row.title !== undefined) expect(page).toContain(row.title);
          if (row.above?.part === 'before') expect(page).toContain(`${row.above.text}${row.text}`);
        }
      });
    }
  }

  it('counts a long piece’s lines letter by letter, and breaks after a hyphen first', () => {
    expect(breakable('RACK-12-SHELF-04-B')).toEqual(['RACK-', '12-', 'SHELF-', '04-', 'B']);
    expect(linesAtMost('A'.repeat(20), 25, 13)).toBeGreaterThan(linesAtMost('A'.repeat(20), 25, 7));
    expect(linesAtMost('', 25, 7)).toBe(1);
  });
});
