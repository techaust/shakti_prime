// `node --test tools/integration/*.test.mjs`: renumber-migrations.mjs in a scratch repository. A
// slice takes `main` twice, and the numbers of the first run do not stay behind; a file the script
// cannot explain stops it with the folder as it was.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, test } from 'node:test';
import { MIGRATIONS, scratchRepository } from './migrations-scratch.mjs';

let repo;
/** The slice before it took `main`, and after the first run was committed. */
let preMerge;
let firstRun;
/** `main` as the first run took it. */
let mainAtFirst;
const CUSTOM_SQL = 'alter table "slice_items" enable row level security;\n';
/** Two migrations of one number and name begin alike and end differently. */
const SHARED_SQL = 'select 1;\n';
const MAIN_SQL = 'select 2;\n';

/** `main` into the slice as the runbook does, up to the renumbering; its conflicts stay. */
function takeMain() {
  spawnSync('git', ['merge', '--no-commit', '--no-ff', 'main'], { cwd: repo.root });
}

/** Adds one table to `main` with its migration, and goes back to the slice. */
function mainAdds(name) {
  repo.git('checkout', '--quiet', 'main');
  repo.table(name, { id: 'id' });
  repo.generate('--name', name);
  repo.commit(`main: ${name}`);
  repo.git('checkout', '--quiet', 'slice');
}

function assertChained() {
  const { entries } = repo.journal();
  assert.deepEqual(
    repo.sqlFiles(),
    entries.map((e) => `${e.tag}.sql`),
  );
  assert.deepEqual(
    repo.snapshots(),
    entries.map((e) => `${e.tag.slice(0, 4)}_snapshot.json`),
  );
  for (const [i, e] of entries.entries()) {
    assert.equal(e.idx, i);
    if (i === 0) continue;
    assert.ok(e.when > entries[i - 1].when, `${e.tag} comes after ${entries[i - 1].tag}`);
    assert.equal(repo.snapshot(i).prevId, repo.snapshot(i - 1).id);
  }
  assert.match(repo.generate('--name', 'nothing'), /nothing to migrate/i);
}

before(() => {
  repo = scratchRepository();
  repo.table('people', { id: 'id' });
  repo.generate('--name', 'init');
  repo.commit('main: init');
  repo.git('checkout', '--quiet', '-b', 'slice');
  repo.table('slice_items', { id: 'id' });
  repo.generate('--name', 'slice_items');
  repo.generate('--custom', '--name', 'slice_items_rls');
  repo.write(`${MIGRATIONS}/0002_slice_items_rls.sql`, CUSTOM_SQL);
  preMerge = repo.commit('slice: its table and its rules');
  mainAdds('main_one');
  mainAtFirst = repo.git('rev-parse', 'main').trim();
  takeMain();
  const run = repo.script('renumber-migrations.mjs', 'main', preMerge);
  assert.equal(run.status, 0, run.out);
  firstRun = repo.commit('take main into the slice');
});
after(() => repo.remove());
beforeEach(() => {
  spawnSync('git', ['merge', '--abort'], { cwd: repo.root });
  repo.git('reset', '--quiet', '--hard', firstRun);
  repo.git('clean', '--quiet', '-fd');
});

test('the first run moves the slice after main', () => {
  assert.deepEqual(repo.sqlFiles(), [
    '0000_init.sql',
    '0001_main_one.sql',
    '0002_slice_items.sql',
    '0003_slice_items_rls.sql',
  ]);
  assert.equal(repo.read(`${MIGRATIONS}/0003_slice_items_rls.sql`), CUSTOM_SQL);
  assertChained();
});

test('a second run, main having moved past the first one’s numbers, leaves none of them', () => {
  if (!repo.git('log', '--oneline', 'main').includes('main_three')) {
    mainAdds('main_two');
    mainAdds('main_three');
  }
  // Both ways a run is started again: from the slice before its first merge, and from the slice
  // as the first run left it.
  for (const ref of [preMerge, firstRun]) {
    repo.git('reset', '--quiet', '--hard', firstRun);
    takeMain();
    const run = repo.script('renumber-migrations.mjs', 'main', ref);
    assert.equal(run.status, 0, run.out);
    assert.match(
      run.out,
      /removing .*\/0002_slice_items\.sql: (an earlier run's copy|the slice's)/,
    );
    assert.deepEqual(repo.sqlFiles(), [
      '0000_init.sql',
      '0001_main_one.sql',
      '0002_main_two.sql',
      '0003_main_three.sql',
      '0004_slice_items.sql',
      '0005_slice_items_rls.sql',
    ]);
    assert.equal(repo.read(`${MIGRATIONS}/0005_slice_items_rls.sql`), CUSTOM_SQL);
    assertChained();
  }
});

test('a run repeated at once changes only the snapshots’ ids', () => {
  const run = repo.script('renumber-migrations.mjs', mainAtFirst, preMerge);
  assert.equal(run.status, 0, run.out);
  assert.equal(repo.sqlFiles().length, 4);
  assertChained();
});

test('what drizzle-kit wrote in a run that stopped half-way is removed', () => {
  repo.write(`${MIGRATIONS}/0003_renumber_tmp.sql`, 'select 1;\n');
  const run = repo.script('renumber-migrations.mjs', mainAtFirst, preMerge);
  assert.equal(run.status, 0, run.out);
  assert.match(run.out, /removing .*0003_renumber_tmp\.sql: what drizzle-kit wrote/);
  assert.equal(repo.sqlFiles().length, 4);
});

