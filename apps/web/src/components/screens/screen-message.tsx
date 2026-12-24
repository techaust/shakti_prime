import type { ReactNode } from 'react';

/**
 * What stands in place of a whole screen that is not there or did not open: the kit's failed state
 * (`FailedState`), in the middle of the page, with the page's own heading and room for two buttons.
 * Plain markup, since Next.js puts the not-found and error screens in every page's first load.
 */
export function ScreenMessage({
  title,
  children,
  actions,
}: {
  title: ReactNode;
  /** What happened and what to do; read out where it takes the place of a screen (`alert`). */
  children: ReactNode;
  /** The useful step first. */
  actions: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 py-12 text-center">
      <div className="flex flex-col gap-1">
        <h1 className="text-h2">{title}</h1>
        {children}
      </div>
      {/* Large text on a small phone breaks the words of a button, never the page. */}
      <div className="flex max-w-full flex-wrap items-center justify-center gap-3 [&>*]:h-auto [&>*]:min-h-control [&>*]:max-w-full [&>*]:py-1 [&>*]:text-center [&>*]:whitespace-normal max-md:[&>*]:min-h-control-phone">
        {actions}
      </div>
    </div>
  );
}
