// The command by which a person starts the clean start (docs/runbooks/deploy.md, "The clean start"):
//   look    says everything it would refuse, and changes nothing
//   empty   empties the group's database once, before its first real record, and makes it again
//   back    after that, and only while no record is in it: makes room for the copy to be put back
// The owner starts it through tools/secrets/clean-start.ps1, which asks for the address and the
// password. There is no other word and no switch that answers a question: every answer is typed at
// the terminal while it runs. It reads no .env file and none of the app's settings.
import { makeRoom } from './back';
import { lookAhead } from './look';
import { CleanStartRefused } from './refusal';
import { cleanStart } from './run';
import { processTerminal } from './starter';
import { cleanStartTools } from './tools';

const terminal = processTerminal();
const [word, ...more] = process.argv.slice(2);

if (more.length > 0 || (word !== 'look' && word !== 'empty' && word !== 'back')) {
  terminal.say(
    'Say which: look, which only looks; empty, which empties the database; or back, which makes room to put its copy back.',
  );
  process.exitCode = 2;
} else {
  try {
    const tools = cleanStartTools(process.env, terminal);
    if (word === 'look') {
      process.exitCode = (await lookAhead(tools)).length === 0 ? 0 : 1;
    } else {
      await (word === 'empty' ? cleanStart : makeRoom)(tools);
    }
  } catch (error) {
    // Only what is written for a person: anything else could quote an address.
    terminal.say(
      error instanceof CleanStartRefused
        ? `\nStopped. ${error.message}`
        : '\nStopped by something this tool does not know. Keep the site shut and ask the lead developer.',
    );
    process.exitCode = 1;
  }
}
