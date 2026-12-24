import { pressOutcome } from '../../actions/press';
import { answerLost, settle } from './settle';
import { leaveIfSignedOut } from './use-command';

/** What became of a press whose answer never arrived, or that nobody can say so now. */
export type Outcome<T> = { state: 'saved'; answer: T } | { state: 'none' } | { state: 'unknown' };

/** How long each look waits for the one before it: a call still running, or a lost connection. */
const WAITS_MS = [0, 1_000, 2_000, 4_000];

const rest = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Asks for a press by its own key (`pressOutcome`), a few times while it runs or is not reached. */
export async function lookUp<T>(key: string): Promise<Outcome<T>> {
  for (const ms of WAITS_MS) {
    if (ms > 0) await rest(ms);
    const asked = await settle(() => pressOutcome({ key }));
    if (asked.ok) {
      const { data } = asked;
      if (data.state === 'saved') return { state: 'saved', answer: data.answer as T };
      if (data.state === 'none') return data;
    } else if (!answerLost(asked)) {
      leaveIfSignedOut(asked.error);
      break;
    }
  }
  return { state: 'unknown' };
}

/** A press the tab remembers, so a page loaded anew asks what became of it. */
interface Kept {
  key: string;
  /** The person was told that nothing was saved. */
  told: boolean;
}

const nameOf = (place: string) => `press:${place}`;

/** The press last made at a place of the app (`order:2:<dealer>`), kept for as long as the tab. */
export function keptPress(place: string | undefined): Kept | undefined {
  if (place === undefined) return undefined;
  try {
    const kept = JSON.parse(
      sessionStorage.getItem(nameOf(place)) ?? 'null',
    ) as Partial<Kept> | null;
    return typeof kept?.key === 'string' ? { key: kept.key, told: kept.told === true } : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps the press, or forgets it. A browser that keeps nothing still has the page's own key. */
export function keepPress(place: string | undefined, kept: Kept | undefined): void {
  if (place === undefined) return;
  try {
    if (kept === undefined) sessionStorage.removeItem(nameOf(place));
    else sessionStorage.setItem(nameOf(place), JSON.stringify(kept));
  } catch {
    // Storage is off: a page loaded anew then starts empty.
  }
}
