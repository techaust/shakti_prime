// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, press, settled, unmount } from '../../testing/mount';
import { RaiseClaimButton } from '../inventory/raise-claim-button';
// Read before the cases, so that none waits for the test's own machine to read them.
import '../inventory/raise-claim-dialog';
import { LeftoverMore } from './leftover-more';
import { LeftoverStock } from './leftover-stock';
import './use-leftovers-dialog';
import './write-off-question';

// The questions of leftovers and of a new claim are fetched when they are asked for, about the
// thing whose button was pressed, and give the keyboard back to that button.

vi.mock('../../actions/returns', () => ({
  reuseSurplus: vi.fn(),
  scrapSurplus: vi.fn(),
  unholdSurplus: vi.fn(),
}));
vi.mock('../../actions/warranty', () => ({ raiseWarrantyClaim: vi.fn() }));
vi.mock('../../actions/return-work', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/inventory/surplus',
}));
Element.prototype.scrollIntoView = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const dialog = () => document.querySelector<HTMLElement>('[role=dialog], [role=alertdialog]');
const opened = () =>
  vi.waitFor(async () => {
    await settled();
    expect(dialog()).not.toBeNull();
  });
const labelled = (label: string) => {
  const found = document.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error(`no button "${label}"`);
  return found;
};
/** Presses a button that opens a question, and puts the question away again. */
async function asksAndGivesBack(opener: HTMLElement, words: string): Promise<void> {
  opener.focus();
  await click(opener);
  await opened();
  expect(dialog()?.textContent).toContain(words);
  await press('Escape');
  await settled();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(opener);
}

afterEach(async () => {
  await settled();
  await unmount();
});

describe('a question that is fetched when it is asked for', () => {
  it('asks how much of the line’s own leftovers to use', async () => {
    const lots = (id: string) => [{ lotId: id, qty: '4.000', serialNo: null }];
    await mount(
      <LeftoverStock
        entityId={1}
        dispatchId="d9"
        lines={[
          { id: 'l1', itemId: 'i1', itemName: 'Pipe 2 inch', open: 6 },
          { id: 'l2', itemId: 'i2', itemName: 'Cable 4 mm', open: 3 },
        ]}
        suggestions={{
          items: ['i1', 'i2'].map((itemId) => ({
            itemId,
            hubId: 'h1',
            hubName: 'Jaipur godown',
            qty: '4.000',
            lots: lots(`x-${itemId}`),
          })),
          held: [],
          dispatchHubId: 'h1',
        }}
        canUse
      />,
    );
    await asksAndGivesBack(labelled('Use leftover stock for Cable 4 mm'), '3 still to pick');
    await asksAndGivesBack(labelled('Use leftover stock for Pipe 2 inch'), '6 still to pick');
  });

  it('starts a claim', async () => {
    await mount(
      <RaiseClaimButton entityId={1} on={{ kind: 'serial', serialId: 's1', serialNo: 'PC-1' }} />,
    );
    await asksAndGivesBack(button(en.warranty.raise), 'PC-1');
  });

  it('writes a leftover off, from its menu', async () => {
    await mount(
      <LeftoverMore
        lot={{ id: 'x1', entityId: 1, itemName: 'Pipe 2 inch', qty: '4.000', single: false }}
        canWriteOff
        source={undefined}
      />,
    );
    const more = labelled(en.returns.leftoverList.moreOf.replace('{item}', 'Pipe 2 inch'));
    more.focus();
    await click(more);
    await settled();
    if (document.querySelector('[role=menuitem]') === null) await press('Enter');
    const item = await vi.waitFor(async () => {
      await settled();
      const found = document.querySelector<HTMLElement>('[role=menuitem]');
      if (found === null) throw new Error('no menu');
      return found;
    });
    await click(item);
    await opened();
    expect(dialog()?.textContent).toContain('Write off this Pipe 2 inch?');
  });
});
