// renumber-migrations.mjs <baseRef> <branchRef> (docs/runbooks/slice-integration.md)
// Run from a worktree root while (or after) merging <baseRef> into the slice branch.
// Moves the branch's own migrations after the base's last one, keeps their SQL verbatim,
// restores the base's journal and snapshots, chains fresh snapshot ids for the branch's
// intermediate migrations and lets drizzle-kit write the last snapshot from the schema.
//
// It may run again after <baseRef> has moved: what an earlier run left, under numbers the base has
// taken since, is removed. A numbered file is removed only for a reason the script prints beside
// its name. When there is a file it knows no reason for, or a migration of the base that was edited,
// it stops before it changes anything.
import { execFileSync, execSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [baseRef, branchRef] = process.argv.slice(2);
if (!baseRef || !branchRef) throw new Error('usage: renumber-migrations.mjs <baseRef> <branchRef>');
const dir = 'packages/db/migrations';
const meta = `${dir}/meta`;
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8', maxBuffer: 1 << 28 });
const show = (ref, p) => git(`show ${ref}:${p}`);
const pad = (n) => String(n).padStart(4, '0');
/** What drizzle-kit calls the migration it writes here for its snapshot. */
const TMP_NAME = 'renumber_tmp';

const base = JSON.parse(show(baseRef, `${meta}/_journal.json`));
const branch = JSON.parse(show(branchRef, `${meta}/_journal.json`));
const nameOf = (tag) => tag.slice(5);
const text = (s) => s.replaceAll('\r\n', '\n');
/** The folder's files in a commit, each with its git object id. */
const filesOf = (ref) =>
  new Map(
    git(`ls-tree ${ref} ${dir}/`)
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [info, file] = line.split('\t');
        return [path.posix.basename(file), info.split(' ')[2]];
      }),
  );
const baseFiles = filesOf(baseRef);
const branchFiles = filesOf(branchRef);
const baseTags = new Set(base.entries.map((e) => e.tag));
const unknown = []; // { file, why }

// A migration is the base's when its name and its SQL are: the base can take the same number and
// name as one of the slice's (a clash), and the slice's then moves like any other. A migration
// both had from the start is no clash, so one that differs was edited on the slice.
const clashes = new Set();
for (const { tag } of branch.entries) {
  const file = `${tag}.sql`;
  if (!baseTags.has(tag) || baseFiles.get(file) === branchFiles.get(file)) continue;
  if (text(show(baseRef, `${dir}/${file}`)) === text(show(branchRef, `${dir}/${file}`))) continue;
  const fork = git(`merge-base ${baseRef} ${branchRef}`).trim();
  if (filesOf(fork).has(file)) {
    unknown.push({
      file,
      why: `${baseRef} has this migration, and ${branchRef} edited it. Commit ${baseRef}'s version back on the slice, and the change as a migration of its own`,
    });
  } else {
    clashes.add(tag);
  }
}
const own = branch.entries.filter((e) => !baseTags.has(e.tag) || clashes.has(e.tag));
if (own.length === 0 && unknown.length === 0) {
  console.log('no branch-only migrations');
  process.exit(0);
}
const baseLast = base.entries.at(-1).idx;
console.log(`base last ${baseLast}; branch-only: ${own.map((e) => e.tag).join(', ')}`);
for (const tag of clashes)
  console.log(`${tag}: ${baseRef} has another migration of this name; the slice's moves after it`);

/** The two sides of a file git left in conflict, or null for a file with no conflict in it. */
function conflictSides(sql) {
  const sides = [[], []];
  let part = 'both';
  let hunks = 0;
  for (const line of sql.split('\n')) {
    if (part === 'both' && line.startsWith('<<<<<<< ')) {
      part = 'ours';
      hunks += 1;
    } else if (part === 'ours' && line.startsWith('||||||| ')) part = 'before';
    else if ((part === 'ours' || part === 'before') && line === '=======') part = 'theirs';
    else if (part === 'theirs' && line.startsWith('>>>>>>> ')) part = 'both';
    else if (part !== 'before') {
      if (part !== 'theirs') sides[0].push(line);
      if (part !== 'ours') sides[1].push(line);
    }
  }
  return hunks === 0 || part !== 'both' ? null : sides.map((side) => side.join('\n').trimEnd());
}

