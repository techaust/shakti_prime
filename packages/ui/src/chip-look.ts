// Apart from `RadioField`, so that a page with a filter alone does not download the choices too.

/** A choice drawn as a small box: a chip of `RadioField`, or a `FilterToggle`. */
export const chipClasses =
  'h-control max-md:min-h-control-phone relative inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-3 font-medium whitespace-nowrap max-md:h-auto max-md:py-1 max-md:whitespace-normal transition-colors duration-(--motion-fast) ease-out';

/** The box while it is not chosen, and once it is; the tick beside its words says so too. */
export const chipLook = (on: boolean) =>
  on
    ? 'border-accent bg-accent-soft text-accent-text'
    : 'border-border-strong bg-surface text-text-muted hover:text-text';
