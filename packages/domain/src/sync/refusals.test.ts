import { SYNC_REFUSALS, isSyncCommandName } from '@shakti/contracts';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// `SYNC_REFUSALS` is written by hand, and the phone tells a person what to put right by it: a
// refusal added to a command the field app pushes, and to no list, would be told as "this was not
// accepted". So each reason written in those commands' own files is on it. What each is answered
// with is held on Postgres, in `apps/web/tests/field-refusals.test.ts`.

const FILES = [
  'commands/finance/expenses.ts',
  'commands/hr/attendance.ts',
  'commands/inventory/dispatch-arrive.ts',
  'commands/projects/handover-sign.ts',
  'commands/projects/move-project.ts',
  'commands/projects/qc-inspections.ts',
  'commands/projects/survey.ts',
  'commands/projects/survey-photos.ts',
  'hr/own-employee.ts',
];

/** The file without the commands that no phone pushes. */
function pushedPart(file: string): string {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  return text
    .split(/^(?=export const \w+ = defineCommand\()/m)
    .map((part) => {
      const name = /^export const \w+ = defineCommand\(\{\s+name: '([^']+)'/.exec(part)?.[1];
      if (name === undefined || isSyncCommandName(name)) return part;
      // What stands after its end is the file's again.
      return part.slice(part.indexOf('\n});') + 1);
    })
    .join('');
}

const written = (text: string): string[] =>
  [
    /reason: '([a-z_]+)'/g,
    // A constraint's reason: `expense_lines_pkey: 'record_id_taken'`.
    /\b[a-z]+(?:_[a-z]+)+: '([a-z_]+)'/g,
    // One given to a shared check, on a line of its own.
    /^\s+'([a-z_]+_missing)',$/gm,
  ].flatMap((pattern) => [...text.matchAll(pattern)].map(([, reason]) => reason ?? ''));

const NOT_THE_PHONES: ReadonlySet<string> = new Set([
  // Sent again unchanged, it may pass.
  'concurrent_change',
  // The office's own: a check it signs off or sends back.
  'qc_inspection_missing',
  // The push itself refuses a company the person does not work for, as `forbidden`.
  'config_company_scope',
]);

describe('the refusals of what a phone pushes', () => {
  const listed = new Set(
    Object.values(SYNC_REFUSALS).flatMap(({ reasons }): string[] => Object.keys(reasons)),
  );

  it.each(FILES)('are each on the list: %s', (file) => {
    const reasons = written(pushedPart(file)).filter((reason) => !NOT_THE_PHONES.has(reason));
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.filter((reason) => !listed.has(reason))).toEqual([]);
  });
});
