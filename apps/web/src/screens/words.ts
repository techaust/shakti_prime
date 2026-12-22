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
