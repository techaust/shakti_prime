/**
 * Joins the class names that are there. For a part whose looks no caller overrides, so that a
 * public page can draw it without the class-merging code of `cn()` (WEB-1).
 */
export function join(...classes: readonly (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

/**
 * For the buttons beside a part's words: on a phone with large text a button's name goes over two
 * lines instead of off the screen, and the button is as tall as it needs.
 */
export const roomForButtons =
  'max-md:[&>*]:h-auto max-md:[&>*]:min-h-control-phone max-md:[&>*]:max-w-full max-md:[&>*]:py-1.5 max-md:[&>*]:whitespace-normal';
