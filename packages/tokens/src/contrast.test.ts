import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance } from './contrast';
import {
  contrastMinimums,
  highContrastInputs,
  resolve,
  themeInputs,
  type Contrast,
  type Theme,
} from './tokens';

describe('contrast helpers', () => {
  it('matches the WCAG reference values', () => {
    expect(luminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBeCloseTo(0, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 3);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});

const LEVELS: [Theme, Contrast][] = [
  ['light', 'standard'],
  ['dark', 'standard'],
  ['light', 'high'],
  ['dark', 'high'],
];

describe('the high-contrast variant (docs/08-design-system.md §2.1)', () => {
  it('asks 7:1 for text and 4.5:1 for outlines and icons, and the standard themes AA', () => {
    expect(contrastMinimums(30)).toEqual({ text: 4.5, ui: 3 });
    expect(contrastMinimums(highContrastInputs.light.contrast)).toEqual({ text: 7, ui: 4.5 });
    expect(contrastMinimums(highContrastInputs.dark.contrast)).toEqual({ text: 7, ui: 4.5 });
  });

  it.each<Theme>(['light', 'dark'])(
    'keeps the %s base and moves every text colour further from it',
    (theme) => {
      const standard = resolve(theme);
      const high = resolve(theme, 'high');
      expect(high.bg).toBe(standard.bg);
      for (const token of ['text-muted', 'text-subtle', 'border-strong', 'accent-text'] as const) {
        expect(contrastRatio(high[token], high.bg)).toBeGreaterThan(
          contrastRatio(standard[token], standard.bg),
        );
      }
    },
  );
});

describe('the ground (docs/08-design-system.md §2.2)', () => {
  it('tints the page behind the menu in light, and is the dark base in dark', () => {
    for (const contrast of ['standard', 'high'] as const) {
      expect(resolve('light', contrast).ground).toBe('#F4F4F7');
      expect(resolve('dark', contrast).ground).toBe(resolve('dark', contrast).bg);
    }
  });
});

describe('the sun (docs/08-design-system.md §2.4)', () => {
  it('keeps its one value in the standard themes, where the hour stands beside it in words', () => {
    expect(resolve('light').sun).toBe('#F2A61C');
    expect(resolve('dark').sun).toBe('#F2A61C');
  });

  it('reaches the 4.5:1 of an icon in the high-contrast variant', () => {
    for (const theme of ['light', 'dark'] as const) {
      const high = resolve(theme, 'high');
      expect(contrastRatio(high.sun, high.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe.each(LEVELS)(
  '%s theme at %s contrast meets docs/08-design-system.md §2.5',
  (theme, contrast) => {
    const t = resolve(theme, contrast);
    const min = contrastMinimums(
      (contrast === 'high' ? highContrastInputs : themeInputs)[theme].contrast,
    );
    const AA_TEXT = min.text;
    const AA_UI = min.ui;

    it.each([
      ['text', 'surface'],
      ['text', 'bg'],
      ['text', 'surface-2'],
      ['text-muted', 'surface'],
      ['text-muted', 'surface-2'],
      // The menu and the top bar stand on the ground.
      ['text', 'ground'],
      ['text-muted', 'ground'],
      ['text-subtle', 'ground'],
      ['accent-text', 'ground'],
      // Placeholders, helpers and metadata (docs/08-design-system.md §2.2).
      ['text-subtle', 'surface'],
      ['text-subtle', 'surface-2'],
      ['accent-text', 'surface'],
      ['accent-text', 'surface-2'],
      // Accent badges and ticked rows (the status badge's accent tone).
      ['accent-text', 'accent-soft'],
      ['accent-fg', 'accent'],
      ['accent-fg', 'accent-hover'],
      ['success', 'success-soft'],
      ['warning', 'warning-soft'],
      ['danger', 'danger-soft'],
      ['info', 'info-soft'],
      ['text', 'accent-soft'],
      // Muted labels on selected cards and ticked rows.
      ['text-muted', 'accent-soft'],
      ['text', 'success-soft'],
      ['text', 'danger-soft'],
      // The hover grey under highlighted menu and search items (a search hit's hint).
      ['text', 'surface-3'],
      ['text-muted', 'surface-3'],
    ] as const)(`body text %s on %s is at least ${String(min.text)}:1`, (fg, bg) => {
      expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it.each([
      // A field is identified by its outline alone (WCAG 1.4.11, AUDIT M49).
      ['border-strong', 'surface'],
      ['border-strong', 'bg'],
      // The line round the open page in the menu.
      ['border-strong', 'ground'],
      // And in the list beside a setting.
      ['border-strong', 'surface-2'],
      ['accent', 'surface'],
      ['focus', 'surface'],
      ['focus', 'bg'],
      ['danger', 'surface'],
      ['success', 'surface'],
      ['warning', 'surface'],
      ['info', 'surface'],
      ['stage-contacted', 'surface'],
      ['stage-quoted', 'surface'],
      // The keyboard's ring, and the mark of the current entry, on the ground.
      ['focus', 'ground'],
      ['accent', 'ground'],
      // A line or a bar of a chart, on the page.
      ['chart-1', 'surface'],
      ['chart-2', 'surface'],
      ['chart-3', 'surface'],
      ['chart-4', 'surface'],
      ['chart-5', 'surface'],
    ] as const)(`UI colour %s on %s is at least ${String(min.ui)}:1`, (fg, bg) => {
      expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(AA_UI);
    });
  },
);
