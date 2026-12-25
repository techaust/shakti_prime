import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The company in view is a cookie every tab shares, so a page can come for another company than the
// frame round it names (docs/07-security.md §3.1). `Page` says which one it was drawn for; a page
// whose client screen draws its own header says it with `DrawnFor`. And the frame says it to every
// form: without its provider nothing fails to compile, and no save says which company it is for.

const src = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(path, 'utf8');
const files = (dir: string, name: RegExp) =>
  readdirSync(join(src, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && name.test(f.name) && !f.name.includes('.test.'))
    .map((f) => join(f.parentPath, f.name));

/** The files that draw a page's header without saying which company it was drawn for. */
const headers = new Set(
  files('components', /\.tsx$/).filter((path) =>
    /from '\.\.?\/(?:shell\/)?(?:page-layout|form-page)'/.test(read(path)),
  ),
);
headers.delete(join(src, 'components/shell/page.tsx'));
headers.delete(join(src, 'components/shell/form-page.tsx'));

/** Pages that show such a screen, or a sample of one, inside their own `Page`. */
const INSIDE_PAGE = ['app/(bos)/admin/privacy/incidents/page.tsx', 'app/(bos)/design/page.tsx'];

const imported = (path: string) =>
  [...read(path).matchAll(/from '(\.[^']+)'/g)].map((m) =>
    resolve(dirname(path), `${m[1] ?? ''}.tsx`),
  );

describe('every page of the BOS says which companies it was drawn for', () => {
  const pages = files('app/(bos)', /^page\.tsx$/);

  it('with Page, with DrawnFor, or through the page it hands on to', () => {
    const says = (path: string): boolean =>
      /<(?:Page|DrawnFor)\b/.test(read(path)) ||
      imported(path).some(
        (to) => (to.endsWith('page.tsx') || to.includes('-page.tsx')) && says(to),
      );
    const silent = pages.filter((path) => !says(path) && !/\bredirect\(/.test(read(path)));
    expect(silent.map((path) => relative(src, path))).toEqual([]);
  });

  it('also where its screen draws the header itself', () => {
    expect(headers.size).toBeGreaterThan(9);
    const silent = pages.filter(
      (path) => imported(path).some((to) => headers.has(to)) && !read(path).includes('<DrawnFor>'),
    );
    expect(silent.map((path) => relative(src, path)).sort()).toEqual(INSIDE_PAGE);
  });
});

it('the frame tells every form and every page whose it is and which companies are in view', () => {
  expect(read(join(src, 'app/(bos)/layout.tsx'))).toMatch(
    /<PageOfProvider person=\{principal\.id\} companies=\{principal\.entityIds\}>\s*<AppShell[\s\S]*\{children\}\s*<\/AppShell>\s*<\/PageOfProvider>/,
  );
});
