import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOGO_VIEWBOX, WORD_DOTS, WORD_PRIME, WORD_SHAKTI } from '../brand/logo-paths';

describe('the words of the logo on the public pages', () => {
  it("are the logo's own outlines, with no colour of their own", () => {
    const file = readFileSync(
      join(import.meta.dirname, '../../../public/brand/shakti-prime-words.svg'),
      'utf8',
    );
    expect(file).toContain(`viewBox="${LOGO_VIEWBOX}"`);
    expect(file).toContain(`<path id="shakti" d="${WORD_SHAKTI}"/>`);
    expect(file).toContain(`<g id="prime"><path d="${WORD_PRIME}"/><path d="${WORD_DOTS}"/></g>`);
    expect(file).not.toMatch(/fill|style|script/);
  });
});
