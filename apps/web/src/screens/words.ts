// Small helpers for words from a record, apart from the Activity log's tables (`audit.ts`), so a
// screen that needs only one of these loads none of the tables.

/**
 * `textVersion` → `Text version`, `sign_in` → `Sign in`. Only the fallback for a key or a code no
 * catalogue names yet: every field the commands record has its own label under
 * `activity.fields`.
 */
export function wordsOf(key: string): string {
  const words = key
    .replaceAll(/[_-]+/g, ' ')
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Whether `value` is one of `list`, narrowing it for a typed catalogue key. */
export function oneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}
