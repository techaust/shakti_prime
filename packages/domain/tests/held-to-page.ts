import type { AsReadChange, Principal } from '@shakti/contracts';
import { expect } from 'vitest';
import type { AnyCommand } from '../src/command/define-command';
import type { executeQuery } from '../src/command/execute';
import { readBefore, toldOf } from './as-read-press';
import { heldCommand, meets } from './held-command';

/** Another person's change of the record the page shows. */
interface Change {
  by: Principal;
  command: AnyCommand;
  input: unknown;
}

/**
 * Step 9 of "What the page showed" (AGENTS.md §5) for one command, on two connections: `reader`'s
 * page is read while `first` stands open, `first` is committed, and the press of what was read is
 * refused and changes nothing. Then a press that agrees to the record as it was told meets `second`
 * still open: it waits, and is told again, of the record as `second` left it, for a press that
 * agrees to that passes.
 */
export async function expectHeldToPage<F, A>(check: {
  reader: Principal;
  page: Parameters<typeof executeQuery<F>>[2];
  first: Change;
  /** Built once `first` stands, as the second person's own page would have it. */
  second: Change | (() => Promise<Change>);
  press: (seen: F) => Promise<A>;
  /** What a change takes away that the last press needs again (a rule's check). */
  ready?: () => Promise<unknown>;
  /** What the press may not touch when it is refused, read past row security. */
  record: () => Promise<unknown>;
}): Promise<{ seen: F; told: AsReadChange; answer: A }> {
  const { reader, page, first, press, record } = check;
  const seen = await readBefore(reader, page, first);
  const stood = await record();
  const told = await toldOf(press(seen));
  expect(await record()).toEqual(stood);

  const second = typeof check.second === 'function' ? await check.second() : check.second;
  const held = await heldCommand(second.by, second.command, second.input);
  const met = await meets(held, () => toldOf(press(told.now as F)));
  expect(met).toMatchObject({ waited: true, refused: undefined });
  await check.ready?.();
  return { seen, told, answer: await press(met.other?.now as F) };
}
