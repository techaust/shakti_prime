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
import { breakable, heightAtMost, LABEL_BOX, labelStep, linesAtMost } from './label-fit';
import { labelText, renderLabelsHtml, type LabelPrint } from './label-template';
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

  it('a serial label names the company, item, SKU and serial number', async () => {
    const page = await renderLabelsHtml(spikeLabels(1), '50x25');
    for (const text of [
      'Agro Solar Hub',
      'Pump controller with remote monitoring, 7.5 HP',
      'ASH-PC-075',
      'ASH26C000001',
      en.print.label.item,
      en.print.label.serial,
    ]) {
      expect(page).toContain(text);
    }
  });

  it('a bin label names the bin and its hub', async () => {
    const page = await renderLabelsHtml(spikeBinLabels(1), '50x25');
    expect(page).toContain('<div class="label bin ');
    for (const text of ['Jaipur godown', 'JPR', 'R04-S01', en.print.label.hub]) {
      expect(page).toContain(text);
    }
  });

  it('a package label names the dispatch, the package of how many, the customer and place', async () => {
    const page = await renderLabelsHtml(spikePackageLabels(4), '100x50');
    for (const text of [
      'ASH/DC/2026-27/000127',
      '2 of 4',
      'Ramesh Kumar Meena',
      'Village Rampura, Chomu',
      'Jaipur godown',
      en.print.label.challan,
      en.print.label.place,
    ]) {
      expect(page).toContain(text);
    }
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

describe('a label holds the longest words the contracts allow (INV-07)', () => {
  const base = { nameIsCode: false, nameWhole: false } as const;

  it('keeps the design’s sizes for an ordinary label', () => {
    expect(
      labelStep(
        {
          ...base,
          name: 'Pump controller, 7.5 HP',
          fields: [
            { caption: 'Item code', value: 'ASH-PC-075' },
            { caption: 'Serial number', value: 'ASH26C000001' },
          ],
        },
        '50x25',
      ),
    ).toEqual({ name: 1, rest: 1, captions: 'above', nameLines: null });
  });

  it('shortens the item’s name before it sets an item code and serial of a real length small', () => {
    const step = labelStep(
      {
        ...base,
        name: 'Submersible pump set, 7.5 HP three phase, 100 metre head',
        fields: [
          { caption: 'Item code', value: 'SMP-SUB-075-3PH-100M' },
          { caption: 'Serial number', value: 'SMP26C-0001A-000123-045' },
        ],
      },
      '50x25',
    );
    expect(step.rest).toBeGreaterThanOrEqual(0.92);
  });

  for (const widest of [false, true]) {
    for (const kind of ['serial', 'bin', 'package'] as const) {
      it(`fits the longest ${kind} label${widest ? ', in the widest letters' : ''}`, async () => {
        const [label] = longestLabels(widest)[kind] as LabelPrint[];
        if (label === undefined) throw new Error('no label');
        const size = WORKSHOP_DEFAULTS.labels.sizeByKind[kind];
        const words = labelText(label);
        const step = labelStep(words, size);
        expect(heightAtMost(words, size, step)).toBeLessThanOrEqual(LABEL_BOX[size].height);
        // Only a serial label's item name may end in "…".
        if (kind !== 'serial') expect(step.nameLines).toBeNull();
        // Whole on the page: the codes, whatever tags let them break between lines.
        const page = (await renderLabelsHtml([label], size)).replaceAll('<wbr />', '');
        for (const { value } of words.fields) expect(page).toContain(value);
        expect(page).toContain(words.name);
      });
    }
  }

  it('counts a long piece’s lines letter by letter, and breaks after a hyphen first', () => {
    expect(breakable('RACK-12-SHELF-04-B')).toEqual(['RACK-', '12-', 'SHELF-', '04-', 'B']);
    expect(linesAtMost('A'.repeat(20), 25, 13)).toBeGreaterThan(linesAtMost('A'.repeat(20), 25, 7));
    expect(linesAtMost('', 25, 7)).toBe(1);
  });
});
