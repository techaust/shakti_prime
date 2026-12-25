// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../../testing/mount';
import { CountAgainButton } from './review-buttons';

const recountStockCount = vi.hoisted(() => vi.fn());
vi.mock('../../../actions/stock-counts', () => ({
  recountStockCount,
  getStockCountReview: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(unmount);

describe('Count again', () => {
  it('asks first, and sends the item back only on a yes', async () => {
    recountStockCount.mockResolvedValue({ ok: true, data: {} });
    await mount(<CountAgainButton binId="b" itemId="i" itemName="Pump 5 HP" binCode="A1" />);
    const words = en.inventory.counts.review;
    await click(button(words.recount));
    await settled();
    expect(recountStockCount).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role=dialog], [role=alertdialog]');
    expect(dialog?.textContent).toContain('Count Pump 5 HP again?');
    await click(button(words.recount, dialog ?? document));
    await settled();
    expect(recountStockCount).toHaveBeenCalledTimes(1);
    expect(recountStockCount.mock.calls[0]?.[0]).toMatchObject({ binId: 'b', itemId: 'i' });
  });
});
