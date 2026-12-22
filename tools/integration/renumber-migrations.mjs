// renumber-migrations.mjs <baseRef> <branchRef> (docs/runbooks/slice-integration.md)
// Run from a worktree root while (or after) merging <baseRef> into the slice branch.
// Moves the branch's own migrations after the base's last one, keeps their SQL verbatim,
// restores the base's journal and snapshots, chains fresh snapshot ids for the branch's
// intermediate migrations and lets drizzle-kit write the last snapshot from the schema.
//
// It may run again after <baseRef> has moved: what an earlier run left, under numbers the base has
// taken since, is removed. A numbered file is removed only for a reason the script prints beside
// its name. When there is a file it knows no reason for, it stops before it changes anything.
import { execFileSync, execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
const baseTags = new Set(base.entries.map((e) => e.tag));
const own = branch.entries.filter((e) => !baseTags.has(e.tag));
if (own.length === 0) {
  console.log('no branch-only migrations');
  process.exit(0);
}
const baseLast = base.entries.at(-1).idx;
console.log(`base last ${baseLast}; branch-only: ${own.map((e) => e.tag).join(', ')}`);

// Every numbered file in the folder is the base's (kept), the slice's (written again below) or a
// copy an earlier run left. Decided for all of them before the first change, so an unknown one
// stops the script with the folder as it was.
const nameOf = (tag) => tag.slice(5);
const text = (s) => s.replaceAll('\r\n', '\n');
const sameSql = (file, ref, tag) =>
  text(fs.readFileSync(`${dir}/${file}`, 'utf8')) === text(show(ref, `${dir}/${tag}.sql`));
const baseFiles = new Set(
  git(`ls-tree --name-only ${baseRef} ${dir}/`)
    .split('\n')
    .map((p) => path.posix.basename(p)),
);
const removals = []; // { file, why }
const unknown = []; // { file, why }
for (const file of fs.readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f))) {
  if (baseFiles.has(file)) continue;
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
  console.error('stopped, and nothing was changed. These files are not known here:');
  for (const u of unknown) console.error(`  ${dir}/${u.file}: ${u.why}`);
  console.error(
    'Keep what is still wanted (commit it on the slice, and give that commit as <branchRef>), then remove the file and run again.',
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
git(`checkout ${baseRef} -- ${meta}/_journal.json`);
for (const e of base.entries) {
  git(`checkout ${baseRef} -- ${meta}/${pad(e.idx)}_snapshot.json ${dir}/${e.tag}.sql`);
}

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
