import { describe, expect, it } from 'vitest';
import { reply } from '../../testing/inbox-items';
import { addPage, changeItems, refreshList, startList, withoutItems } from './inbox-list';

const [A, B, C, D] = [reply(1, 'Asha'), reply(2, 'Bina'), reply(3, 'Chetan'), reply(4, 'Divya')];
const ids = (list: { items: readonly { id: string }[] }) => list.items.map((i) => i.id);

describe('the inbox’s list', () => {
  const first = { items: [A, B], nextCursor: 'two' };
  const grown = addPage(startList(first, ':', undefined), { items: [B, C, D], nextCursor: null });

  it('takes another page at its end, each item once', () => {
    expect(ids(grown)).toEqual([A.id, B.id, C.id, D.id]);
    expect(grown.cursor).toBeNull();
  });

  it('after a new first page keeps what stood below it, and not what has gone from it', () => {
    const now = refreshList(grown, { items: [B], nextCursor: 'one' }, ':', undefined);
    expect(ids(now)).toEqual([B.id, C.id, D.id]);
    // What has gone can still be read while it is open.
    expect(now.known[A.id]).toBe(A);
  });

  it('is that page alone when it holds all, or with other filters', () => {
    expect(ids(refreshList(grown, { items: [A], nextCursor: null }, ':', undefined))).toEqual([
      A.id,
    ]);
    expect(ids(refreshList(grown, { items: [A], nextCursor: 'x' }, 'kind:', undefined))).toEqual([
      A.id,
    ]);
  });

  it('changes items in place, and is the same list when nothing changed', () => {
    expect(changeItems(grown, (items) => items)).toBe(grown);
    const changed = changeItems(grown, (items) =>
      items.map((i) => (i.id === C.id ? { ...i, visitEnded: true } : i)),
    );
    expect(changed.items.map((i) => i.visitEnded)).toEqual([false, false, true, false]);
  });

  it('loses what was answered', () => {
    expect(ids(withoutItems(grown, [B.id]))).toEqual([A.id, C.id, D.id]);
  });
});
