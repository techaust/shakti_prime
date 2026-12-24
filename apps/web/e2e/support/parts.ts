import { readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

/**
 * CI runs each project's journeys in two parts at once (docs/09-testing.md §6), each on a database,
 * a seed and sign-ins of its own. The parts are whole spec files, cut once in their alphabetical
 * order: part 1 is every file before this name, part 2 this one and every file after it. A new spec
 * is in one part or the other by its name alone, with no list to add it to.
 *
 * The cut is where the files' measured times halve: by the medians of eight green CI runs of
 * 22-12-2026 the parts hold 50 % each of desktop light, desktop dark and phone, within half a
 * percent. Move it when one part's jobs run minutes longer than the other's.
 */
export const SECOND_PART_STARTS = 'loans.spec.ts';

export const JOURNEY_PARTS = ['1', '2'] as const;
export type JourneyPart = (typeof JOURNEY_PARTS)[number];

/** The part a spec file belongs to, by its name. */
export function partOf(file: string): JourneyPart {
  return file < SECOND_PART_STARTS ? '1' : '2';
}

/** Folders that hold no spec and whose files come and go while the journeys run. */
const NO_SPECS = new Set(['test-results', '__screenshots__']);

/** Every spec file under the journeys' folder, by its path from there, in order. */
export function specFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => {
      if (entry.isDirectory()) {
        if (NO_SPECS.has(entry.name)) return [];
        return specFiles(join(folder, entry.name)).map((path) => `${entry.name}/${path}`);
      }
      return entry.isFile() && entry.name.endsWith('.spec.ts') ? [entry.name] : [];
    })
    .sort();
}

/**
 * The spec files of the part `E2E_PART` names, as Playwright's `testMatch`, or undefined when it
 * names none: every spec runs, as on a developer's machine. A name that is no part stops the run,
 * so a slip in ci.yml never runs nothing and passes.
 */
export function partTestMatch(folder: string, part: string | undefined): string[] | undefined {
  if (part === undefined || part === '') return undefined;
  if (!JOURNEY_PARTS.some((known) => known === part)) {
    throw new Error(`E2E_PART is "${part}"; it is one of ${JOURNEY_PARTS.join(', ')}, or unset`);
  }
  return specFiles(folder)
    .filter((file) => partOf(file) === part)
    .map((file) => join(folder, file).split(sep).join('/'));
}
