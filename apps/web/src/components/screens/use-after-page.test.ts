import { afterEach, expect, it, vi } from 'vitest';
import { mountHook } from './mount-hook';
import { useAfterPage } from './use-after-page';

afterEach(() => {
  vi.unstubAllGlobals();
});

const Part = () => null;

it('brings the part once, and asks again on the way back when there was no signal', async () => {
  let signal = false;
  let asked = 0;
  const load = () => {
    asked += 1;
    return signal ? Promise.resolve(Part) : Promise.reject(new Error('no signal'));
  };
  const page = await mountHook(() => useAfterPage(load), undefined);
  expect(page.current()).toBeUndefined();
  signal = true;
  const before = asked;
  const back = () => {
    document.dispatchEvent(new Event('visibilitychange'));
  };
  await page.act(back);
  expect(page.current()).toBe(Part);
  expect(asked).toBe(before + 1);
  await page.act(back);
  expect(asked).toBe(before + 1);
  await page.leave();
});
