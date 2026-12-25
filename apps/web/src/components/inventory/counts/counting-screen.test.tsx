// @vitest-environment jsdom
import type { StockCountSheetDto } from '@shakti/contracts';
import type * as Kit from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import {
  acted,
  boxOf,
  button,
  click,
  heldAction,
  mount,
  mountAfterWhole,
  settled,
  typeIn,
  unmount,
} from '../../../testing/mount';
import { CountingScreen } from './counting-screen';
import type { Row } from './use-save-count';

// What a counter types is what is saved (docs/runs/phase7/vs-stock.md, the review of 24-12-2026):
// a part of a piece is refused, a serial number nobody knows is named, and a count that takes the
// place of another person's says so, with no figure.

const actions = vi.hoisted(() => ({ recordStockCount: vi.fn(), submitStockCount: vi.fn() }));
vi.mock('../../../actions/stock-counts', () => actions);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/inventory/counts/x',
}));
vi.mock('./count-tasks', () => ({ CountFailure: () => null }));
vi.mock('./load-serial-count', () => ({
  loadSerialCount: async () => {
    // A file that has come once is there for good.
    if (!signal.serialsHere) await signal.until;
    signal.serialsHere = true;
    return import('./serial-count');
  },
}));
vi.mock('./count-more', () => ({ CountMore: () => null }));
const said = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
/** How the forms fetched on a press arrive: at once, when the test says so, or never. */
const signal = vi.hoisted(() => ({ until: Promise.resolve(), serialsHere: false }));
vi.mock('@shakti/ui', async (original) => {
  const kit = await original<typeof Kit>();
  return {
    ...kit,
    toast: said,
    useDeferredPart: <T,>(load: () => Promise<T>) =>
      kit.useDeferredPart(async () => {
        await signal.until;
        return load();
      }),
  };
});
const listItems = vi.hoisted(() => vi.fn());
vi.mock('../../../actions/catalogue', () => ({ listItems }));

const words = en.inventory.counts.sheet;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const row = (facts: Partial<Row>): Row => ({
  binId: id(2),
  binCode: 'A1',
  itemId: id(3),
  sku: 'PUMP-5',
  itemName: 'Pump 5 HP',
  unit: 'nos',
  isSerialTracked: false,
  serialPattern: null,
  state: 'to_count',
  countedQty: null,
  serialNos: null,
  ...facts,
});
const sheet = (...rows: Row[]): StockCountSheetDto => ({
  count: {
    id: id(1),
    entityId: 1,
    hubId: id(4),
    hubCode: 'JAI',
    hubName: 'Jaipur',
    scope: 'hub',
    binIds: null,
    itemIds: null,
    state: 'counting',
    startedAt: '2026-12-24T04:00:00.000Z',
    startedBy: id(5),
    startedByName: 'Sunita',
    submittedAt: null,
    postedAt: null,
    postNote: null,
    cancelledAt: null,
    cancelReason: null,
  },
  rows,
  bins: [{ id: id(2), code: 'A1' }],
  progress: { itemsInBins: rows.length, toCount: rows.length, recountOpen: 0 },
});
const screen = (count: StockCountSheetDto) => (
  <CountingScreen
    sheet={count}
    binChoices={[]}
    shownBin={null}
    allBins
    bins={count.bins}
    canReview={false}
  />
);
const show = (...rows: Row[]) => mount(screen(sheet(...rows)));

