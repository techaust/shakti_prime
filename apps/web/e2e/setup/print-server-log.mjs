// Run by playwright.config.ts when the journeys' server ends on its own: the runner then says only
// that it could not start, so the reason, which is in the server's log, is printed beside it.
import { readFileSync } from 'node:fs';

const [log = 'next.log'] = process.argv.slice(2);
let lines = [];
try {
  lines = readFileSync(log, 'utf8').trimEnd().split('\n').slice(-40);
} catch {
  // No log: the server never wrote a word.
}
console.error([`The app stopped. The last lines of apps/web/${log}:`, ...lines].join('\n'));
process.exit(1);
