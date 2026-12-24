export type ButtonVariant = 'primary' | 'secondary' | 'link';
/** `large` is 44 px on every screen, for the one box or button a public page is about. */
export type ButtonSize = 'default' | 'large';

const COLOURS = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover px-4 forced-colors:border',
  secondary: 'bg-surface text-text border-border-strong hover:bg-surface-3 border px-4',
  link: 'text-accent-text self-start px-0 underline-offset-4 hover:underline',
} as const satisfies Record<ButtonVariant, string>;

/**
 * The look of the public button (docs/08-design-system.md §6), for `form-button.tsx` and for a
 * link drawn as one. Kept apart from the button, which runs in the browser, so that a page the
 * server draws can use it. Controls are 36 px on desktop and 44 px on phones; a text-style button
 * keeps the same touch target.
 */
export function buttonLook(variant: ButtonVariant, size: ButtonSize = 'default'): string {
  const height =
    variant === 'link'
      ? 'min-h-9 max-md:min-h-11'
      : size === 'large'
        ? 'min-h-control-phone'
        : 'h-9 max-md:h-11';
  return `rounded-md font-medium ${COLOURS[variant]} ${height}`;
}
