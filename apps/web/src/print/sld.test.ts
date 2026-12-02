import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { printCopy } from './copy';
import { singleLineDiagram, wrapLines, type SldFacts } from './sld';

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
  [...svg.matchAll(/<text[^>]*>\s*([^<]*?)\s*<\/text>/g)].map((m) => m[1] ?? '');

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
        'Sanctioned load 10.00 kW',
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
