// @vitest-environment jsdom
import type { OrderCancelEndsDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { orderCancelEnds } from '../../actions/orders';
import { visitCancelCheck } from '../../actions/schedule';
import { mount, unmount } from '../../testing/mount';
import { CancelEnds } from './cancel-ends';

vi.mock('../../actions/orders', () => ({ orderCancelEnds: vi.fn() }));
vi.mock('../../actions/schedule', () => ({ visitCancelCheck: vi.fn() }));

const order = {
  id: '01990000-0000-7000-8000-00000000f201',
  entityId: 1,
  opportunityId: '01990000-0000-7000-8000-00000000f202',
};
const NOTHING: OrderCancelEndsDto = {
  stock: { items: [], count: 0 },
  project: 'none',
  commission: false,
};
const project = {
  id: '01990000-0000-7000-8000-00000000f203',
  projectNo: 'SS/PRJ/7',
  becomes: 'cancelled' as const,
  visits: { count: 0, confirmed: 0, first: null },
};

/** What the question says of the order, line by line. */
async function said(
  ends: OrderCancelEndsDto | null,
  of: Parameters<typeof CancelEnds>[0]['order'] = order,
): Promise<string[]> {
  vi.mocked(orderCancelEnds).mockResolvedValue(
    ends === null ? { ok: false, error: 'internal' } : { ok: true, data: ends },
  );
  vi.mocked(visitCancelCheck).mockResolvedValue({ ok: true, data: { answer: 'no_chat' } });
  await mount(<CancelEnds order={of} />);
  return [...document.querySelectorAll('[role="status"] > span')].map((e) => e.textContent);
}

afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

describe('what ends with an order, before it is cancelled', () => {
  it('names the pump held, tomorrow’s visit and the customer to be called', async () => {
    const lines = await said({
      stock: { items: [{ name: 'Submersible pump 5 HP', unit: 'nos', qty: '1.000' }], count: 1 },
      project: {
        ...project,
        visits: { count: 1, confirmed: 1, first: '2026-12-02T04:30:00.000Z' },
      },
      commission: null,
    });
    expect(lines).toEqual([
      'Set aside for it, and free again: Submersible pump 5 HP (1).',
      'Project SS/PRJ/7 is cancelled with it.',
      'The visit on 02-12-2026 10:00 is cancelled. It is confirmed, and the people who go are told if they can sign in.',
      en.projects.customerTold.no_chat,
      en.orders.cancel.leadStays,
    ]);
  });

  it('says nothing of what the order has not', async () => {
    expect(await said(NOTHING)).toEqual([en.orders.cancel.leadStays]);
    await unmount();
    expect(await said(NOTHING, { ...order, opportunityId: null })).toEqual([]);
    expect(visitCancelCheck).not.toHaveBeenCalled();
  });

  it('counts the items it does not name, and the visits nobody has confirmed', async () => {
    const lines = await said({
      stock: { items: [{ name: 'Cable', unit: 'metre', qty: '2.500' }], count: 3 },
      project: {
        ...project,
        visits: { count: 2, confirmed: 0, first: '2026-12-02T04:30:00.000Z' },
      },
      commission: true,
    });
    expect(lines[0]).toBe('Set aside for it, and free again: Cable (2.5 metres), 2 more items.');
    expect(lines[2]).toBe(
      '2 visits are cancelled, the first on 02-12-2026 10:00. None is confirmed, so nobody is told.',
    );
    expect(lines[3]).toBe(en.orders.cancel.commission);
    expect(visitCancelCheck).not.toHaveBeenCalled();
  });

  it('says that a project stays, and what the reader cannot see', async () => {
    const kept = await said({ ...NOTHING, project: { ...project, becomes: 'kept' } });
    expect(kept[0]).toBe(
      'Work on project SS/PRJ/7 has begun, so the project stays. Its Project Manager is told to close it.',
    );
    await unmount();
    expect((await said({ stock: null, project: null, commission: null })).slice(0, 2)).toEqual([
      en.orders.cancel.stockUnseen,
      en.orders.cancel.projectUnseen,
    ]);
  });

  it('keeps the button in use in view when its words arrive above it', async () => {
    const seen = vi.spyOn(Element.prototype, 'scrollIntoView');
    const question = document.body.appendChild(document.createElement('div'));
    question.setAttribute('role', 'alertdialog');
    const keep = question.appendChild(document.createElement('button'));
    keep.focus();
    await said(NOTHING);
    expect(seen.mock.instances).toContain(keep);
    question.remove();
    seen.mockRestore();
  });

  it('says so when it cannot be read', async () => {
    expect(await said(null)).toEqual([en.orders.cancel.unread]);
  });
});
