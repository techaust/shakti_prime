/** The part of a click this reads. */
export type LinkClick = Pick<
  MouseEvent,
  'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'
>;

/** The part of a link this reads: its address as the browser resolved it, and how it opens. */
export type ClickedLink = Pick<HTMLAnchorElement, 'href' | 'target' | 'download'>;

/**
 * Where a click on a link takes this tab inside the app, as a path; undefined when it stays on the
 * page (a jump within it, a new tab, a download) or leaves the app, where the browser asks by itself.
 */
export function leavesFor(click: LinkClick, link: ClickedLink, page: string): string | undefined {
  if (click.defaultPrevented || click.button !== 0) return undefined;
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return undefined;
  if ((link.target !== '' && link.target !== '_self') || link.download !== '') return undefined;
  const to = new URL(link.href, page);
  const from = new URL(page);
  if (to.origin !== from.origin) return undefined;
  if (to.pathname === from.pathname && to.search === from.search) return undefined;
  return `${to.pathname}${to.search}${to.hash}`;
}
