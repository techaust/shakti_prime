/** The part of a click this reads. */
export type LinkClick = Pick<
  MouseEvent,
  'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'
>;

/** The part of a link this reads: its address as the browser resolved it, and how it opens. */
export type ClickedLink = Pick<
  HTMLAnchorElement,
  'origin' | 'pathname' | 'search' | 'hash' | 'target'
> & { hasAttribute: (name: string) => boolean };

/**
 * Where a click on a link takes this tab inside the app, as a path; undefined when it stays on the
 * page (a jump within it, a new tab, a download) or leaves the app, where the browser asks by itself.
 */
export function leavesFor(
  click: LinkClick,
  link: ClickedLink,
  page: Pick<Location, 'origin' | 'pathname' | 'search'>,
): string | undefined {
  const { pathname, search } = link;
  return click.defaultPrevented ||
    click.button !== 0 ||
    click.metaKey ||
    click.ctrlKey ||
    click.shiftKey ||
    click.altKey ||
    (link.target !== '' && link.target !== '_self') ||
    link.hasAttribute('download') ||
    link.origin !== page.origin ||
    (pathname === page.pathname && search === page.search)
    ? undefined
    : pathname + search + link.hash;
}
