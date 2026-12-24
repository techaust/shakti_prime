import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PrintDocument } from '../../src/print/paper';

/** What `e2e/setup/print-pages.ts` writes: the papers, with their fonts apart. */
interface Written {
  fonts: string;
  footFont: string;
  named: Record<string, PrintDocument>;
  byLength: { last: string; paper: PrintDocument }[];
  cancelled: { on: string; paper: PrintDocument }[];
}

/**
 * The papers the seed wrote, whole again: each by its name in `src/print/fixtures/papers.ts`, and the
 * papers of lines at every length with the code of their last line, and the long cancelled papers with
 * the day each was cancelled.
 */
export function writtenPapers(): Pick<Written, 'named' | 'byLength' | 'cancelled'> {
  const file = join(import.meta.dirname, '..', '.print', 'papers.json');
  const written = JSON.parse(readFileSync(file, 'utf8')) as Written;
  const whole = ({ html, options }: PrintDocument): PrintDocument => ({
    html: html.replace('@@FONTS@@', () => written.fonts),
    options: {
      ...options,
      ...(options.footerTemplate === undefined
        ? {}
        : {
            footerTemplate: options.footerTemplate.replace('@@FOOT-FONT@@', () => written.footFont),
          }),
    },
  });
  return {
    named: Object.fromEntries(
      Object.entries(written.named).map(([name, paper]) => [name, whole(paper)]),
    ),
    byLength: written.byLength.map(({ last, paper }) => ({ last, paper: whole(paper) })),
    cancelled: written.cancelled.map(({ on, paper }) => ({ on, paper: whole(paper) })),
  };
}
