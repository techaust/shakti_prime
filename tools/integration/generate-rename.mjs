// generate-rename.mjs --name <migration name> [--rename <answer>]... [--create <answer>]...
// `pnpm db:generate` for a change drizzle-kit asks a question about: when a table loses a column
// and gains one, it asks whether the new one is the old one renamed, only at a terminal, and it
// has no option for the answer. Here the answers are arguments. Run from a worktree root:
//   --rename tasks.title:subject   the column tasks.title is now called subject
//   --create tasks.subject         the column tasks.subject is new, and the one that went is dropped
//   --rename old_table:new_table   the same for a table (--create new_table)
// It runs the repository's own drizzle-kit, so the SQL, the snapshot and the journal are what a
// person at a terminal would have got. A question no answer covers is printed with the answers it
// takes, and nothing is written; an answer no question asked for undoes what the run wrote, so a
// wrong name never passes unseen.
// --create-all answers every question with "create": renumber-migrations.mjs keeps only the
// snapshot, which is the schema as it is whatever the answers were.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs, stripVTControlCharacters } from 'node:util';

const USAGE =
  'usage: generate-rename.mjs --name <name> [--rename <table>.<old>:<new>]... [--create <table>.<new>]...';

function stop(message) {
  console.error(message);
  process.exit(1);
}

let options;
try {
  options = parseArgs({
    options: {
      name: { type: 'string' },
      rename: { type: 'string', multiple: true, default: [] },
      create: { type: 'string', multiple: true, default: [] },
      'create-all': { type: 'boolean', default: false },
    },
  }).values;
} catch (error) {
  stop(`${error.message}\n${USAGE}`);
}
if (!/^[a-z0-9_]+$/.test(options.name ?? '')) stop(USAGE);
for (const answer of options.rename) {
  if (!/^[^:]+:[^:]+$/.test(answer)) stop(`--rename ${answer} is not <old>:<new>\n${USAGE}`);
}
/** Each answer as it was given, in the words `questionOf` uses, until a question has used it. */
const unused = new Set([
  ...options.rename.map((a) => `--rename ${a}`),
  ...options.create.map((a) => `--create ${a}`),
]);

/**
 * A question of drizzle-kit's as it draws it, or undefined for any other output:
 *   Is subject column in tasks table created or renamed from another column?
 *   ❯ + subject          create column
 *     ~ title › subject  rename column
 * with the answer that chooses each line, in the order of the lines.
 */
function questionOf(output) {
  const lines = stripVTControlCharacters(output).split('\n');
  const asked = lines.findIndex((l) => /^Is .+ created or renamed from another \w+\?$/.test(l));
  if (asked === -1) return undefined;
  const table = / column in (.+) table created or renamed /.exec(lines[asked])?.[1];
  const inTable = table === undefined ? '' : `${table}.`;
  const answers = lines.slice(asked + 1).flatMap((line) => {
    const renamed = /~ (\S+) › (\S+) +rename /.exec(line);
    if (renamed) return [`--rename ${inTable}${renamed[1]}:${renamed[2]}`];
    const created = /\+ (\S+) +create /.exec(line);
    return created ? [`--create ${inTable}${created[1]}`] : [];
  });
  return { text: lines[asked], answers };
}

// What the folder holds before the run, so that only what this run writes is ever undone.
const dir = 'packages/db/migrations';
const journalFile = `${dir}/meta/_journal.json`;
if (!fs.existsSync(journalFile)) stop(`run from a worktree root: there is no ${journalFile} here`);
const root = process.cwd();
const numbered = () =>
  [dir, `${dir}/meta`].flatMap((folder) =>
    fs
      .readdirSync(path.join(root, folder))
      .filter((f) => /^\d{4}_.*\.(sql|json)$/.test(f))
      .map((f) => `${folder}/${f}`),
  );
const journalBefore = fs.readFileSync(journalFile);
const filesBefore = new Set(numbered());

const print = process.stdout.write.bind(process.stdout);
let asking = false;
process.stdout.write = (chunk, ...rest) => {
  const output = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
  const question = questionOf(output);
  // A question is drawn with the terminal's own codes; the answers are printed instead.
  const drawing = output.includes('\u001b') && stripVTControlCharacters(output).trim() === '';
  if (question === undefined && !drawing) return print(chunk, ...rest);
  if (question !== undefined && !asking) answer(question);
  rest.findLast((r) => typeof r === 'function')?.();
  return true;
};

function answer(question) {
  const choice = options['create-all']
    ? question.answers.findIndex((a) => a.startsWith('--create '))
    : question.answers.length === 1
      ? 0 // the old names are all taken by other answers, so it can only be new
      : question.answers.findIndex((a) => unused.has(a));
  if (choice === -1) {
    const takes = question.answers.map((a) => `  ${a}`).join('\n');
    stop(
      `drizzle-kit asks: ${question.text}\nNothing was written. Run again and add one of:\n${takes}`,
    );
  }
  unused.delete(question.answers[choice]);
  print(`answered with ${question.answers[choice]}\n`);
  // The keys a person would press, once drizzle-kit listens: down to the line, then Enter. The
  // question is drawn again on the way, which is not another question.
  asking = true;
  setImmediate(() => {
    for (let i = 0; i < choice; i++) process.stdin.emit('keypress', undefined, { name: 'down' });
    asking = false;
    process.stdin.emit('keypress', undefined, { name: 'return' });
  });
}

process.on('exit', (code) => {
  if (code === 0 && unused.size === 0) return;
  if (unused.size > 0 && code === 0) {
    console.error(`drizzle-kit asked no question for ${[...unused].join(', ')}: check the names.`);
  }
  const written = numbered().filter((f) => !filesBefore.has(f));
  for (const file of written) {
    console.error(`removing ${file}, which this run wrote`);
    fs.rmSync(path.join(root, file));
  }
  if (!fs.readFileSync(path.join(root, journalFile)).equals(journalBefore)) {
    console.error(`putting ${journalFile} back as it was`);
    fs.writeFileSync(path.join(root, journalFile), journalBefore);
  }
  process.exitCode = 1;
});

// drizzle-kit asks only where both ends are a terminal: they are said to be one here.
for (const stream of [process.stdin, process.stdout]) {
  Object.defineProperty(stream, 'isTTY', { value: true, configurable: true });
}
process.stdin.setRawMode = () => process.stdin;
process.chdir('packages/db');
const bin = path.resolve('node_modules/drizzle-kit/bin.cjs');
process.argv = [process.execPath, bin, 'generate', '--name', options.name];
createRequire(import.meta.url)(bin);