for (const [what, file, why] of [
  ['a migration nobody committed', '0004_written_by_hand.sql', /neither \w+ nor .* its name/],
  [
    'a moved migration edited since',
    '0003_slice_items_rls.sql',
    /its SQL is not that of 0002_slice/,
  ],
  ['an old number of main’s with other SQL', '0004_main_one.sql', /not that of 0001_main_one on /],
  ['an edit of one of main’s own migrations', '0001_main_one.sql', /own migration, edited here/],
]) {
  test(`${what} stops the script before it changes anything`, () => {
    repo.write(`${MIGRATIONS}/${file}`, 'select 42;\n');
    const status = repo.git('status', '--porcelain');
    const run = repo.script('renumber-migrations.mjs', mainAtFirst, preMerge);
    assert.equal(run.status, 1, run.out);
    assert.match(run.out, why);
    assert.match(run.out, /nothing was changed/);
    assert.doesNotMatch(run.out, /^removing/m);
    assert.equal(repo.git('status', '--porcelain'), status);
    assert.equal(repo.read(`${MIGRATIONS}/${file}`), 'select 42;\n');
  });
}

/**
 * A slice from `mainAtFirst` with a migration of the number and name `main` then takes too, with
 * other SQL; `main` is a branch of its own here, so the other tests keep theirs. Leaves the slice
 * in the middle of the merge.
 */
function clash(id) {
  repo.git('checkout', '--quiet', '-b', `clash-slice-${id}`, mainAtFirst);
  repo.generate('--custom', '--name', 'tag_label');
  repo.write(`${MIGRATIONS}/0002_tag_label.sql`, `${SHARED_SQL}${CUSTOM_SQL}`);
  const slice = repo.commit('slice: tag_label');
  repo.git('checkout', '--quiet', '-b', `clash-main-${id}`, mainAtFirst);
  repo.generate('--custom', '--name', 'tag_label');
  repo.write(`${MIGRATIONS}/0002_tag_label.sql`, `${SHARED_SQL}${MAIN_SQL}`);
  repo.commit('main: tag_label');
  repo.git('checkout', '--quiet', `clash-slice-${id}`);
  spawnSync('git', ['merge', '--no-commit', '--no-ff', `clash-main-${id}`], { cwd: repo.root });
  return { slice, main: `clash-main-${id}` };
}

test('a slice’s migration main took the number and name of is moved, not lost', () => {
  const { slice, main } = clash('both');
  assert.match(repo.read(`${MIGRATIONS}/0002_tag_label.sql`), /^<<<<<<< /m);
  const check = (run) => {
    assert.equal(run.status, 0, run.out);
    assert.match(run.out, /0002_tag_label: .* has another migration of this name/);
    assert.match(run.out, /^0002_tag_label -> 0003_tag_label$/m);
    assert.deepEqual(repo.sqlFiles(), [
      '0000_init.sql',
      '0001_main_one.sql',
      '0002_tag_label.sql',
      '0003_tag_label.sql',
    ]);
    assert.equal(repo.read(`${MIGRATIONS}/0002_tag_label.sql`), `${SHARED_SQL}${MAIN_SQL}`);
    assert.equal(repo.read(`${MIGRATIONS}/0003_tag_label.sql`), `${SHARED_SQL}${CUSTOM_SQL}`);
    assertChained();
  };
  check(repo.script('renumber-migrations.mjs', main, slice));
  // Again from the same commit, the first run's own files in the folder.
  check(repo.script('renumber-migrations.mjs', main, slice));
});

test('a conflict of the two that was edited by hand stops the script', () => {
  const { slice, main } = clash('edited');
  const file = `${MIGRATIONS}/0002_tag_label.sql`;
  const edited = repo.read(file).replace('select 2;', 'select 3;');
  repo.write(file, edited);
  const run = repo.script('renumber-migrations.mjs', main, slice);
  assert.equal(run.status, 1, run.out);
  assert.match(run.out, /0002_tag_label\.sql: .* own migration, edited here/);
  assert.equal(repo.read(file), edited);
});

test('a slice that committed an edit of one of main’s migrations is stopped', () => {
  repo.git('checkout', '--quiet', '-b', 'edits-main', firstRun);
  repo.write(`${MIGRATIONS}/0001_main_one.sql`, 'select 42;\n');
  const slice = repo.commit('slice: an edit of main_one');
  const run = repo.script('renumber-migrations.mjs', mainAtFirst, slice);
  assert.equal(run.status, 1, run.out);
  assert.match(run.out, /0001_main_one\.sql: \w+ has this migration, and \w+ edited it/);
  assert.equal(run.out.split('0001_main_one.sql').length, 2, 'named once');
  assert.equal(repo.read(`${MIGRATIONS}/0001_main_one.sql`), 'select 42;\n');
});

test('a slice that renames a column is moved with no question asked', () => {
  repo.git('checkout', '--quiet', '-b', 'renames');
  repo.table('people', { id: 'person_id' });
  const made = repo.script(
    'generate-rename.mjs',
    '--name',
    'people_id',
    '--rename',
    'people.id:person_id',
  );
  assert.equal(made.status, 0, made.out);
  const slice = repo.commit('slice: rename people.id');
  const run = repo.script('renumber-migrations.mjs', mainAtFirst, slice);
  assert.equal(run.status, 0, run.out);
  assert.equal(
    repo.read(`${MIGRATIONS}/0004_people_id.sql`),
    'ALTER TABLE "people" RENAME COLUMN "id" TO "person_id";',
  );
  assertChained();
});
