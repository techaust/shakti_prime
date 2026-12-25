import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountHook, stubBrowser } from './mount-hook';

// The question before changes are lost, when its code cannot come: its form was opened, changed and
// cancelled with no signal (docs/runs/phase7/vs-settings-people.md, finding 7).

const toast = vi.hoisted(() => ({ error: vi.fn() }));
const signal = vi.hoisted(() => ({ there: true, asked: 0 }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@shakti/ui', () => ({ toast }));

beforeEach(() => {
  vi.resetModules();
  toast.error.mockClear();
  signal.there = true;
  signal.asked = 0;
  vi.doMock('./leave-question', () => {
    signal.asked += 1;
    if (!signal.there) throw new Error('no signal');
    return { LeaveQuestion: () => null };
  });
});
afterEach(() => {
  vi.doUnmock('./leave-question');
  vi.unstubAllGlobals();
});

describe('useLeaveGuard with no signal', () => {
  it('has its question once the page’s code is here, before any form is opened', async () => {
    stubBrowser();
    await import('./use-leave-guard');
    await vi.waitFor(() => {
      expect(signal.asked).toBe(1);
    });
  });

  it('says so when the question cannot come, and asks once it can', async () => {
    signal.there = false;
    const { useLeaveGuard } = await import('./use-leave-guard');
    const page = await mountHook((unsaved: boolean) => useLeaveGuard(unsaved), false);
    Object.assign(window.location, { href: 'http://localhost/hr/shifts?add=1' });
    await page.render(true);
    const leave = vi.fn();
    // Nothing was pressed yet, so nothing is said.
    expect(toast.error).not.toHaveBeenCalled();
    // A piece of code that did not come is asked for afresh each time, as the browser does.
    let asked = 0;
    toast.error.mockImplementationOnce(() => {
      asked = signal.asked;
      vi.resetModules();
    });
    await page.act(() => {
      page.current().ask(leave);
    });
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('openFailed');
    });
    expect(leave).not.toHaveBeenCalled();
    expect(page.current().question).toBeNull();
    // The press is over: the question is asked for again at the next one, not before.
    await new Promise((settled) => setTimeout(settled, 20));
    expect(signal.asked).toBe(asked);
    signal.there = true;
    vi.resetModules();
    await page.act(() => {
      page.current().ask(leave);
    });
    await vi.waitFor(() => {
      expect(page.current().question).not.toBeNull();
    });
    await page.leave();
  });
});
