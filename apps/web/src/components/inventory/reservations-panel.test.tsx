// @vitest-environment jsdom
import type { ReservationListDto, ReservationRowDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { ReservationsPanel } from './reservations-panel';

vi.mock('../../actions/reservations', () => ({
  extendReservation: vi.fn(),
  listReservations: vi.fn(),
  moveReservation: vi.fn(),
  releaseReservation: vi.fn(),
}));

const words = en.holds.reservations;
const ID = '01990000-0000-7000-8000-0000000000d1';
const row: ReservationRowDto = {
  id: ID,
  entityId: 1,
  orderId: ID,
  soNo: 'SS/SO/2026-27/0001',
  linePosition: 1,
  itemId: ID,
  sku: 'SKU-1',
  itemName: 'Submersible pump',
  hubId: ID,
  hubCode: 'JPR',
  hubName: 'Jaipur',
  binCode: 'A1',
  qty: '2.000',
  expiresAt: '2026-12-30T06:30:00.000Z',
  extended: false,
  endsSoon: false,
};
const WHO = 'Submersible pump, Jaipur, bin A1';
const more = words.holdMore.replace('{who}', WHO);
const extend = words.extendFor.replace('{who}', WHO);

type Rights = Pick<Parameters<typeof ReservationsPanel>[0], 'extendAuthority' | 'canAdjust'>;
const BOTH: Rights = { extendAuthority: 'stock', canAdjust: true };

async function panel(over: Partial<ReservationRowDto> = {}, rights: Rights = BOTH) {
  const initial: ReservationListDto = { items: [{ ...row, ...over }], more: false };
  await mount(
    <ReservationsPanel
      entityId={1}
      orderId={ID}
      initial={initial}
      hubs={[]}
      today="2026-12-25"
      {...rights}
    />,
  );
}
/** In the table: the same rows stand once more in their form for a phone. */
const named = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('table button')].filter(
    (b) => b.getAttribute('aria-label') === name,
  );
function theOne(name: string): HTMLElement {
  const [found, ...others] = named(name);
  if (found === undefined || others.length > 0) throw new Error(`not one button "${name}"`);
  return found;
}
const items = () => [...document.querySelectorAll('[role=menuitem]')].map((i) => i.textContent);

afterEach(unmount);

describe('the stock held for an order, on its page', () => {
  it('says each item with its line, its place and the day it is held until', async () => {
    await panel();
    const text = document.body.textContent;
    expect(text).toContain(words.heading);
    expect(text).toContain('SKU-1 · Line 1');
    expect(text).toContain('Jaipur, bin A1');
    expect(text).toContain('30-12-2026');
    expect(text).not.toContain('Ends in');
  });

  it('keeps Extend in the menu until the hold is about to end, then on the row', async () => {
    await panel();
    expect(named(extend)).toHaveLength(0);
    await click(theOne(more));
    await settled();
    expect(items()).toEqual([words.extendHold, words.moveHold, words.releaseHold]);
    await unmount();

    await panel({ endsSoon: true });
    expect(document.body.textContent).toContain('Ends in 5 days');
    expect(named(extend)).toHaveLength(1);
    await click(theOne(more));
    await settled();
    expect(items()).toEqual([words.moveHold, words.releaseHold]);
  });

  it('offers no second Extend, and nothing to who may do nothing', async () => {
    await panel({ extended: true, endsSoon: true });
    expect(document.body.textContent).toContain(words.extended);
    expect(named(extend)).toHaveLength(0);
    await unmount();
    await panel({ endsSoon: true }, { extendAuthority: null, canAdjust: false });
    expect(document.querySelectorAll('button')).toHaveLength(0);
  });

  it('opens the form of the change and gives the focus back to the button pressed', async () => {
    await panel({ endsSoon: true });
    const pressed = theOne(extend);
    await click(pressed);
    await settled();
    const form = document.querySelector('[role=dialog]');
    expect(form?.textContent).toContain(words.extendTitle);
    await click(button(en.common.notNow));
    await settled();
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(pressed);
  });
});
