import { describe, expect, it, vi } from 'vitest';
import { createDeferredPart, type Place } from './deferred-part';

/** A stand-in for an element: it holds itself and the names it is given. */
const place = (...inside: string[]): Place => ({
  contains: (node) => inside.includes(node as unknown as string),
});
const button = place('button', 'its icon');

/** A part whose download ends when the test says so, on a page the test presses. */
function setUp() {
  const page = new EventTarget();
  const loads: { arrive: () => void; fail: () => void }[] = [];
  const pending: boolean[] = [];
  const load = vi.fn(
    () =>
      new Promise<string>((resolve, reject) => {
        loads.push({
          arrive: () => {
            resolve('menu');
          },
          fail: () => {
            reject(new Error('offline'));
          },
        });
      }),
  );
  const part = createDeferredPart(
    load,
    (now) => pending.push(now),
    () => page,
  );
  const opened = vi.fn();
  const failed = vi.fn();
  return {
    part,
    load,
    loads,
    pending,
    opened,
    failed,
    press: () => {
      part.request([button], opened, failed);
    },
    person: (sign: 'pointerdown' | 'focusin', target: string) => {
      const event = new Event(sign);
      Object.defineProperty(event, 'target', { value: target });
      page.dispatchEvent(event);
    },
    settle: () => new Promise((resolve) => setTimeout(resolve, 0)),
  };
}

describe('a part fetched on its first use', () => {
  it('opens once it has arrived, with the button waiting until then', async () => {
    const s = setUp();
    s.press();
    expect(s.pending).toEqual([true]);
    expect(s.opened).not.toHaveBeenCalled();
    s.loads[0]?.arrive();
    await s.settle();
    expect(s.opened).toHaveBeenCalledExactlyOnceWith('menu');
    expect(s.pending).toEqual([true, false]);
  });

  it.each([
    ['gave the focus to a field', 'focusin'],
    ['pressed an empty part of the page, which moves no focus', 'pointerdown'],
  ] as const)('stays shut when the person has %s, and opens on the next press', async (_, sign) => {
    const s = setUp();
    s.press();
    s.person(sign, 'elsewhere');
    s.loads[0]?.arrive();
    await s.settle();
    expect(s.opened).not.toHaveBeenCalled();
    expect(s.pending).toEqual([true, false]);
    s.press();
    s.loads[1]?.arrive();
    await s.settle();
    expect(s.opened).toHaveBeenCalledOnce();
  });

  it('opens for a person who is still on the button, or came back to it', async () => {
    const s = setUp();
    s.press();
    s.person('focusin', 'elsewhere');
    s.person('pointerdown', 'its icon');
    s.person('focusin', 'button');
    s.loads[0]?.arrive();
    await s.settle();
    expect(s.opened).toHaveBeenCalledOnce();
  });

  it('takes presses made while it loads as one, and says once that it failed', async () => {
    const s = setUp();
    s.press();
    s.press();
    s.press();
    expect(s.load).toHaveBeenCalledOnce();
    s.loads[0]?.fail();
    await s.settle();
    expect(s.failed).toHaveBeenCalledOnce();
    expect(s.opened).not.toHaveBeenCalled();
    s.press();
    s.loads[1]?.arrive();
    await s.settle();
    expect(s.opened).toHaveBeenCalledOnce();
  });

  it('keeps quiet when an early download fails, since nobody asked yet', async () => {
    const s = setUp();
    s.part.preload();
    s.loads[0]?.fail();
    await s.settle();
    expect(s.failed).not.toHaveBeenCalled();
    expect(s.pending).toEqual([]);
  });

  it('no longer watches the page once the part has arrived or failed', async () => {
    const page = new EventTarget();
    const added = vi.spyOn(page, 'addEventListener');
    const removed = vi.spyOn(page, 'removeEventListener');
    const outcomes = [() => Promise.resolve('menu'), () => Promise.reject(new Error('offline'))];
    for (const outcome of outcomes) {
      const part = createDeferredPart(
        outcome,
        () => undefined,
        () => page,
      );
      part.request(
        [button],
        () => undefined,
        () => undefined,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(added).toHaveBeenCalledTimes(4);
    expect(removed.mock.calls).toEqual(added.mock.calls);
  });
});
