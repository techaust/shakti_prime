/* eslint-disable no-restricted-syntax -- Node loads this ES module by its file name, so the import carries .js; Turbopack never builds tools/load. */
// Moves the callers of a local run's accounts file inside the calling hours, so the `callers`
// scenario logs its calls at any hour (`lib/calling-hours.js`):
//   node tools/load/inside-calling-hours.mjs tools/load/.out/k6-input-local.json
import { readFileSync, writeFileSync } from 'node:fs';
import { insideCallingHours } from './lib/calling-hours.js';

const path = process.argv[2];
if (path === undefined) {
  console.error('Name the accounts file load-data.ts wrote.');
  process.exit(1);
}
const moved = insideCallingHours(JSON.parse(readFileSync(path, 'utf8')), Date.now());
writeFileSync(path, `${JSON.stringify(moved, null, 2)}\n`);
console.log(`${String(moved.callers.length)} callers work from 11 AM in India`);
