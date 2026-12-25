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
    if (at.top < box.top) list.scrollTop -= box.top - at.top;
    else if (at.bottom > box.bottom) list.scrollTop += at.bottom - box.bottom;
  }, [id]);
}
