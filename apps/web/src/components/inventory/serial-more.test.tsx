// @vitest-environment jsdom
import type * as Kit from '@shakti/ui';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, press, settled, unmount } from '../../testing/mount';
import { SerialMore } from './serial-more';

// The forms of a serial's page are fetched when they are chosen under More, and give the keyboard
// back to it: the item that opened them is gone with its menu.

vi.mock('../../actions/dispatch-gates', () => ({ setSerialDcrCertificate: vi.fn() }));
vi.mock('../../actions/labels', () => ({ printLabels: vi.fn(), reprintLabels: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const said = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
const signal = vi.hoisted(() => ({ until: Promise.resolve() }));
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

const more = () => {
  const label = en.inventory.serial.more.replace('{serial}', 'SP-001');
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error('no More');
  return found;
};
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
const opened = () =>
  vi.waitFor(async () => {
    await settled();
    expect(dialog()).not.toBeNull();
  });
/** Opens the menu and chooses one of its items. */
async function choose(label: string): Promise<void> {
  more().focus();
  await click(more());
  await settled();
  // Once the menu is here, its own button opens it, by the keyboard as by the pointer.
  if (document.querySelector('[role=menuitem]') === null) await press('Enter');
  const item = await vi.waitFor(async () => {
    await settled();
    const found = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find(
      (one) => one.textContent === label,
    );
    if (found === undefined) throw new Error(`no "${label}" in the menu`);
    return found;
  });
  await click(item);
  await settled();
}

// The forms' files are read once here, so that no case waits for the test's own machine.
beforeAll(async () => {
  await Promise.all([import('./labels-dialog'), import('./serial-dcr')]);
});
beforeEach(async () => {
  signal.until = Promise.resolve();
  await mount(
    <>
      <SerialMore
        entityId={1}
        serialId="01990000-0000-7000-8000-0000000000d1"
        serialNo="SP-001"
        canPrint
        certificate={{ current: null }}
      />
      <button type="button">Another</button>
    </>,
  );
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe.each([
  ['its label', en.inventory.labels.firstLabel],
  ['its certificate number', en.inventory.serial.dcrRecord],
])('the form for %s', (_name, item) => {
  it('opens, and gives the keyboard back to More when it is closed', async () => {
    await choose(item);
    await opened();
    expect(dialog()?.contains(document.activeElement)).toBe(true);
    await press('Escape');
    await settled();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(more());
  });

  it('opens however late it comes, but not for someone who has gone elsewhere', async () => {
    let arrive: () => void = () => undefined;
    signal.until = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    await choose(item);
    expect(dialog()).toBeNull();
    button('Another').focus();
    await acted(arrive);
    await settled();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Another'));
    await choose(item);
    await opened();
  });

  it('says so when it cannot be fetched, and opens on the next press', async () => {
    signal.until = Promise.reject(new Error('no signal'));
    signal.until.catch(() => undefined);
    await choose(item);
    expect(said.error).toHaveBeenCalledWith(en.common.openFailed);
    expect(dialog()).toBeNull();
    signal.until = Promise.resolve();
    await choose(item);
    await opened();
  });
});
