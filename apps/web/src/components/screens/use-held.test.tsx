import type { FocusEvent, PointerEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserPage, pausePropsOf, useHeld } from './use-held';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The browser's window and document as far as the hold reads them. */
function stubBrowser() {
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const window = new EventTarget();
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  return { document, window };
}

describe('the browser’s page, as the hold watches it', () => {
  it('tells of a hidden tab and of a page put away, and not of one that comes back', () => {
    const { document, window } = stubBrowser();
    const hidden = vi.fn();
    const stop = browserPage.watch({ hidden, closing: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(browserPage.hidden()).toBe(false);
    expect(hidden).not.toHaveBeenCalled();
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(browserPage.hidden()).toBe(true);
    expect(hidden).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('pagehide'));
    expect(hidden).toHaveBeenCalledTimes(2);
    stop();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    expect(hidden).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])('asks the browser’s question only when told to (%s)', (ask) => {
    const { window } = stubBrowser();
    const stop = browserPage.watch({ hidden: () => undefined, closing: () => ask });
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(ask);
    stop();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe('the notice’s handlers', () => {
  const blur = (inside: boolean) =>
    ({
      currentTarget: { contains: () => inside },
      relatedTarget: null,
    }) as unknown as FocusEvent<HTMLElement>;

  it('stop the clock for the pointer and the keyboard, and let it go on after each', () => {
    const calls: string[] = [];
    const props = pausePropsOf({
      pause: (by) => calls.push(`pause ${by}`),
      resume: (by) => calls.push(`resume ${by}`),
    });
    props.onPointerEnter?.({} as PointerEvent<HTMLElement>);
    props.onPointerLeave?.({} as PointerEvent<HTMLElement>);
    props.onFocus?.({} as FocusEvent<HTMLElement>);
    // From one button of the notice to another: still on it.
    props.onBlur?.(blur(true));
    props.onBlur?.(blur(false));
    expect(calls).toEqual(['pause pointer', 'resume pointer', 'pause keyboard', 'resume keyboard']);
  });
});

describe('useHeld', () => {
  it('draws on the server, where there is no page to watch, with nothing held', () => {
    function Screen() {
      const { held, sending, endsAt } = useHeld<string, string>({
        send: () => Promise.reject(new Error('nothing is sent')),
        onSent: () => undefined,
        onRefused: () => undefined,
      });
      return <p>{JSON.stringify({ held, sending, endsAt })}</p>;
    }
    expect(renderToStaticMarkup(<Screen />)).toBe(
      '<p>{&quot;held&quot;:null,&quot;sending&quot;:[],&quot;endsAt&quot;:null}</p>',
    );
  });
});
