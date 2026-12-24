import { isValidElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { AfterPage } from './after-page';
import { mountHook } from './mount-hook';

afterEach(() => {
  vi.unstubAllGlobals();
});

const Part = ({ word }: { word: string }) => word;

it('brings the part once, and asks again on the way back when there was no signal', async () => {
  let signal = false;
  let asked = 0;
  const load = () => {
    asked += 1;
    return signal ? Promise.resolve(Part) : Promise.reject(new Error('no signal'));
  };
  const page = await mountHook(() => AfterPage({ load, word: 'Here' }), undefined);
  expect(page.current()).toBeNull();

  signal = true;
  const before = asked;
  const back = () => {
    document.dispatchEvent(new Event('visibilitychange'));
  };
  await page.act(back);
  const drawn = page.current();
  expect(isValidElement(drawn) && [drawn.type, drawn.props]).toEqual([Part, { word: 'Here' }]);
  expect(asked).toBe(before + 1);

  await page.act(back);
  expect(asked).toBe(before + 1);
  await page.leave();
});
