/**
 * Every reason the clean start stops for, in words for the person at the terminal: what is so, and
 * what to do. It fails closed: whatever cannot be read is one of these, never a yes.
 */
const REFUSALS = {
  // Who starts it.
  'no-person': {
    is: 'This tool runs only for a person who types at a terminal, not through a pipe, a file or another program',
    todo: 'Open a terminal window and start it there yourself',
  },
  automated: {
    is: 'This is not a terminal of your own: an automatic run or an assistant works here',
    todo: 'Open a new terminal window on your own computer and start it there yourself',
  },
  stopped: {
    is: 'You stopped it',
    todo: 'Start again when you are ready',
  },
  // The environment.
  'environment-named': {
    is: 'BOS_ENVIRONMENT is set in this window, so the settings of a site were copied into it',
    todo: 'Close this window, open a new one and give only what this tool asks for',
  },
  'app-settings': {
    is: 'This window holds settings of the app that this tool never needs, so a whole settings file was copied into it',
    todo: 'Close this window, open a new one and give only what this tool asks for',
  },
  'address-missing': {
    is: 'No database address is set in DATABASE_URL_MIGRATOR',
    todo: "Set the owner's address of the database for this window only",
  },
  'address-unreadable': {
    is: "A database address is not one this tool knows: the owner's session address of the project, whole, with one host and no settings of its own",
    todo: 'Copy the address again from the place that made it',
  },
  'address-pooled': {
    is: 'The address goes through the transaction pooler (port 6543), which cannot hold one session',
    todo: "Use the project's session pooler address, which ends in port 5432: in the Supabase console, Connect, then Session pooler",
  },
  'address-mixed': {
    is: 'Some of the addresses are on this computer and some are not',
    todo: 'Give a database, a site and copies that belong together: all hosted, or all on this computer',
  },
  'address-tunnel': {
    is: 'The address is on this computer, but may lead through a tunnel to a hosted database',
    todo: 'Use the hosted address itself, or for a rehearsal a local database with a name of its own',
  },
  'project-not-typed': {
    is: 'No project was typed',
    todo: "Start again with the project's reference in front of you",
  },
  'project-differs': {
    is: 'What was typed is not the project of every database address set in this window',
    todo: 'Look up the reference in the Supabase console, then check the addresses',
  },
  // The database.
  'database-unreadable': {
    is: 'The database could not be reached or read',
    todo: 'Check the address, the certificate and the connection, then start again',
  },
  'not-the-owner': {
    is: "The address does not sign in as the database's owner",
    todo: "Use the owner's address, the one the migrations use",
  },
  'session-not-one': {
    is: 'This address gives another session for each step, so nothing could keep a second person out',
    todo: "Use the project's session pooler address, which ends in port 5432",
  },
  'rights-missing': {
    is: "The database's owner may not do here all that this tool has to do",
    todo: 'Ask the lead developer: nothing is emptied before every right is there',
  },
  'locks-few': {
    is: 'The database is set up for fewer locks than emptying it takes in one step',
    todo: 'Raise the setting that is named to at least the number that is named, and start the database again',
  },
  stranger: {
    is: 'Something stands in the database that neither the app nor Supabase made, as far as this tool knows',
    todo: 'Find out who made it and whether it is still needed. Take it away by hand, or ask the lead developer to add it to the list',
  },
  'not-the-app': {
    is: "The database lacks the app's tables, or this login may not read them",
    todo: 'Check that this is the right database: there is nothing here that this tool knows how to empty',
  },
  'someone-else': {
    is: 'The clean start is running on this database already, by another person or in another window of yours',
    todo: 'Look for the other window, or speak to them. Start again only once that one has ended',
  },
  'release-running': {
    is: 'A release, or a run that was cut off a moment ago, is still changing this database',
    todo: 'Wait a minute, or until the release has ended, then start again',
  },
  'connection-changed': {
    is: 'The connection to the database was lost and made again, so somebody else may have worked in it in between',
    todo: 'Start again',
  },
  'database-busy': {
    is: 'Something still works in the database and would not let go of a table',
    todo: 'Check that the site is shut and no other window is open on the database, wait a minute and start again',
  },
  // The marks.
  live: {
    is: 'This database is marked as the one the group works in, or as started fresh already',
    todo: 'Do not go on. Nothing may empty this database',
  },
  'live-too-early': {
    is: 'This database is marked as the one the group works in, while a clean start is still to be ended here',
    todo: 'Nobody can work in it yet. Take that mark off with: comment on schema public is null; then start again, and set the mark once the run has ended',
  },
  'no-mark': {
    is: 'This database does not say of itself that everything in it is made up',
    todo: 'Do not go on. If it was emptied already, there is nothing to do; otherwise ask the lead developer',
  },
  'other-mark': {
    is: 'The mark on this database is not the one this tool knows, letter for letter',
    todo: 'Do not go on. Ask the lead developer who wrote it, and when',
  },
  'note-gone': {
    is: "The app's logins are barred here and nothing says why: a clean start was stopped in the middle and its note was written over or taken off, or a way back was not finished",
    todo: 'Keep the site shut. When a copy was just put back, end the way back with its last statements; otherwise ask the lead developer, who writes the note again',
  },
  'other-migrations': {
    is: "This tool's migrations are not the ones this database has, so it would be made again as another release",
    todo: 'Start this from the commit that production runs, with nothing changed in the folder',
  },
  'other-commit': {
    is: 'This tool does not run from the commit that the site runs, unchanged',
    todo: 'Take that commit into this folder, with nothing changed in it, then start again',
  },
  'not-emptied': {
    is: 'No clean start emptied this database, so there is no way back to go',
    todo: 'Do not go on: this would remove the tables of a database that is whole',
  },
  'legal-hold': {
    is: 'A legal hold is on, and while it is nothing may be removed',
    todo: 'Do not go on. Ask the owner: start again only once the matter it was set for has ended and the hold is taken off in the app',
  },
  // The site.
  'site-serves': {
    is: 'The site still serves',
    todo: 'Shut the site first, wait until it says that it is shut, and start again',
  },
  'site-unreadable': {
    is: "The site's answer could not be read, or was not made just now, so it counts as serving",
    todo: 'Open the site in a browser and see that it says it is shut, then start again',
  },
  // The copy.
  'copy-not-named': {
    is: 'No copy was named: that is not the line a copy prints when it is kept',
    todo: 'Make a copy by hand now that the site is shut, and paste its last line whole, from "Kept" on',
  },
  'copy-too-old': {
    is: 'The copy was started more than an hour ago',
    todo: 'Make a new copy by hand and start again with its line',
  },
  'copy-missing': {
    is: 'The copy that was named is not among those kept for 30 days',
    todo: 'Keep it with the command that stands with the owner’s steps, or make a new copy and keep that, then start again with its line',
  },
  'copy-does-not-open': {
    is: 'The copy does not open, or is not the file its build wrote down',
    todo: 'Do not go on without a copy that opens. Check that you are signed in to AWS as the administrator, or make a new copy',
  },
  'disk-full': {
    is: 'There is no room on this computer for the copy',
    todo: 'Make room on the disk, then start again',
  },
  'copy-of-another-run': {
    is: 'The copy that was named is not the one the clean start here was made with',
    todo: 'Take the line that was written into the record of that day, and start again with it',
  },
  'copy-other-project': {
    is: 'The copy was made of another database',
    todo: 'Make a copy of this database and start again with its line',
  },
  'copy-incomplete': {
    is: 'The copy lacks a table that is in the database',
    todo: 'Make a new copy by hand and start again with its line',
  },
  'written-since-copy': {
    is: 'The copy is not what stands in the database now: something was written, changed or removed since',
    todo: 'Find out who or what still writes, check that the site is shut, make a new copy and start again with its line',
  },
  'tools-missing': {
    is: 'The PostgreSQL 17 tools, which open the copy, are not here',
    todo: 'Install them, or name their folder in PG_TOOLS, and start again',
  },
  // The question.
  'not-agreed': {
    is: 'The words typed are not the ones asked for',
    todo: 'Start again when you are sure',
  },
  // The files.
  'files-unreadable': {
    is: "The files' store could not be read, so this tool could not tell when it is empty",
    todo: 'Check that you are signed in to AWS as the administrator, then start again',
  },
  'files-left': {
    is: 'Files of the time before go-live are still in the store',
    todo: 'Empty the store that was named above, then start again',
  },
  // During the run and at its end.
  'records-came-back': {
    is: 'A clean start emptied this database, and it holds records again that are older than that: a copy was put back',
    todo: 'Do not go on: end the way back with its last statements, or ask the lead developer. This tool will not remove records that no new copy holds',
  },
  'written-behind': {
    is: "Something was written in the database while this ran, by the owner's own login, since the app's are barred",
    todo: 'Start again: it names what was written and asks for its number before it removes it',
  },
  'work-begun': {
    is: 'Somebody has begun to work in this database since its clean start, so there is no way back any more',
    todo: 'Do not go on: what they wrote is in no copy. Put right what is wrong as it stands, with the lead developer',
  },
  'records-left': {
    is: 'The database still held records after it was emptied',
    todo: 'Ask the lead developer: a part of the database is not known to this tool',
  },
  'logins-open': {
    is: "The app's logins could not be barred, or their sessions did not end",
    todo: 'Start again in a minute; if it happens twice, ask the lead developer',
  },
  'not-first-day': {
    is: 'The database is not as on its first day',
    todo: 'Start again, which empties it once more; if it happens twice, ask the lead developer',
  },
  'work-failed': {
    is: 'A step of the clean start failed',
    todo: 'Start again; if it happens twice, ask the lead developer',
  },
} as const satisfies Record<string, { is: string; todo: string }>;

