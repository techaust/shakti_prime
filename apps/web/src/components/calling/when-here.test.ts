// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whenHere } from './when-here';

const signal = (there: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(there);
const lost = () => Promise.reject(new Error('the code did not come'));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a part whose code did not come', () => {
  it('is asked for again when the signal is back, and is then here', async () => {
    signal(false);
    const load = vi.fn<() => Promise<string>>().mockImplementationOnce(lost);
    load.mockResolvedValue('here');
    const part = whenHere(load)();
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    await expect(part).resolves.toBe('here');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('waits as long as there is no signal, though the browser never says it is back', async () => {
    signal(false);
    const load = vi.fn<() => Promise<string>>().mockImplementation(lost);
    const part = whenHere(load)();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load.mock.calls.length).toBeGreaterThan(10);
    load.mockResolvedValue('here');
    await vi.advanceTimersByTimeAsync(3000);
    await expect(part).resolves.toBe('here');
  });

  it('fails after a few tries with a signal, so the page can say so', async () => {
    signal(true);
    const load = vi.fn<() => Promise<string>>().mockImplementation(lost);
    const part = expect(whenHere(load)()).rejects.toThrow('the code did not come');
    await vi.advanceTimersByTimeAsync(60_000);
    await part;
    expect(load).toHaveBeenCalledTimes(5);
  });
});
