import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The stronger contrast (docs/08-design-system.md §2.1) before and after the person chooses: until
// then the switch shows what the device asks for and nothing is kept; from then on their choice is.

const profile = vi.hoisted(() => ({ refuse: false, saved: [] as string[] }));
vi.mock('../actions/profile', () => ({
  saveTheme: () => Promise.reject(new Error('not used')),
  saveContrast: ({ contrast }: { contrast: string }) => {
    if (profile.refuse) return Promise.resolve({ ok: false, error: 'internal', reference: 'R1' });
    profile.saved.push(contrast);
    return Promise.resolve({ ok: true, data: { contrast } });
  },
}));

const { mountHook } = await import('./screens/mount-hook');
const { useContrastChoice } = await import('./theme');

/** The device's own setting, as the browser answers a page that asks for it. */
class Device extends EventTarget {
  matches = false;
  asks(more: boolean) {
    this.matches = more;
    this.dispatchEvent(new Event('change'));
  }
}

let device: Device;
beforeEach(() => {
  Object.assign(profile, { refuse: false, saved: [] });
  device = new Device();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function openSwitch(saved: boolean | null | undefined, onPage?: string) {
  const dataset: { contrast?: string } = onPage === undefined ? {} : { contrast: onPage };
  const written: string[] = [];
  // The page as the browser draws it, before the switch reads it.
  const drawn = (choice: boolean | null | undefined) => {
    Object.assign(window, { matchMedia: () => device });
    Object.assign(window.location, { protocol: 'https:' });
    Object.assign(document, { documentElement: { dataset } });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      set: (text: string) => written.push(text),
    });
    return useContrastChoice(choice);
  };
  const part = await mountHook(
    (choice: { saved: boolean | null | undefined }) => drawn(choice.saved),
    {
      saved,
    },
  );
  return { ...part, dataset, written };
}

describe('the switch for the stronger contrast', () => {
  it('shows what the device asks for until the person chooses, and keeps nothing', async () => {
    device.matches = true;
    const page = await openSwitch(null);
    expect(page.current().high).toBe(true);
    await page.act(() => {
      device.asks(false);
    });
    expect(page.current().high).toBe(false);
    // Nothing is written on the page: it follows the device by itself (the tokens' own rule).
    expect(page.dataset).toEqual({});
    expect(page.written).toEqual([]);
    expect(profile.saved).toEqual([]);
    await page.leave();
  });

  it('turned off on a device that asks for more, stays off', async () => {
    device.matches = true;
    const page = await openSwitch(null);
    await page.act(() => {
      page.current().choose(false);
    });
    expect(profile.saved).toEqual(['standard']);
    expect(page.current().high).toBe(false);
    expect(page.dataset).toEqual({ contrast: 'standard' });
    await page.act(() => {
      device.asks(true);
    });
    expect(page.current().high).toBe(false);
    expect(page.dataset).toEqual({ contrast: 'standard' });
    await page.leave();
  });

  it('follows the device again when a first choice could not be saved', async () => {
    device.matches = true;
    const page = await openSwitch(null);
    profile.refuse = true;
    await page.act(() => {
      page.current().choose(false);
    });
    expect(page.current()).toMatchObject({ high: true, failure: { error: 'internal' } });
    expect(page.dataset).toEqual({});
    await page.leave();
  });

  it('shows a choice whatever the device asks for, from the profile or from the page', async () => {
    device.matches = true;
    const onProfile = await openSwitch(false);
    expect(onProfile.current().high).toBe(false);
    await onProfile.leave();
    const inMenu = await openSwitch(undefined, 'standard');
    expect(inMenu.current().high).toBe(false);
    await inMenu.leave();
    device.matches = false;
    const chosen = await openSwitch(undefined, 'high');
    expect(chosen.current().high).toBe(true);
    await chosen.leave();
    const never = await openSwitch(undefined);
    expect(never.current().high).toBe(false);
    await never.leave();
  });
});
