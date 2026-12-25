// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { SignalPlace } from './signal-place';

// The band's own code comes after the page, so a signal lost before that is said without it.

const code = vi.hoisted(() => ({ held: undefined as Promise<void> | undefined }));
vi.mock('@shakti/ui/notice-band', async (original) => {
  await code.held;
  return original();
});

let host: HTMLElement;
let root: Root;
const wait = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 20));
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('says that there is no signal before the band is here, and once when it is', async () => {
  let arrive: () => void = () => undefined;
  code.held = new Promise((done) => {
    arrive = done;
  });
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SignalPlace>The page</SignalPlace>
      </NextIntlClientProvider>,
    );
  });
  expect(host.textContent).toBe('The page');

  online.mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
  await wait();
  expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(host.textContent).toContain(en.signal.title);
  expect(host.textContent).toContain('The page');

  arrive();
  await wait();
  expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(host.querySelector('[role="alert"] svg')).not.toBeNull();
});
