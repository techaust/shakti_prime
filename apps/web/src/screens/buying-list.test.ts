import {
  PURCHASE_ORDER_STATES,
  PURCHASE_WORK_ADDRESSES,
  PURCHASE_WORK_KINDS_OF,
} from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../actions/result';
import {
  addressId,
  ATTENTION_KINDS,
  buyingAddress,
  countOnTab,
  MOST_STEPS,
  PURCHASE_TABS,
  purchaseListAsk,
  purchaseListInstead,
  readSteps,
  stepsAsked,
} from './buying-list';

const ID = '01990000-0000-7000-8000-00000000d001';

describe('an address of the lists of buying', () => {
  it('holds only what was said', () => {
    expect(
      buyingAddress('/procurement/orders', { company: 2, view: 'due', q: '', hub: undefined }),
    ).toBe('/procurement/orders?company=2&view=due');
    expect(buyingAddress('/procurement/orders', {})).toBe('/procurement/orders');
  });

  it('takes a record by its id and nothing else', () => {
    expect(addressId(ID)).toBe(ID);
    expect(addressId('all')).toBeUndefined();
    expect(addressId([ID])).toBeUndefined();
    expect(addressId(undefined)).toBeUndefined();
  });

  it('asks for a list of one step, unless it says more, up to the longest', () => {
    expect(stepsAsked(undefined)).toBe(1);
    expect(stepsAsked('3')).toBe(3);
    expect(stepsAsked('400')).toBe(MOST_STEPS);
    for (const wrong of ['0', '-1', '1.5', 'many']) expect(stepsAsked(wrong)).toBe(1);
  });
});

describe('the number on a tab', () => {
  it('is the count, 99+ past the most that is counted, and absent while it is not known', () => {
    expect(countOnTab(0)).toBe('0');
    expect(countOnTab(99)).toBe('99');
    expect(countOnTab(100)).toBe('99+');
    expect(countOnTab(undefined)).toBeUndefined();
  });
});

describe('what the address of Purchase orders asks for', () => {
  it('has the contract’s tabs and kinds', () => {
    for (const [view, asks] of Object.entries(PURCHASE_WORK_ADDRESSES)) {
      expect(purchaseListAsk(purchaseListInstead({ view }) ?? { view }), view).toEqual(asks);
    }
    for (const view of PURCHASE_TABS) expect(PURCHASE_WORK_ADDRESSES).toHaveProperty(view);
    for (const kind of ATTENTION_KINDS) {
      expect(PURCHASE_WORK_KINDS_OF.attention).toContain(kind);
      expect(purchaseListAsk({ view: 'attention', only: kind })).toEqual({
        view: 'attention',
        only: kind,
      });
    }
  });

  it('names no tab without one, so that the list opens on the person’s own work', () => {
    expect(purchaseListAsk({})).toEqual({});
    expect(purchaseListAsk({ view: 'everything', only: 'late' })).toEqual({});
  });

  it('takes the late ones of Due in, the cancelled ones of Received, and no kind of another tab', () => {
    expect(purchaseListAsk({ view: 'due', only: 'late' })).toEqual({ view: 'due', only: 'late' });
    expect(purchaseListAsk({ view: 'due', only: 'approve' })).toEqual({ view: 'due' });
    expect(purchaseListAsk({ view: 'received', cancelled: '1' })).toEqual({
      view: 'received',
      only: 'cancelled',
    });
    expect(purchaseListAsk({ view: 'attention', cancelled: '1' })).toEqual({ view: 'attention' });
  });

  it('knows Home’s short addresses and every state the list had a page for', () => {
    expect(purchaseListInstead({ view: 'approve' })).toEqual({
      view: 'attention',
      only: 'approve',
    });
    expect(purchaseListInstead({ view: 'late' })).toEqual({ view: 'attention', only: 'late' });
    expect(purchaseListInstead({ view: 'due' })).toBeUndefined();
    for (const state of PURCHASE_ORDER_STATES) {
      const instead = purchaseListInstead({ state });
      expect(instead, state).toBeDefined();
      expect(purchaseListAsk(instead ?? {}).view, state).toBe(instead?.view);
    }
    expect(purchaseListInstead({ state: 'lost' })).toBeUndefined();
    expect(purchaseListInstead({ state: 'toString' })).toBeUndefined();
  });
});

describe('a list of several steps', () => {
  interface Page {
    items: number[];
    nextCursor: string | null;
  }
  const paged =
    (total: number) =>
    ({ limit, cursor }: { limit: number; cursor?: string }): Promise<ActionResult<Page>> => {
      const from = Number(cursor ?? 0);
      const items = Array.from({ length: Math.min(limit, total - from) }, (_, i) => from + i);
      const to = from + items.length;
      return Promise.resolve({
        ok: true,
        data: { items, nextCursor: to < total ? String(to) : null },
      } as ActionResult<Page>);
    };

  it('reads on until it has the steps asked for, in order', async () => {
    const read = vi.fn(paged(230));
    const answer = await readSteps(3, read);
    expect(answer.ok && answer.data.items).toEqual(Array.from({ length: 150 }, (_, i) => i));
    expect(answer.ok && answer.data.nextCursor).toBe('150');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('stops where the list ends', async () => {
    const answer = await readSteps(4, paged(120));
    expect(answer.ok && answer.data.items).toHaveLength(120);
    expect(answer.ok && answer.data.nextCursor).toBeNull();
  });

  it('is refused as a whole when one of its reads is', async () => {
    const refused = { ok: false, error: 'internal' } as ActionResult<Page>;
    const read = vi.fn(paged(230)).mockResolvedValueOnce(await paged(230)({ limit: 100 }));
    read.mockResolvedValueOnce(refused);
    expect(await readSteps(3, read)).toBe(refused);
  });
});
