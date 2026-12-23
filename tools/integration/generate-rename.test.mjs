// `node --test tools/integration/*.test.mjs`: generate-rename.mjs in a scratch repository, with
// this repository's drizzle-kit. It breaks when a new drizzle-kit words its questions differently.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { MIGRATIONS, scratchRepository } from './migrations-scratch.mjs';

let repo;
before(() => {
  repo = scratchRepository();
  repo.table('tasks', { id: 'id', title: 'title', note: 'note' });
  repo.table('people', { id: 'id' });
  repo.generate('--name', 'init');
  repo.commit('init');
});
after(() => repo.remove());
beforeEach(() => {
  repo.git('reset', '--quiet', '--hard');
  repo.git('clean', '--quiet', '-fd');
});

const run = (...args) => repo.script('generate-rename.mjs', '--name', 'change', ...args);
const statements = () =>
  repo
    .read(`${MIGRATIONS}/0001_change.sql`)
    .split('--> statement-breakpoint\n')
    .map((s) => s.trim());
/** Nothing of the migrations folder differs from the commit. */
const untouched = () =>
  assert.equal(repo.git('status', '--porcelain', '--', 'packages/db/migrations'), '');

test('drizzle-kit alone writes nothing for a rename where there is no terminal', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', note: 'note' });
  repo.generate('--name', 'change');
  assert.deepEqual(repo.sqlFiles(), ['0000_init.sql']);
});

test('one column renamed', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', note: 'note' });
  const r = run('--rename', 'tasks.title:subject');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(statements(), ['ALTER TABLE "tasks" RENAME COLUMN "title" TO "subject";']);
  assert.match(repo.generate('--name', 'nothing'), /nothing to migrate/i);
});

test('several questions, each choosing its own line, whatever the order of the answers', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', remark: 'remark', owner: 'owner' });
  const r = run('--rename', 'tasks.note:subject', '--rename', 'tasks.title:remark');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(statements(), [
    'ALTER TABLE "tasks" RENAME COLUMN "note" TO "subject";',
    'ALTER TABLE "tasks" RENAME COLUMN "title" TO "remark";',
    'ALTER TABLE "tasks" ADD COLUMN "owner" text;',
  ]);
});

test('a column that is new, beside one that went', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', note: 'note' });
  const r = run('--create', 'tasks.subject');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(statements(), [
    'ALTER TABLE "tasks" ADD COLUMN "subject" text;',
    'ALTER TABLE "tasks" DROP COLUMN "title";',
  ]);
});

test('a table renamed', () => {
  repo.git('rm', '--quiet', 'packages/db/src/schema/people.ts');
  repo.table('persons', { id: 'id' });
  const r = run('--rename', 'people:persons');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(statements(), ['ALTER TABLE "people" RENAME TO "persons";']);
});

test('a question with no answer is printed with the answers it takes, and nothing is written', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', note: 'note' });
  const r = run();
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /Is subject column in tasks table created or renamed/);
  assert.match(r.out, /--create tasks\.subject\n {2}--rename tasks\.title:subject/);
  untouched();
});

test('an answer nothing asked for undoes the run and leaves other files alone', () => {
  repo.table('tasks', { id: 'id', subject: 'subject', note: 'note' });
  repo.write(`${MIGRATIONS}/0009_by_hand.sql`, 'select 1;\n');
  const r = run('--rename', 'tasks.title:subject', '--rename', 'people.id:person_id');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /asked no question for --rename people\.id:person_id/);
  assert.match(r.out, /removing .*0001_change\.sql, which this run wrote/);
  assert.equal(repo.read(`${MIGRATIONS}/0009_by_hand.sql`), 'select 1;\n');
  repo.git('clean', '--quiet', '-f', `${MIGRATIONS}/0009_by_hand.sql`);
  untouched();
});

test('a wrong use is refused with the usage', () => {
  for (const args of [['--rename', 'tasks.title'], ['--answer', 'x'], ['extra']]) {
    const r = run(...args);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /usage: generate-rename\.mjs/);
  }
  untouched();
});
