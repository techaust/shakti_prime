/* eslint-disable no-restricted-syntax -- Node loads this ES module by its file name, so the import carries .js; Turbopack never builds tools/load. */
// Reads the records k6 left in a folder and fails unless the harness worked in each
// (`lib/harness.js`), for CI's *Load harness* job. An unexpected answer it lets pass is printed as a
// warning, which GitHub shows on the run:
//   node tools/load/check-harness.mjs tools/load/results
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { harnessVerdict } from './lib/harness.js';

const dir = process.argv[2] ?? 'tools/load/results';
const records = readdirSync(dir).filter((name) => name.endsWith('.json'));
if (records.length === 0) {
  console.error(`no record in ${dir}: k6 did not finish a run`);
  process.exit(1);
}
let failed = false;
for (const record of records) {
  const { problems, warnings } = harnessVerdict(
    JSON.parse(readFileSync(join(dir, record), 'utf8')),
  );
  for (const warning of warnings) {
    console.log(`${process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : 'warning: '}${warning}`);
  }
  if (problems.length === 0) {
    const answers = warnings.length === 0 ? 'every answer was' : 'all but the answers above were';
    console.log(`${record}: every scenario ran and ${answers} as expected`);
    continue;
  }
  failed = true;
  console.error(`${record}:\n${problems.map((p) => `  ${p}`).join('\n')}`);
}
if (failed) process.exit(1);
