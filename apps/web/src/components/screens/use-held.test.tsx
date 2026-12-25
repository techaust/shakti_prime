import type { FocusEvent, PointerEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook, stubBrowser } from './mount-hook';
import { askBeforeLeaving, heldPresses, unsavedParts, type UnsavedPart } from './unsaved';
import { browserPage, pausePropsOf, useHeld, type HeldAction, type HoldOptions } from './use-held';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the browser’s page, as the hold watches it', () => {
  it('tells of a hidden tab and of a page put away, and not of one that comes back', () => {
    const { document, window } = stubBrowser();
    const hidden = vi.fn();
    const stop = browserPage.watch({ hidden, closing: () => false, leaving: vi.fn() });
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
    const stop = browserPage.watch({
      hidden: () => undefined,
      closing: () => ask,
      leaving: vi.fn(),
    });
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
        onLeaving: () => undefined,
      });
      return <p>{JSON.stringify({ held, sending, endsAt })}</p>;
    }
    expect(renderToStaticMarkup(<Screen />)).toBe(
      '<p>{&quot;held&quot;:null,&quot;sending&quot;:[],&quot;endsAt&quot;:null}</p>',
    );
  });
});

describe('useHeld on a page', () => {
  /** Callbacks as one render of a screen writes them, telling of each call by the render's name. */
  function screen(name: string, result: ActionResult<string> = { ok: true, data: 'call-1' }) {
    const calls: string[] = [];
    const sent: HeldAction<string>[] = [];
    const options: HoldOptions<string, string> = {
      send: (press) => {
        sent.push(press);
        calls.push(`${name} sends ${press.input}`);
        return Promise.resolve(result);
      },
      onSent: (press) => calls.push(`${name} is told of ${press.input}`),
      onRefused: (press, { error }, { gone }) =>
        calls.push(`${name} is told ${error} for ${press.input}, ${gone ? 'gone' : 'there'}`),
      onLeaving: () => calls.push(`${name} asks`),
    };
    return { options, calls, sent };
  }

  it('holds a press after React’s double mount, and draws it', async () => {
    const { options, calls } = screen('first');
    const page = await mountHook(useHeld<string, string>, options);
    await page.act(() => {
      page.current().hold('no answer');
    });
    expect(page.current().held).toMatchObject({ input: 'no answer' });
    expect(page.current().endsAt).not.toBeNull();
    expect(calls).toEqual([]);
    await page.act(() => {
      page.current().undo();
    });
    expect(page.current().held).toBeNull();
    await page.leave();
    expect(calls).toEqual([]);
  });

  it('sends what it holds once when the page is left, and tells that it was', async () => {
    const { options, calls, sent } = screen('first', { ok: false, error: 'forbidden' });
    const page = await mountHook(useHeld<string, string>, options);
    await page.act(() => {
      page.current().hold('no answer');
    });
    const { held } = page.current();
    await page.leave();
    expect(calls).toEqual(['first sends no answer', 'first is told forbidden for no answer, gone']);
    expect(sent).toEqual([held]);
  });

  it('calls the callbacks of the last render, not of the one it was pressed in', async () => {
    const before = screen('first');
    const page = await mountHook(useHeld<string, string>, before.options);
    await page.act(() => {
      page.current().hold('no answer');
    });
    const after = screen('second');
    await page.render(after.options);
    await page.leave();
    expect(before.calls).toEqual([]);
    expect(after.calls).toEqual(['second sends no answer', 'second is told of no answer']);
  });

  it('sends what it holds before a sign-out goes on, after the question about what is unsaved', async () => {
    const { options, calls } = screen('first');
    const page = await mountHook(useHeld<string, string>, options);
    await page.act(() => {
      page.current().hold('no answer');
    });
    expect(heldPresses.size).toBe(1);
    let leaveIt: () => void = () => undefined;
    const part: UnsavedPart = {
      ask: (leave) => {
        calls.push('asks about the words');
        leaveIt = leave;
      },
      givenUp: false,
    };
    unsavedParts.add(part);
    askBeforeLeaving(() => {
      calls.push('signs out');
    });
    expect(calls).toEqual(['asks about the words']);
    unsavedParts.delete(part);
    await page.act(leaveIt);
    expect(calls).toEqual([
      'asks about the words',
      'first sends no answer',
      'first is told of no answer',
      'signs out',
    ]);
    expect(heldPresses.size).toBe(0);
    await page.leave();
  });
});
