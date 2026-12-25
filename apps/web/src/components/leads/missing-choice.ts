import type { CommandFailure } from '../screens/use-command';

/**
 * The refusal of a form whose list nobody chose from, in that list's own words ("Choose the kind of
 * site."): the general sentence speaks of details that may be wrong. `needed` has the sentence of
 * each list, by the field the answer names; a list offers nothing that could be wrong in another way.
 */
export function withMissingChoice(
  failure: CommandFailure | undefined,
  needed: Readonly<Record<string, string>>,
): CommandFailure | undefined {
  if (failure?.error !== 'validation_failed' || failure.field === undefined) return failure;
  const sentence = Object.hasOwn(needed, failure.field) ? needed[failure.field] : undefined;
  return sentence === undefined ? failure : { ...failure, sentence };
}
