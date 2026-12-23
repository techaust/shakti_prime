/**
 * Joins the class names that are there. For a part whose looks no caller overrides, so that a
 * public page can draw it without the class-merging code of `cn()` (WEB-1).
 */
export function join(...classes: readonly (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