let record: ReturnType<typeof heldAction>;
beforeEach(() => {
  signal.until = Promise.resolve();
  signal.serialsHere = false;
  record = heldAction();
  actions.recordStockCount.mockImplementation(record.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const save = () => click(button(words.save));
/** The box for a serial number, once its form has come and Save waits for nothing. */
const serialBox = (saves: string) =>
  vi.waitFor(async () => {
    await settled();
    expect(button(saves).getAttribute('aria-busy')).toBeNull();
    return boxOf('count-serial');
  });
const problem = () => document.getElementById('count-qty-error')?.textContent ?? '';

describe('how much is here', () => {
  it('refuses a part of a piece in words, and leaves it as it was typed', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7.5');
    await save();
    expect(problem()).toBe(en.errors.stock_qty_whole);
    expect(boxOf('count-qty').value).toBe('7.5');
    expect(record.action).not.toHaveBeenCalled();
    await typeIn(boxOf('count-qty'), '7');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '7' });
  });

  it('takes a part of a metre', async () => {
    await show(row({ unit: 'metre' }));
    await typeIn(boxOf('count-qty'), '7.5');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '7.5' });
  });

  it('asks for a point where a comma was typed for one, and takes the commas of thousands', async () => {
    await show(row({ unit: 'metre' }));
    await typeIn(boxOf('count-qty'), '1,5');
    await save();
    expect(problem()).toBe('Write 1.5, with a point.');
    expect(record.action).not.toHaveBeenCalled();
    await typeIn(boxOf('count-qty'), '1,250.5');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '1250.5' });
  });

  it('says that another person had counted it, with no figure', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    await save();
    await record.answer(0, { ok: true, data: { replacedAnother: true } });
    expect(said.success).toHaveBeenCalledTimes(1);
    expect(said.success).toHaveBeenCalledWith(
      'Pump 5 HP is saved. Another person had counted it before, and your count stands now.',
    );
  });

  it('says only that it is saved when nobody else had counted it', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    await save();
    await record.answer(0, { ok: true, data: { replacedAnother: false } });
    expect(said.success).toHaveBeenCalledWith('Pump 5 HP is saved.');
  });
});

describe('the serial numbers in the bin', () => {
  it('names the one the records do not know', async () => {
    await show(row({ isSerialTracked: true }));
    await serialBox(words.save);
    for (const code of ['SN-1', 'SN-X', 'SN-3']) {
      await typeIn(boxOf('count-serial'), code);
      await click(button(en.inventory.shelf.add));
      await settled();
    }
    await save();
    await record.answer(0, { ok: false, error: 'stock_count_serial_unknown', serialNo: 'SN-X' });
    await settled();
    const alerts = [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
    expect(alerts).toEqual([`SN-X: ${en.errors.stock_count_serial_unknown}`]);
  });
});

/** Holds the signal until `back` is called, or loses it for good. */
function heldSignal() {
  let back: () => void = () => undefined;
  signal.until = new Promise<void>((resolve) => {
    back = resolve;
  });
  return { back: () => acted(back) };
}
const noSignal = () => {
  signal.until = Promise.reject(new Error('offline'));
  signal.until.catch(() => undefined);
};
const dialog = () => document.querySelector('[role=dialog], [role=alertdialog]');

describe('an item found where none was listed, whose dialog is fetched on the press', () => {
  const add = () => button(words.addUnlisted);

  it('waits at its button while it is on its way, and leaves what is typed', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    const late = heldSignal();
    await click(add());
    expect(add().getAttribute('aria-busy')).toBe('true');
    expect(boxOf('count-qty').value).toBe('7');
    expect(dialog()).toBeNull();
    await late.back();
    await vi.waitFor(async () => {
      await settled();
      expect(dialog()?.textContent).toContain(words.foundIntro);
    });
    await click(button(en.common.notNow, dialog() ?? document));
    await settled();
    expect(boxOf('count-qty').value).toBe('7');
  });

  it('stays shut when it arrives after the counter went back to the box', async () => {
    await show(row({}));
    const late = heldSignal();
    await click(add());
    await typeIn(boxOf('count-qty'), '7');
    await late.back();
    await settled();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(boxOf('count-qty'));
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '7' });
  });

  it('says so with no signal, keeps the page and the keyboard’s place, and opens on the next press', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    noSignal();
    await click(add());
    await settled();
    expect(said.error).toHaveBeenCalledWith(en.common.openFailed);
    expect(boxOf('count-qty').value).toBe('7');
    expect(document.activeElement).toBe(add());
    expect(add().getAttribute('aria-busy')).toBeNull();
    signal.until = Promise.resolve();
    await click(add());
    await vi.waitFor(async () => {
      await settled();
      expect(dialog()?.textContent).toContain(words.foundIntro);
    });
  });
});

