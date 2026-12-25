/**
 * How many things wait, beside the corner of an icon in the top bar (docs/08-design-system.md §5):
 * the icon stays whole, and up to 99+ fits before the next one. The button's own name says it in
 * words. On a phone its size is in `globals.css`. `data-dynamic`: the count moves as things arrive,
 * so pictures leave it out (`snap.css`).
 */
export function CountBadge({ children, testId }: { children: string; testId?: string }) {
  return (
    // The place it stands in ends a little after the button: a count too wide for what is left there,
    // as with large text on a small phone, moves over the icon and never past the window's edge.
    <span
      aria-hidden
      className="pointer-events-none absolute -top-0.5 -right-5 left-0 flex before:w-5.5 before:min-w-0 max-md:top-0.5 max-md:before:w-[min(1.25rem,6.25vw)] max-md:-right-2"
    >
      <span
        data-count
        data-dynamic
        data-testid={testId}
        className="bg-accent text-accent-fg text-caption inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 leading-none font-semibold tabular-nums"
      >
        {children}
      </span>
    </span>
  );
}
