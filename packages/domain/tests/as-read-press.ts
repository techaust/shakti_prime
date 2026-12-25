import { AsReadChange, DomainError, type Principal } from '@shakti/contracts';
import { expect } from 'vitest';
import type { AnyCommand } from '../src/command/define-command';
import { executeQuery } from '../src/command/execute';
import { heldCommand } from './held-command';

// The tests of "what a person read is what happens" (AGENTS.md §5): a page read on one connection
// while another person's change stands open on a second, the change committed, then the press.

type Page<T> = Parameters<typeof executeQuery<T>>[2];

/** What `reader`'s page showed just before `change`, another person's, was committed. */
export async function readBefore<T>(
  reader: Principal,
  page: Page<T>,
  change: { by: Principal; command: AnyCommand; input: unknown },
): Promise<T> {
  const held = await heldCommand(change.by, change.command, change.input);
  let shown: T;
  try {
    shown = await executeQuery(reader, {}, page);
  } finally {
    await held.commit();
  }
  return shown;
}

async function refusalOf(pressed: Promise<unknown>): Promise<DomainError> {
  const error: unknown = await pressed.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) {
    throw new Error('the press was not refused', { cause: error });
  }
  return error;
}

/** What a press is told when its page is no longer true; fails when it was not refused for that. */
export async function toldOf(pressed: Promise<unknown>): Promise<AsReadChange> {
  const error = await refusalOf(pressed);
  expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
  return AsReadChange.parse(error.details?.asRead);
}

/** Holds a press of somebody who may not read its facts: refused, and told nothing of them. */
export async function expectUntold(pressed: Promise<unknown>): Promise<void> {
  const error = await refusalOf(pressed);
  expect(error).toMatchObject({ code: 'conflict', details: { reason: 'conflict' } });
  expect(error.details).not.toHaveProperty('asRead');
}
