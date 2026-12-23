// The figures on a paper never change with its looks. `fixtures/figures-before.json` holds what each
// paper of `fixtures/papers.ts` printed before the papers took one style (its lines, its totals, the
// total in words, and every amount, rate, quantity and date of the page), read from the same records
// by the same reader. A change that means to change a figure changes that file with its reason.
import { describe, expect, it } from 'vitest';
import type { PrintImage } from './company';
import before from './fixtures/figures-before.json';
import { figuresOf, type PaperFigures } from './fixtures/figures';
import { papers } from './fixtures/papers';

const image: PrintImage = { contentType: 'image/png', base64: 'iVBORw0KGgo=' };
const PAPERS = papers({ logo: image, letterhead: image, photo: image });
const BEFORE: Record<string, PaperFigures> = before;

/** What `figures` prints more often than `than`, one space apart. */
const more = (figures: string, than: string) => {
  const left = than.split(' ');
  return figures
    .split(' ')
    .filter((figure) => {
      const at = left.indexOf(figure);
      if (at === -1) return true;
      left.splice(at, 1);
      return false;
    })
    .join(' ');
};

describe('every paper prints the figures it printed before it took the one style', () => {
  it('covers every paper, and none that is gone', () => {
    expect(Object.keys(PAPERS)).toEqual(Object.keys(BEFORE));
  });

  it.each(Object.keys(BEFORE))('%s', async (name) => {
    const was = BEFORE[name];
    const now = figuresOf((await PAPERS[name]?.())?.html ?? '');
    expect(was).toBeDefined();
    if (was === undefined) return;
    expect(now.totals).toEqual(was.totals);
    expect(now.words).toEqual(was.words);
    expect(now.lines).toEqual(was.lines);
    expect(more(was.all, now.all)).toBe('');
  });
});