export type RefusalCode = keyof typeof REFUSALS;

/** What stands in the database when the run stops; it ends every refusal's message. */
export type Standing =
  | 'untouched'
  | 'earlier-run'
  | 'unknown'
  | 'emptied'
  | 'lost'
  | 'barring'
  | 'no-room'
  | 'note-gone'
  | 'ending'
  | 'ended';
const STANDING: Record<Standing, string> = {
  untouched: 'Nothing was changed.',
  'earlier-run':
    'An earlier clean start is still to be ended, and this run changed nothing: the site must stay shut until a run ends it.',
  unknown:
    'Whether the database was emptied is not known. Keep the site shut and start again: the tool reads it from the database.',
  emptied:
    "The database is emptied, and the site must stay shut: the app's logins are barred until a run ends this. Start again to end it.",
  lost: 'The database was emptied. Whether another run has ended this since is not known: keep the site shut and start again, and the tool reads it from the database.',
  barring:
    "Whether the app's logins are barred now is not known, and while they are the site cannot work. Keep it shut and start again with the same word: the tool reads it from the database.",
  'no-room':
    "The empty tables may be partly removed, and the app's logins are barred. Keep the site shut and start again with the same word.",
  'note-gone':
    "The database is emptied and the app's logins are barred, but this run's note was taken off by hand, and without it no run can go on. Keep the site shut and ask the lead developer, who puts it back.",
  ending:
    'Whether this last step was kept is not known. Keep the site shut and start again: if the tool then says that the database was started fresh already, it was kept and all is done.',
  ended: 'Another run has ended this clean start in the meantime: nothing is left to do.',
};

export class CleanStartRefused extends Error {
  override name = 'CleanStartRefused';
  constructor(
    readonly code: RefusalCode,
    readonly detail?: string,
    readonly standing: Standing = 'untouched',
    options?: ErrorOptions,
  ) {
    const { is, todo } = REFUSALS[code];
    super(
      `${is}${detail === undefined ? '' : ` (${detail})`}. ${todo}.\n${STANDING[standing]}`,
      options,
    );
  }

  /** The same refusal, saying what stands in the database. */
  at(standing: Standing): CleanStartRefused {
    return new CleanStartRefused(this.code, this.detail, standing, { cause: this.cause });
  }
}

/** Throws the first of the problems a check found, if it found any. */
export function refuseFirst(problems: readonly CleanStartRefused[]): void {
  const [first] = problems;
  if (first !== undefined) throw first;
}

/** Stops the clean start. `detail` is shown: never an address, a password or the project's name. */
export function refuse(code: RefusalCode, detail?: string, cause?: unknown): never {
  throw new CleanStartRefused(code, detail, 'untouched', { cause });
}
