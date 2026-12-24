/**
 * How many things wait, beside the corner of an icon in the top bar (docs/08-design-system.md §5):
 * the icon stays whole, and up to 99+ fits before the next one. The button's own name says it in
 * words. On a phone its size is in `globals.css`. `data-dynamic`: the count moves as things arrive,
 * so pictures leave it out (`snap.css`).
 */
export function CountBadge({ children, testId }: { children: string; testId?: string }) {
  return (
    <span
      aria-hidden
      data-count
      data-dynamic
      data-testid={testId}
      className="bg-accent text-accent-fg text-caption absolute -top-0.5 left-5.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 leading-none font-semibold tabular-nums max-md:top-0.5"
    >
      {children}
    </span>
  );
}
