import { afterEach, describe, expect, it, vi } from 'vitest';
import { noSignal } from './leaving';
import { mountHook } from './mount-hook';
import { NoSignalGuard } from './no-signal';

const { said } = vi.hoisted(() => ({ said: vi.fn() }));
vi.mock('@shakti/ui', () => ({ toast: { error: said } }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

afterEach(() => {
  vi.unstubAllGlobals();
  said.mockClear();
});

/** A place on the page: inside a link to `href`, or in none. */
class Place {
  constructor(private readonly href?: string) {}
  closest() {
    if (this.href === undefined) return null;
    const { origin, pathname, search, hash } = new URL(this.href);
    return { origin, pathname, search, hash, target: '', hasAttribute: () => false };
  }
}

async function press(href: string | undefined, online: boolean, prevented = false) {
  const page = await mountHook(() => NoSignalGuard(), undefined);
  vi.stubGlobal('Element', Place);
  Object.assign(window, {
    navigator: { onLine: online },
    location: { origin: 'https://bos.test', pathname: '/leads', search: '' },
  });
  const click = Object.assign(new Event('click', { cancelable: true }), { button: 0 });
  Object.defineProperty(click, 'target', { value: new Place(href) });
  if (prevented) click.preventDefault();
  document.dispatchEvent(click);
  const held = click.defaultPrevented;
  await page.leave();
  return held;
}

describe('what opens a page by itself', () => {
  it.each([true, false])(
    'asks for a signal first, and the page says when there is none: %s',
    async (online) => {
      const page = await mountHook(() => NoSignalGuard(), undefined);
      Object.assign(window, { navigator: { onLine: online } });
      expect(noSignal()).toBe(!online);
      expect(said).toHaveBeenCalledTimes(online ? 0 : 1);
      await page.leave();
      expect(noSignal()).toBe(!online);
      expect(said).toHaveBeenCalledTimes(online ? 0 : 1);
    },
  );
});

describe('where the page says already that there is no signal', () => {
  it('says only what becomes of the link', async () => {
    const page = await mountHook(() => NoSignalGuard(), undefined);
    Object.assign(document, { querySelector: () => ({}) });
    Object.assign(window, { navigator: { onLine: false } });
    noSignal();
    expect(said).toHaveBeenCalledExactlyOnceWith('noSignalDetail', { id: 'no-signal' });
    await page.leave();
  });
});

describe('a link pressed with no signal', () => {
  it('goes nowhere, and says so once', async () => {
    expect(await press('https://bos.test/orders', false)).toBe(true);
    expect(said).toHaveBeenCalledExactlyOnceWith('noSignal', {
      id: 'no-signal',
      description: 'noSignalDetail',
    });
  });

  it('goes where it leads with a signal', async () => {
    expect(await press('https://bos.test/orders', true)).toBe(false);
    expect(said).not.toHaveBeenCalled();
  });

  it('is left alone where the page stays anyway: no link, or a place on this page', async () => {
    for (const href of [undefined, 'https://bos.test/leads#notes']) {
      expect(await press(href, false)).toBe(false);
    }
    // The guard of unsaved work held it first and asks its own question.
    expect(await press('https://bos.test/orders', false, true)).toBe(true);
    expect(said).not.toHaveBeenCalled();
  });
});
