import type { ReactNode, Ref } from 'react';

/** The one column of the pages that ask something: a heading, one sentence, the body. */
export function Column({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-108 flex-col gap-6 px-4 pt-6 pb-12 md:pt-16 md:pb-20">
      {children}
    </div>
  );
}

/**
 * The heading of a column with its sentence. A form that changes what it asks draws its own and
 * hands over a `headingRef`, so that the new heading takes the focus (`useHeadingFocus`).
 */
export function ColumnHeading({
  title,
  intro,
  headingRef,
}: {
  title: ReactNode;
  intro: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-h1 md:text-display tracking-[-0.01em] text-balance focus:outline-none"
      >
        {title}
      </h1>
      <p className="text-text-muted wrap-anywhere text-pretty">{intro}</p>
    </div>
  );
}
