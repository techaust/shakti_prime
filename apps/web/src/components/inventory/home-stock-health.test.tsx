// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mount, settled, unmount } from '../../testing/mount';
import { HomeStockHealth } from './home-stock-health';

// Stock health is read after the page, and the code of its lines comes beside the figures.

const readInventoryHome = vi.hoisted(() => vi.fn());
vi.mock('../../actions/inventory-reports', () => ({ readInventoryHome }));

const show = async () => {
  await mount(
    <HomeStockHealth
      entityId={2}
      figures={['noMovement', 'inQuarantine']}
      labels={{ noMovement: 'No movement', inQuarantine: 'Held in quarantine' }}
      hrefs={{ noMovement: '/inventory/stock', inQuarantine: '/inventory/reports' }}
      loading="Loading"
      hiddenByCount="Hidden"
      title="Stock health"
      zero={['1 figure is at zero']}
    />,
  );
};
const said = () => document.body.textContent;

afterEach(async () => {
  await unmount();
  readInventoryHome.mockReset();
});

describe('stock health on the overview', () => {
  it('waits in its place, then shows each figure with its list, those of zero folded', async () => {
    let answer: (value: unknown) => void = () => undefined;
    readInventoryHome.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await show();
    expect(document.querySelector('[role=status]')?.getAttribute('aria-label')).toBe('Loading');
    answer({
      ok: true,
      data: { entityId: 2, figures: { noMovement: 3, inQuarantine: 0 }, hiddenByCount: false },
    });
    await vi.waitFor(async () => {
      await settled();
      expect(document.querySelector('ul[aria-label="Stock health"]')?.textContent).toBe(
        '3No movement',
      );
    });
    expect(document.querySelector('details')?.textContent).toContain('1 figure is at zero');
  });

  it('says so where the figures cannot be read', async () => {
    readInventoryHome.mockRejectedValue(new TypeError('Failed to fetch'));
    await show();
    await settled();
    expect(said()).toBe(en.errors.connection_lost);
  });
});
