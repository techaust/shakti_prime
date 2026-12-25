import type { ActionResult } from '../../actions/result';
import { settle } from '../screens/settle';
import { joined, type Page } from './use-more-rows';

/**
 * The pages after a first one drawn again, up to as many lines as there were: read once a person
 * has acted on a list they had read further, so its code comes then and not with the list.
 */
export async function readAgain<T extends { id: string }>(
  first: Page<T> & { wanted: number },
  read: (cursor: string) => Promise<ActionResult<Page<T>>>,
  reading: Readonly<{ stopped: boolean }>,
): Promise<Page<T>> {
  let page: Page<T> = first;
  while (!reading.stopped && page.cursor !== null && page.rows.length < first.wanted) {
    const at = page.cursor;
    const answer = await settle(() => read(at));
    // Not read: the first page alone is true, and Load more reads on from it.
    if (!answer.ok) return first;
    page = { rows: joined(page.rows, answer.data.rows), cursor: answer.data.cursor };
  }
  return page;
}
