// Run by clean-start-rehearsal.test.ts in a process of its own: the real clean start on a database of
// the rehearsal, ended by SIGKILL at the point named.
import { cleanStart } from '../../../src/clean-start/run';
import { rehearsalTools, useMigrationsFolder, type RehearsalSpec } from './clean-start-rehearsal';

const { spec, point, folder } = JSON.parse(process.env.REHEARSAL ?? '') as {
  spec: RehearsalSpec;
  point: string;
  folder: string;
};
const end = () => process.kill(process.pid, 'SIGKILL');
/** The lines that stand between two steps. */
const LINES: Record<string, string> = {
  'The database is emptied': 'emptied',
  "The app's logins are signed out": 'signed-out',
  'Everything the app had made': 'cleared',
  'The tables are made again': 'migrated',
  'The companies, roles and lists': 'seeded',
};

useMigrationsFolder(folder);
const tools = rehearsalTools(spec, {
  said(line) {
    if (Object.entries(LINES).some(([start, at]) => line.startsWith(start) && at === point)) end();
  },
  asked(question) {
    if (point === 'files' && question.includes('files are gone')) end();
    return Promise.resolve();
  },
});
const { clear, migrate, problems } = tools.work;
let rounds = 0;
let checks = 0;
tools.work.clear = (transaction) =>
  clear((step) =>
    transaction(async (tx) => {
      const more = await step(tx);
      rounds += 1;
      if (point === 'inside clear' && rounds === 8) end();
      return more;
    }),
  );
tools.work.migrate = async () => {
  // The real migrator, cut in the middle of its one transaction.
  if (point === 'inside migrate') setTimeout(end, 1_500);
  await migrate();
};
tools.work.problems = async (tx) => {
  checks += 1;
  if (point === 'last' && checks === 2) end();
  return problems(tx);
};
await cleanStart(tools);
