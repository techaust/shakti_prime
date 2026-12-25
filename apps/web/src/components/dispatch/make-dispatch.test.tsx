// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { MakeDispatch } from './make-dispatch';

const createDispatch = vi.hoisted(() => vi.fn());
vi.mock('../../actions/dispatch', () => ({ createDispatch }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(unmount);

describe('making a dispatch from its order', () => {
  it('says that a lost answer is lost and that trying again saves nothing twice', async () => {
    createDispatch.mockResolvedValue({ ok: false, error: 'connection_lost' });
    await mount(
      <MakeDispatch
        entityId={1}
        salesOrderId="01990000-0000-7000-8000-0000000000c1"
        hubs={[{ hubId: '01990000-0000-7000-8000-0000000000c2', hubName: 'Jaipur', lines: 1 }]}
      />,
    );
    await click(button(en.dispatch.order.makeDelivery));
    await settled();
    expect(document.querySelector('[role=alert]')?.textContent).toBe(en.errors.answer_lost);
  });
});
