import type { ReactNode } from 'react';

/**
 * What stands in place of a whole screen that is not there or did not open: the kit's failed state
 * (`FailedState`), in the middle of the page, with the page's own heading and room for two buttons.
 * Plain markup with its look in `globals.css`, since Next.js puts three error screens, each with its
 * own copy of this, in every page's first load.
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
    <div data-screen-message>
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      <div>{actions}</div>
    </div>
  );
}
