// `pnpm lint`: ESLint over the whole repository, warnings failing, in seven parts, each its own
// process with a 6 GB heap. Type-aware rules keep every workspace's TypeScript program in memory,
// and one process over the whole repository outgrew an 8 GB heap in CI on 29-11-2026 (J5's run); in
// parts the largest peaks near 5.4 GB, so the same command runs on the 8 GB PC and in CI. The
// apps part outgrew its 6 GB heap on 02-12-2026 (RP1a's prep beside F4, J6, J9, AU1, TC3 and
// FN5), and so did the packages part, so the web app's source and the domain package are parts
// of their own, beside the rest of the apps (the web app's journeys, suites and scripts, and the
// other apps) and the other packages. The domain package then measured 6.1 GB resident on J7's
// merged tree, so its source and the rest of it (its suites and scripts) are parts of their own.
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
  ['apps/web/src'],
  ['--ignore-pattern', 'apps/web/src/**', 'apps'],
  ['packages/domain/src'],
  ['--ignore-pattern', 'packages/domain/src/**', 'packages/domain'],
  ['--ignore-pattern', 'packages/domain/**', 'packages'],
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
