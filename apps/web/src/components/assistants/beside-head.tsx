import type { ReactNode } from 'react';

/**
 * The head of an item that stands beside its list (docs/08-design-system.md §5 and §6): its name,
 * what is good to know under it, and its buttons, the main one last. On a phone, where the item
 * has the page to itself, the buttons stand in a bar above the shell's own, in reach of the thumb,
 * as a page's do. The Agent Inbox and the Playbook use it.
 */
export function BesideHead({
  title,
  under,
  actions,
}: {
  title: ReactNode;
  under?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <h2 className="text-h2 break-words">{title}</h2>
        {under}
      </div>
      {actions === undefined ? null : (
        <div
          data-action-bar
          className="foot-bar:bg-surface foot-bar:border-border foot-bar:bottom-phone-bar flex min-w-0 flex-wrap items-center gap-2 foot-bar:fixed foot-bar:inset-x-0 foot-bar:z-20 foot-bar:flex-nowrap foot-bar:items-stretch foot-bar:border-t foot-bar:px-4 foot-bar:py-2.5 foot-bar:[&>*]:h-auto foot-bar:[&>*]:min-h-control-phone foot-bar:[&>*]:min-w-0 foot-bar:[&>*:not([aria-haspopup])]:flex-1 foot-bar:[&>[aria-haspopup]]:w-12 foot-bar:[&>*]:px-2 foot-bar:[&>*]:py-1 foot-bar:[&>*]:text-center foot-bar:[&>*]:whitespace-normal"
        >
          {actions}
        </div>
      )}
    </div>
  );
}

/** Room under the item, so its last line ends above the bar of buttons on a phone. */
export const roomForBar = 'foot-bar:pb-18';
