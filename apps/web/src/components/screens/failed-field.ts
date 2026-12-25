import type { CommandFailure } from './use-command';

/** The field of a form a failure is about, by the name the form gives it; undefined for none. */
export function failedField(
  failure: CommandFailure | undefined,
  fields: readonly string[],
): string | undefined {
  const field = failure?.field;
  return field === undefined
    ? undefined
    : fields.find((name) => field === name || field.startsWith(`${name}.`));
}