/** Whether a file of the base's name holds nothing the base or the slice's commit has not. */
function holdsNothingNew(file) {
  const sql = text(fs.readFileSync(`${dir}/${file}`, 'utf8'));
  // Its git object id first, which asks git nothing: the base has hundreds of files.
  const id = createHash('sha1')
    .update(`blob ${Buffer.byteLength(sql)}\0${sql}`)
    .digest('hex');
  if (id === baseFiles.get(file)) return true;
  const known = [text(show(baseRef, `${dir}/${file}`))];
  if (sql === known[0]) return true;
  if (!clashes.has(file.slice(0, -'.sql'.length))) return false;
  // Both migrations are written again from their commits, so the file may also be the slice's, or
  // the conflict git made of the two.
  known.push(text(show(branchRef, `${dir}/${file}`)));
  const sides = conflictSides(sql);
  return sides === null
    ? sql === known[1]
    : sides.every((side) => known.some((k) => k.trimEnd() === side));
}

// Every numbered file in the folder is the base's (kept), the slice's (written again below) or a
// copy an earlier run left. Decided for all of them before the first change, so an unknown one
// stops the script with the folder as it was.
const sameSql = (file, ref, tag) =>
  text(fs.readFileSync(`${dir}/${file}`, 'utf8')) === text(show(ref, `${dir}/${tag}.sql`));
const removals = []; // { file, why }
for (const file of fs.readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f))) {
  if (baseFiles.has(file)) {
    if (!unknown.some((u) => u.file === file) && !holdsNothingNew(file))
      unknown.push({
        file,
        why: `${baseRef}'s own migration, edited here. Put the change in a migration of the slice, then git checkout ${baseRef} -- ${dir}/${file}`,
      });
    continue;
  }
  const tag = file.slice(0, -'.sql'.length);
  const mine = own.filter((e) => nameOf(e.tag) === nameOf(tag));
  const inBase = base.entries.filter((e) => nameOf(e.tag) === nameOf(tag));
  const copyOfMine = mine.find((e) => sameSql(file, branchRef, e.tag));
  const copyOfBase = inBase.find((e) => sameSql(file, baseRef, e.tag));
  if (nameOf(tag) === TMP_NAME) {
    removals.push({ file, why: 'what drizzle-kit wrote in an earlier run that stopped half-way' });
  } else if (copyOfMine?.tag === tag) {
    removals.push({ file, why: "the slice's own, written again below under its new number" });
  } else if (copyOfMine) {
    removals.push({ file, why: `an earlier run's copy of the slice's ${copyOfMine.tag}` });
  } else if (copyOfBase) {
    removals.push({ file, why: `an earlier number of ${copyOfBase.tag}, which ${baseRef} has` });
  } else if (mine.length > 0) {
    unknown.push({ file, why: `its SQL is not that of ${mine[0].tag} on ${branchRef}` });
  } else if (inBase.length > 0) {
    unknown.push({ file, why: `its SQL is not that of ${inBase[0].tag} on ${baseRef}` });
  } else {
    unknown.push({ file, why: `neither ${baseRef} nor ${branchRef} has a migration of its name` });
  }
}
if (unknown.length > 0) {
  console.error('stopped, and nothing was changed. What these files hold would be lost:');
  for (const u of unknown) console.error(`  ${dir}/${u.file}: ${u.why}`);
  console.error(
    'Keep what is still wanted (commit it on the slice, and give that commit as <branchRef>), then remove the file, or do as its line says, and run again.',
  );
  process.exit(1);
}
// drizzle-kit's snapshots carry a number and no name. One the base has comes back from it; any
// other is written again below, or stood for a number no migration has any more.
const baseSnapshots = new Set(base.entries.map((e) => `${pad(e.idx)}_snapshot.json`));
for (const f of fs.readdirSync(meta)) {
  if (/^\d{4}_snapshot\.json$/.test(f) && !baseSnapshots.has(f))
    removals.push({ file: `meta/${f}`, why: `the base has no migration ${f.slice(0, 4)}` });
}
for (const r of removals) console.log(`removing ${dir}/${r.file}: ${r.why}`);
for (const r of removals) fs.rmSync(`${dir}/${r.file}`);

