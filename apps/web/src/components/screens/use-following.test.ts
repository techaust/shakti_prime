import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountHook } from './mount-hook';
import { useFollowing } from './use-following';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a record that follows its page', () => {
  it('shows an answer until the page is read again, and then what was read', async () => {
    const [read, answer, again] = [{ state: 'draft' }, { state: 'confirmed' }, { state: 'held' }];
    const page = await mountHook((record: { state: string }) => useFollowing(record), read);
    expect(page.current()).toMatchObject([read, expect.any(Function), false]);
    await page.act(() => {
      page.current()[1](answer);
    });
    expect(page.current()[0]).toBe(answer);
    expect(page.current()[2]).toBe(true);
    // The same reading drawn once more is no newer.
    await page.render(read);
    expect(page.current()[0]).toBe(answer);
    await page.render(again);
    expect(page.current()[0]).toBe(again);
    expect(page.current()[2]).toBe(false);
    await page.leave();
  });
});
