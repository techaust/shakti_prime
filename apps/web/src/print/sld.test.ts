import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { printCopy } from './copy';
import { fitLines, linesHeld, singleLineDiagram, wrapLines, type SldFacts } from './sld';

// J10's single-line diagram (docs/03-roadmap-appendix/phase4.md §8.3): drawn from the records
// only, with the earthing marks, and no rating the records do not hold.
const t = printCopy();
const words = en.print.discomPack;

const FACTS: SldFacts = {
  array: { modules: 25, wp: [400], kwp: '10.00' },
  inverters: [{ kw: 10, phase: 'three', count: 1 }],
  batteries: 0,
  sanctionedLoadKw: '10.00',
  discom: 'Jaipur Vidyut Vitran Nigam',
};

const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>\s*([^<]*?)\s*<\/text>/g)].map((m) =>
    (m[1] ?? '').replace(/\u00a0/g, ' '),
  );

describe('the single-line diagram', () => {
  it('runs from the array through the inverter and the net meter to the grid, with the recorded ratings', () => {
    const svg = singleLineDiagram(FACTS, t).value;
    const shown = texts(svg);
    expect(shown).toEqual(
      expect.arrayContaining([
        words.sld.array,
        '25 panels of 400 Wp',
        '10.00 kWp in all',
        words.sld.inverterTitle,
        '10 kW, three phase',
        words.sld.meter,
        words.sld.grid,
        'Jaipur Vidyut Vitran',
        'Nigam',
        'Sanctioned load',
        '10.00 kW',
        words.sld.dc,
        words.sld.ac,
      ]),
    );
    // Three earthing marks: the array, the inverter and the AC side.
    expect(shown.filter((s) => s === words.sld.earth)).toHaveLength(3);
    // No battery is drawn when none is recorded.
    expect(shown).not.toContain(words.sld.battery);
    // No colour of its own: the page's light tokens style it.
    expect(svg).not.toMatch(/fill="#|stroke="#|rgb\(|oklch\(/);
    expect(svg).toContain('role="img"');
  });

  it('draws every box whole, as far from the right edge as the first is from the left', () => {
    const drawing = singleLineDiagram(FACTS, t).value;
    const width = Number(/viewBox="0 0 (\d+) /.exec(drawing)?.[1]);
    const boxes = [...drawing.matchAll(/<rect x="(\d+)" y="\d+" width="(\d+)"/g)].map(
      ([, x, w]) => ({ left: Number(x), right: Number(x) + Number(w) }),
    );
    const left = Math.min(...boxes.map((b) => b.left));
    expect(left).toBeGreaterThan(0);
    expect(width - Math.max(...boxes.map((b) => b.right))).toBe(left);
  });

  it('draws no fuse, isolator or surge protector and no rating the records do not hold', () => {
    const svg = singleLineDiagram(FACTS, t).value.toLowerCase();
    for (const word of ['fuse', 'isolator', 'surge', 'spd', 'mcb', 'amp', ' a ']) {
      expect({ word, drawn: svg.includes(word) }).toEqual({ word, drawn: false });
    }
  });

  it('marks a component the records do not name, and a battery where one is recorded', () => {
    const svg = singleLineDiagram(
      { array: null, inverters: [], batteries: 2, sanctionedLoadKw: null, discom: null },
      t,
    ).value;
    const shown = texts(svg);
    expect(shown.filter((s) => s === words.missing).length).toBeGreaterThanOrEqual(3);
    expect(shown).toEqual(expect.arrayContaining(['Sanctioned load not', 'recorded yet']));
    expect(shown).toContain('2 batteries');
    expect(svg.match(/sld-missing/g)).toHaveLength(3);
  });

  it('says how many inverters of what rating in plain words', () => {
    const shown = texts(
      singleLineDiagram({ ...FACTS, inverters: [{ kw: 5, phase: 'three', count: 2 }] }, t).value,
    );
    expect(shown).toEqual(expect.arrayContaining(['2 inverters of 5 kW', 'each, three phase']));
    expect(shown.join(' ')).not.toContain(' of 5 kW, ');
  });

  it('keeps every line of the inverter box inside it: three inverters with no phase recorded', () => {
    const svg = singleLineDiagram(
      {
        ...FACTS,
        inverters: [
          { kw: 5, phase: null, count: 1 },
          { kw: 3, phase: null, count: 2 },
          { kw: 10, phase: null, count: 1 },
        ],
      },
      t,
    ).value;
    // The inverter box is the second one; its lines are centred in it.
    const box = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g)][1];
    const [left, top, width, height] = (box ?? []).slice(1).map(Number) as number[] as [
      number,
      number,
      number,
      number,
    ];
    const inverterLines = [
      ...svg.matchAll(/<text x="(\d+)" y="(\d+)" class="sld-detail">\s*([^<]*?)\s*<\/text>/g),
    ]
      .filter((m) => Number(m[1]) === left + width / 2)
      .map((m) => ({ y: Number(m[2]), line: (m[3] ?? '').replace(/\u00a0/g, ' ') }));
    // Six lines would not fit: how many and their kW in all, and where each one is listed.
    expect(inverterLines.map((l) => l.line).join(' ')).toBe(
      '4 inverters, 21 kW in all Each one is listed on the cover',
    );
    expect(inverterLines.length).toBeLessThanOrEqual(linesHeld(height));
    // Every line ends above the box's bottom edge, clear of the earthing mark.
    for (const { y } of inverterLines) expect(y).toBeLessThanOrEqual(top + height - 6);
    // Two lines that fit are drawn as they are.
    const two = texts(
      singleLineDiagram(
        {
          ...FACTS,
          inverters: [
            { kw: 5, phase: 'single', count: 1 },
            { kw: 3, phase: 'single', count: 1 },
          ],
        },
        t,
      ).value,
    );
    expect(two).toEqual(expect.arrayContaining(['5 kW, single phase', '3 kW, single phase']));
  });

  it('fits a box’s details or its summary, and draws no more lines than a box holds', () => {
    expect(linesHeld(136)).toBe(6);
    expect(linesHeld(70)).toBe(2);
    expect(fitLines(['one', 'two'], ['summary'])).toEqual(['one', 'two']);
    expect(fitLines(['a', 'b', 'c', 'd', 'e'], ['summary'])).toEqual(['summary']);
  });

  it('escapes what the records hold', () => {
    const svg = singleLineDiagram({ ...FACTS, discom: '<b>Grid</b> & Co' }, t).value;
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('&lt;b&gt;Grid&lt;/b&gt;');
  });

  it('wraps long words into the box, at most four lines', () => {
    expect(wrapLines('Jaipur Vidyut Vitran Nigam Limited')).toEqual([
      'Jaipur Vidyut Vitran',
      'Nigam Limited',
    ]);
    expect(
      wrapLines('a b c d e f g h i j k l m n o p q r s t u v w x y z '.repeat(4)),
    ).toHaveLength(4);
  });
});
