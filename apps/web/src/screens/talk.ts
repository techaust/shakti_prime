import type { AskSourceLabelDto, VoiceCommandDto, VoiceCommandLinkDto } from '@shakti/contracts';

// A talk with Shakti as its page holds it (docs/03-roadmap-appendix/phase2.md §7.5): what was
// said, the records each answer came from, and what waits for the person's Confirm. Nothing of it
// is stored. Pure functions; browser code.

export type TalkMode = 'ask' | 'teach' | 'command';

/** One thing said, with the records that answer it when a person asked it. */
export interface TalkLine {
  id: number;
  speaker: 'person' | 'shakti';
  text: string;
  sources: readonly AskSourceLabelDto[];
}

/**
 * The records an answer came from, kept with the question they answer: Shakti sends them once the
 * answer is worked out, before all of it is said. With no question yet they go to the last line.
 */
export function withSources(
  lines: readonly TalkLine[],
  sources: readonly AskSourceLabelDto[],
): readonly TalkLine[] {
  const asked = lines.findLastIndex((line) => line.speaker === 'person');
  const at = asked === -1 ? lines.length - 1 : asked;
  return lines.map((line, i) => (i === at ? { ...line, sources } : line));
}

/** The lines with each question's records at the end of its answer, where they are read. */
export function linesToShow(
  lines: readonly TalkLine[],
): (TalkLine & { shows: readonly AskSourceLabelDto[] })[] {
  let waiting: readonly AskSourceLabelDto[] = [];
  return lines.map((line, i) => {
    if (line.sources.length > 0) waiting = line.sources;
    const next = lines[i + 1];
    const last = next === undefined || next.speaker === 'person';
    const shows = last ? waiting : [];
    if (last) waiting = [];
    return { ...line, shows };
  });
}

/** What the person asked or said, in order, for the page after the talk. */
export const askedIn = (lines: readonly TalkLine[]): TalkLine[] =>
  lines.filter((line) => line.speaker === 'person');

/** The day's minutes left during a talk: those at its start, less the talk's minutes so far. */
export function dayMinutesLeft(talk: {
  dayMinutesAtStart: number;
  talkMinutes: number;
  minutesLeft: number;
}): number {
  return Math.max(0, talk.dayMinutesAtStart - (talk.talkMinutes - talk.minutesLeft));
}

/** Why a microphone was not given; undefined for what the browser does not name so. */
export type MicrophoneProblem = 'refused' | 'none' | 'busy';

export function microphoneProblem(error: unknown): MicrophoneProblem | undefined {
  const byName: Readonly<Record<string, MicrophoneProblem | undefined>> = {
    NotAllowedError: 'refused',
    SecurityError: 'refused',
    NotFoundError: 'none',
    OverconstrainedError: 'none',
    NotReadableError: 'busy',
    AbortError: 'busy',
  };
  return error instanceof Error ? byName[error.name] : undefined;
}

/** The readings a page opens with, the oldest request first; the ones filed since come after them. */
export const oldestFirst = (commands: readonly VoiceCommandDto[]): VoiceCommandDto[] =>
  [...commands].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** The readings by request, in the order they came: the one shown is never pushed away. */
export function requestsOf(commands: readonly VoiceCommandDto[]): VoiceCommandDto[][] {
  const groups = new Map<string, VoiceCommandDto[]>();
  for (const command of commands) {
    const group = groups.get(command.groupId) ?? [];
    group.push(command);
    groups.set(command.groupId, group);
  }
  return [...groups.values()];
}

/** How a request stands: it waits, it was done, it was left alone, or its time ran out. */
export function standingOf(
  request: readonly VoiceCommandDto[],
): 'waits' | 'confirmed' | 'discarded' | 'expired' {
  if (request.some((c) => c.state === 'confirmed')) return 'confirmed';
  if (request.some((c) => c.state === 'proposed' && !c.expired)) return 'waits';
  return request.every((c) => c.state === 'discarded') ? 'discarded' : 'expired';
}

/** The readings of `incoming` take the place of those of the same id; new ones come last. */
export function withCommands(
  current: readonly VoiceCommandDto[],
  incoming: readonly VoiceCommandDto[],
): VoiceCommandDto[] {
  const read = new Map(incoming.map((c) => [c.id, c]));
  const shown = new Set(current.map((c) => c.id));
  return [...current.map((c) => read.get(c.id) ?? c), ...incoming.filter((c) => !shown.has(c.id))];
}

/** What each confirmed request made or changed, by the request's id. */
export type CommandLinks = Readonly<Record<string, VoiceCommandLinkDto>>;

export const linksById = (links: readonly VoiceCommandLinkDto[]): CommandLinks =>
  Object.fromEntries(links.map((link) => [link.commandId, link]));

/** The most requests one read links (`ListVoiceCommandLinksInput`). */
const LINKED_AT_ONCE = 20;

/** The confirmed requests whose link is still to be read, as many as one read takes. */
export const toLink = (commands: readonly VoiceCommandDto[], links: CommandLinks): string[] =>
  commands
    .filter((c) => c.state === 'confirmed' && !Object.hasOwn(links, c.id))
    .map((c) => c.id)
    .slice(0, LINKED_AT_ONCE);
