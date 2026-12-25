import { pressOutcome } from '../../actions/press';
import { answerLost, settle } from './settle';
import { lookAgain } from './opened-for';
import { leaveIfSignedOut } from './use-command';

/** What became of a press whose answer never arrived, or that nobody can say so now. */
export type Outcome<T> = { state: 'saved'; answer: T } | { state: 'none' } | { state: 'unknown' };

/** How long each look waits after the one before it: a call still running, or a lost connection. */
const WAITS_MS = [0, 2_000, 2_000, 4_000];

const rest = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Asks for a press by its own key (`pressOutcome`), a few times while it runs or is not reached. A
 * press may still be on its way when the first look finds nothing, so it is `none` only when a
 * second look, a moment later, finds nothing either.
 */
export async function lookUp<T>(key: string): Promise<Outcome<T>> {
  let nothing = false;
  for (const ms of WAITS_MS) {
    if (ms > 0) await rest(ms);
    const asked = await settle(() => pressOutcome({ key }));
    if (asked.ok) {
      const { data } = asked;
      if (data.state === 'saved') return { state: 'saved', answer: data.answer as T };
      if (data.state === 'none') {
        if (nothing) return data;
        nothing = true;
      }
    } else if (!answerLost(asked)) {
      leaveIfSignedOut(asked.error);
      // Another tab's company may be why the press cannot be seen from here.
      lookAgain();
      break;
    }
  }
  return { state: 'unknown' };
}

/** A press the tab remembers, so a page loaded anew asks what became of it. */
export interface Kept {
  key: string;
  /** The person was told that nothing was saved. */
  told: boolean;
}

const nameOf = (place: string) => `press:${place}`;

/**
 * The press last made at a place of the app (`<person>:order:2:<dealer>`), kept for as long as the
 * tab. The person is part of the place, so nobody is told of another's press.
 */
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