// Base files win: journal, every base snapshot, every base SQL file.
const restored = base.entries.flatMap((e) => [
  `${meta}/${pad(e.idx)}_snapshot.json`,
  `${dir}/${e.tag}.sql`,
]);
execFileSync('git', ['checkout', baseRef, '--pathspec-from-file=-'], {
  input: [`${meta}/_journal.json`, ...restored].join('\n'),
  stdio: ['pipe', 'ignore', 'inherit'],
});

const journal = structuredClone(base);
let prev = JSON.parse(fs.readFileSync(`${meta}/${pad(baseLast)}_snapshot.json`, 'utf8'));
const placed = own.map((e, i) => {
  const idx = baseLast + 1 + i;
  // drizzle's migrator skips a migration whose `when` is older than the last one applied, so a
  // moved migration always comes after the base's last one.
  const when = Math.max(e.when, base.entries.at(-1).when + 1000 * (i + 1));
  return { ...e, idx, when, tag: pad(idx) + e.tag.slice(4), oldTag: e.tag };
});
for (const [i, e] of placed.entries()) {
  fs.writeFileSync(`${dir}/${e.tag}.sql`, show(branchRef, `${dir}/${e.oldTag}.sql`));
  if (i === placed.length - 1) break;
  const snap = { ...prev, id: randomUUID(), prevId: prev.id };
  fs.writeFileSync(`${meta}/${pad(e.idx)}_snapshot.json`, JSON.stringify(snap, null, 2));
  journal.entries.push({
    idx: e.idx,
    version: e.version,
    when: e.when,
    tag: e.tag,
    breakpoints: e.breakpoints,
  });
  prev = snap;
}
fs.writeFileSync(`${meta}/_journal.json`, JSON.stringify(journal, null, 2));

// Let drizzle-kit write the last snapshot from the schema (the full branch diff).
const last = placed.at(-1);
const lastSql = fs.readFileSync(`${dir}/${last.tag}.sql`, 'utf8');
fs.rmSync(`${dir}/${last.tag}.sql`);
// When the moved migrations change no table (only custom SQL), drizzle-kit writes nothing and
// says "No schema changes, nothing to migrate"; that is success, whatever its exit code.
let out;
try {
  // Through generate-rename.mjs, since drizzle-kit asks about a column the slice renames, and stops
  // where nobody is at a terminal. Only the snapshot is kept, and no answer changes that.
  out = execFileSync(
    process.execPath,
    [path.join(import.meta.dirname, 'generate-rename.mjs'), '--name', TMP_NAME, '--create-all'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 },
  );
} catch (err) {
  out = `${err.stdout ?? ''}${err.stderr ?? ''}`;
  if (!/nothing to migrate/i.test(out)) throw err;
}
const generated = `${dir}/${pad(last.idx)}_${TMP_NAME}.sql`;
const after = JSON.parse(fs.readFileSync(`${meta}/_journal.json`, 'utf8'));
if (fs.existsSync(generated)) {
  fs.rmSync(generated);
  after.entries.at(-1).tag = last.tag;
  after.entries.at(-1).when = last.when;
  after.entries.at(-1).breakpoints = last.breakpoints;
} else {
  // Nothing written is success only when drizzle-kit said so; anything else (drizzle-kit not
  // installed, a schema it could not read) stops here instead of writing a wrong snapshot.
  const said = out.split('\n').find((line) => /nothing to migrate/i.test(line));
  if (!said) {
    console.error(out);
    throw new Error(
      'drizzle-kit wrote no migration and did not say "nothing to migrate"; see its output above.',
    );
  }
  console.log(`drizzle-kit: ${said.trim()}`);
  console.log(
    `drizzle-kit wrote nothing (no schema change in ${last.tag}): its snapshot is the one before with a fresh id, and that is correct.`,
  );
  const snap = { ...prev, id: randomUUID(), prevId: prev.id };
  fs.writeFileSync(`${meta}/${pad(last.idx)}_snapshot.json`, JSON.stringify(snap, null, 2));
  after.entries.push({
    idx: last.idx,
    version: last.version,
    when: last.when,
    tag: last.tag,
    breakpoints: last.breakpoints,
  });
}
fs.writeFileSync(`${meta}/_journal.json`, JSON.stringify(after, null, 2));
fs.writeFileSync(`${dir}/${last.tag}.sql`, lastSql);
for (const e of placed) console.log(`${e.oldTag} -> ${e.tag}`);
console.log('check: pnpm db:generate must report no changes; then git add', path.normalize(dir));
