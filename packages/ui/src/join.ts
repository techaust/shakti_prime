/**
 * Joins the class names that are there. For a part whose looks no caller overrides, so that a
 * public page can draw it without the class-merging code of `cn()` (WEB-1).
 */
export function join(...classes: readonly (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

/**
 * For a link that stands in a part's words: on a phone it can be pressed 44 px high, and the line
 * around it grows by less, since the link reaches into the space above and below.
 */
export const roomForLinks =
  'max-md:[&_a]:-my-2.5 max-md:[&_a]:inline-flex max-md:[&_a]:min-h-control-phone max-md:[&_a]:items-center';

/**
 * For the buttons beside a part's words: on a phone with large text a button's name goes over two
 * lines instead of off the screen, and the button is as tall as it needs.
 */
export const roomForButtons =
  'max-md:[&>*]:h-auto max-md:[&>*]:min-h-control-phone max-md:[&>*]:max-w-full max-md:[&>*]:py-1.5 max-md:[&>*]:whitespace-normal';
