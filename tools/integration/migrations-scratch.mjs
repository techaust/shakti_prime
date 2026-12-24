// A scratch git repository with a packages/db of its own, for the tests of the migration scripts
// (renumber-migrations.test.mjs, generate-rename.test.mjs): small Drizzle schemas, this
// repository's drizzle-kit, no database, and nothing read from or written to a real worktree.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REAL_DB = path.join(HERE, '..', '..', 'packages', 'db');
export const MIGRATIONS = 'packages/db/migrations';

export function scratchRepository() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
  const at = (p) => path.join(root, p);
  const write = (p, text) => {
    fs.mkdirSync(path.dirname(at(p)), { recursive: true });
    fs.writeFileSync(at(p), text);
  };
  write('.gitignore', 'node_modules\n');
  write(
    'packages/db/package.json',
    '{ "name": "scratch-db", "private": true, "type": "module" }\n',
  );
  write(
    'packages/db/drizzle.config.ts',
    "export default { dialect: 'postgresql', schema: './src/schema/*.ts', out: './migrations' };\n",
  );
  // A junction on Windows needs no special right, and is ignored elsewhere.
  fs.symlinkSync(path.join(REAL_DB, 'node_modules'), at('packages/db/node_modules'), 'junction');

  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.name', 'Scratch');
  git('config', 'user.email', 'scratch@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');

  const files = (folder, pattern) =>
    fs
      .readdirSync(at(folder))
      .filter((f) => pattern.test(f))
      .sort();
  return {
    root,
    git,
    write,
    read: (p) => fs.readFileSync(at(p), 'utf8'),
    exists: (p) => fs.existsSync(at(p)),
    remove: () => {
      // The link first, so nothing walks into the real node_modules.
      fs.unlinkSync(at('packages/db/node_modules'));
      fs.rmSync(root, { recursive: true, force: true });
    },
    /** One schema file with one table: `columns` is `{ key: name }`, all text. */
    table: (name, columns) => {
      const body = Object.entries(columns).map(([key, column]) => `  ${key}: text('${column}'),`);
      write(
        `packages/db/src/schema/${name}.ts`,
        `import { pgTable, text } from 'drizzle-orm/pg-core';\nexport const ${name} = pgTable('${name}', {\n${body.join('\n')}\n});\n`,
      );
    },
    /** drizzle-kit itself, answering nothing: its output. */
    generate: (...args) =>
      execFileSync(
        process.execPath,
        [path.join(REAL_DB, 'node_modules', 'drizzle-kit', 'bin.cjs'), 'generate', ...args],
        { cwd: at('packages/db'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    /** A script of tools/integration, run from the scratch root: `{ status, out }`. */
    script: (name, ...args) => {
      const run = spawnSync(process.execPath, [path.join(HERE, name), ...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { status: run.status, out: `${run.stdout}${run.stderr}` };
    },
    commit: (message) => {
      git('add', '--all');
      git('commit', '--quiet', '--message', message);
      return git('rev-parse', 'HEAD').trim();
    },
    sqlFiles: () => files(MIGRATIONS, /\.sql$/),
    snapshots: () => files(`${MIGRATIONS}/meta`, /_snapshot\.json$/),
    journal: () => JSON.parse(fs.readFileSync(at(`${MIGRATIONS}/meta/_journal.json`), 'utf8')),
    snapshot: (n) =>
      JSON.parse(
        fs.readFileSync(
          at(`${MIGRATIONS}/meta/${String(n).padStart(4, '0')}_snapshot.json`),
          'utf8',
        ),
      ),
  };
}
