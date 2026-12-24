import { buttonLook, type ButtonVariant } from '../button-look';

// The few looks the public pages share, as class names, so that a page the server draws and a form
// in the browser take the same ones.

/** The width of the top, the foot and the pages that are read. */
export const PAGE_WIDTH = 'mx-auto w-full max-w-detail px-4 md:px-6';

/** A link on a public page: one look everywhere, 44 px high on a phone. */
export const LINK =
  'text-accent-text inline-flex min-h-9 items-center rounded-sm font-medium underline-offset-4 hover:underline max-md:min-h-11';

/** A link inside a sentence: as high as its line, and underlined, so that its colour is not alone. */
export const LINK_IN_TEXT = 'text-accent-text rounded-sm font-medium underline underline-offset-4';

/** A link drawn as a large button. */
export function linkButton(variant: Exclude<ButtonVariant, 'link'>): string {
  return `inline-flex items-center justify-center text-center ${buttonLook(variant, 'large')}`;
}

/** The small print under a form or beside the foot's link. */
export const SMALL = 'text-text-muted text-body-dense text-pretty';

/** Small print set apart from the form above it by a line. */
export const SMALL_APART = `border-border border-t pt-4 ${SMALL}`;
