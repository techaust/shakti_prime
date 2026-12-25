import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

// Every write of a screen says which companies the screen was opened for (docs/07-security.md §3.1).
// `useCommand()` and `useSentWith()` do; these two find a write that goes round them, on either side.

const src = join(import.meta.dirname, '..', '..');
const found = (dir: string, pattern: RegExp) =>
  readdirSync(join(src, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !f.name.includes('.test.'))
    .map((f) => join(f.parentPath, f.name))
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
    .map((path) => relative(src, path))
    .sort();

/** What makes an id in the browser, and why no write goes without its companies for it. */
const MAKES_AN_ID: Record<string, string> = {
  'components/ask/ask-question.ts': 'sends them in a header (`openedForHeader()`)',
  'components/catalogue/curve-form.tsx': 'names a row of the form',
  'components/design/grid-views-preview.tsx': 'a view of the sample, never sent',
  'components/notifications/push-toggle.tsx': "alerts on this device, the person's own",
  'components/pipelines/outcomes-editor.tsx': 'names a row of the form',
  'components/pipelines/score-rules-editor.tsx': 'names a row of the form',
  'components/procurement/order-form.tsx': 'names a row of the form',
  'components/procurement/vendor-links-form.tsx': 'names a row of the form',
  'components/screens/use-command.ts': 'sends them',
  'components/screens/use-held.ts': 'no screen holds a press yet; the one that does sends them',
  'components/theme.tsx': "the theme and the contrast, the person's own",
};

it('no screen sends a key without the companies', () => {
  expect(
    [...found('components', /randomUUID\(/), ...found('screens', /randomUUID\(/)],
    'send it with useCommand() or useSentWith()',
  ).toEqual(Object.keys(MAKES_AN_ID).sort());
});

it('no action leaves out what its screen sent', () => {
  // A salary sheet's file is made right after its version, whose command compared the companies.
  expect(
    found('actions', /commandOptions\(meta\)|\{ client: meta\.client \}/),
    'take what the screen sends (`sentWith`) and hand it to commandOptions() or unkeyedOptions()',
  ).toEqual(['actions/salary-sheets.ts']);
});
