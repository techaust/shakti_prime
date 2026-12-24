// Run by clean-start-interrupted.test.ts in a process of its own: the clean start on the bench's
// database, ended by SIGKILL at the point named, so that nothing on the way out can tidy up.
import { cleanStart } from '../../../src/clean-start/run';
import { agree, cleanStartTools, emptyFolder, type BenchSpec } from './clean-start-bench';

const { spec, project, copyLine, at } = JSON.parse(process.env.BENCH ?? '') as {
  spec: BenchSpec;
  project: string;
  copyLine: string;
  at: string;
};
const end = (point: string): Promise<void> => {
  if (point !== at) return Promise.resolve();
  process.kill(process.pid, 'SIGKILL');
  // The signal ends the process; nothing after this point may run.
  return new Promise(() => undefined);
};
/** The first day is checked twice: before the files, and inside the last transaction. */
let checks = 0;
/** The lines that stand between two steps with no work of their own. */
const LINES: Record<string, string> = {
  'The database is emptied': 'emptied',
  "The app's logins are signed out": 'signed-out',
};

await cleanStart(
  cleanStartTools(spec, {
    async answer(question) {
      if (question.includes('project')) return project;
      if (question.includes('Paste')) return copyLine;
      if (question.includes('files are gone')) {
        await end('files');
        emptyFolder(spec.files);
        return agree(question);
      }
      await end('asked');
      return agree(question);
    },
    said(line) {
      for (const [start, point] of Object.entries(LINES)) {
        if (line.startsWith(start) && point === at) process.kill(process.pid, 'SIGKILL');
      }
    },
    worked: async (step) => {
      checks += step === 'problems' ? 1 : 0;
      await end(step === 'problems' && checks === 2 ? 'last' : step);
    },
  }),
);
