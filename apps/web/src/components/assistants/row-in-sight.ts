import { useEffect } from 'react';

/**
 * Brings the row of the open item into sight within a `ListBeside`, when the address, a key or the
 * answer before it opened one that stands further down the list. Only the list moves, not the page.
 */
export function useRowInSight(id: string | undefined): void {
  useEffect(() => {
    const row = document.querySelector(`[data-beside-row="${id ?? ''}"]`);
    const list = row?.closest('section[tabindex="-1"]');
    if (row == null || list == null) return;
    const [at, box] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
    // The list's box may end under the edge of the window, where nobody sees its last rows.
    const foot = Math.min(box.bottom, window.innerHeight);
    if (at.top < box.top) list.scrollTop -= box.top - at.top;
    else if (at.bottom > foot) list.scrollTop += at.bottom - foot;
  }, [id]);
}