describe('the question before a count is sent, fetched once all is counted', () => {
  const done = () => ({
    ...sheet(row({ state: 'counted', countedQty: '7.000' })),
    progress: { itemsInBins: 1, toCount: 0, recountOpen: 0 },
  });
  const send = () => button(words.submit);
  const asked = () =>
    vi.waitFor(async () => {
      await settled();
      expect(dialog()?.textContent).toContain(words.sendDetail);
    });

  it('opens when it arrives, the press not lost', async () => {
    await mount(screen(done()));
    const late = heldSignal();
    await click(send());
    expect(send().getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(send());
    await late.back();
    await asked();
    expect(actions.submitStockCount).not.toHaveBeenCalled();
  });

  it('says so with no signal, and opens on the next press', async () => {
    await mount(screen(done()));
    noSignal();
    await click(send());
    await settled();
    expect(said.error).toHaveBeenCalledWith(en.common.openFailed);
    expect(document.activeElement).toBe(send());
    signal.until = Promise.resolve();
    await click(send());
    await asked();
  });
});

describe('the scanning', () => {
  const pump = row({ isSerialTracked: true });
  const panel = row({
    itemId: id(9),
    itemName: 'Panel 550 W',
    sku: 'PV-550',
    isSerialTracked: true,
  });
  const line = (name: string) => {
    const found = [...document.querySelectorAll('button')].find((b) =>
      b.textContent.includes(name),
    );
    if (found === undefined) throw new Error(`no line for ${name}`);
    return found;
  };
  it('stands in the server’s page, and keeps a code typed before its file is here', async () => {
    let late = { back: () => Promise.resolve() };
    await mountAfterWhole(screen(sheet(pump)), () => {
      late = heldSignal();
      // The server had the file; the browser has yet to fetch it.
      signal.serialsHere = false;
      boxOf('count-serial').value = 'SN-1';
      boxOf('count-serial').focus();
    });
    const box = boxOf('count-serial');
    // Nothing would hear a press on Save yet, and its button says so.
    expect(button(words.save).getAttribute('aria-busy')).toBe('true');
    // The Enter of a handheld scanner does not send the person off the page.
    const enter = new Event('submit', { bubbles: true, cancelable: true });
    box.form?.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    await late.back();
    expect(await serialBox(words.save)).toBe(box);
    expect(box.value).toBe('SN-1');
    expect(document.activeElement).toBe(box);
    await click(button(en.inventory.shelf.add));
    await settled();
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ serialNos: ['SN-1'] });
  });

  it('is here before the item that needs it, so the signal may go meanwhile', async () => {
    await show(row({}), panel);
    await settled();
    await typeIn(boxOf('count-qty'), '7');
    await click(line('Panel 550 W'));
    await serialBox(words.saveNext);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('says so with no signal, and the page’s own button asks for it again', async () => {
    noSignal();
    await show(panel, row({}));
    const alert = () => document.querySelector('[role="alert"]')?.textContent;
    await vi.waitFor(async () => {
      await settled();
      expect(alert()).toBe(en.common.openFailed);
    });
    signal.until = Promise.resolve();
    await click(button(words.saveNext));
    await serialBox(words.saveNext);
    expect(alert()).toBeUndefined();
    expect(record.action).not.toHaveBeenCalled();
  });

  it('comes with the dialog for an item found on a sheet that has none', async () => {
    const item = {
      id: id(9),
      name: 'Panel 550 W',
      sku: 'PV-550',
      unit: 'nos',
      isSerialTracked: true,
      isActive: true,
    };
    listItems.mockResolvedValue({ ok: true, data: { items: [item], nextCursor: null } });
    await show(row({}));
    await click(button(words.addUnlisted));
    await vi.waitFor(async () => {
      await settled();
      boxOf('count-found-item');
    });
    // From here on the counter may be where there is no signal but for the search.
    noSignal();
    await typeIn(boxOf('count-found-item'), 'PV');
    await click(button(en.inventory.counts.findItem.search));
    await settled();
    const found = document.querySelector<HTMLElement>('[aria-label="Count Panel 550 W"]');
    if (found === null) throw new Error('the panel was not found');
    await click(found);
    expect((await serialBox(words.saveNext)).value).toBe('');
  });
});
