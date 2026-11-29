// `pnpm lint`: ESLint over the whole repository, warnings failing, in four parts, each its own
// process with a 6 GB heap. Type-aware rules keep every workspace's TypeScript program in memory,
// and one process over the whole repository outgrew an 8 GB heap in CI on 29-11-2026 (J5's run); in
// parts the largest peaks near 5.4 GB, so the same command runs on the 8 GB PC and in CI.
// The rules and the files linted are the same as one run's. Arguments after `--` reach every part.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const eslint = [
  '--max-old-space-size=6144',
  'node_modules/eslint/bin/eslint.js',
  '--max-warnings',
  '0',
  ...process.argv.slice(2),
];
const parts = [
  ['apps'],
  ['packages'],
  ['tools'],
  [
    '--ignore-pattern',
    'apps/**',
    '--ignore-pattern',
    'packages/**',
    '--ignore-pattern',
    'tools/**',
    '.',
  ],
];

for (const part of parts) {
  const run = spawnSync(process.execPath, [...eslint, ...part], { cwd: root, stdio: 'inherit' });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}
