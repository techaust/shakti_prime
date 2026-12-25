import { afterEach, describe, expect, it, vi } from 'vitest';
import { askBeforeLeaving, leaving, unsavedParts, type UnsavedPart } from './unsaved';

// What the shell relies on when it switches the company, signs out or goes to a screen.

/** A part of the page with unsaved changes; `press` answers its question with Leave. */
function part() {
  let leave: (() => void) | undefined;
  const held: UnsavedPart = {
    ask: vi.fn((then: () => void) => {
      leave = then;
    }),
    givenUp: false,
  };
  unsavedParts.add(held);
  return { held, press: () => leave?.() };
}

afterEach(() => {
  unsavedParts.clear();
});

describe('askBeforeLeaving', () => {
  it('runs at once when nothing is unsaved, also after what was unsaved is saved', () => {
    const go = vi.fn();
    askBeforeLeaving(go);
    expect(go).toHaveBeenCalledTimes(1);

    const { held } = part();
    unsavedParts.delete(held);
    askBeforeLeaving(go);
    expect(go).toHaveBeenCalledTimes(2);
    expect(held.ask).not.toHaveBeenCalled();
  });

  it('runs nothing until the person presses Leave', () => {
    const go = vi.fn();
    const { held, press } = part();
    askBeforeLeaving(go);
    expect(held.ask).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect(leaving()).toBe(false);
    press();
    expect(go).toHaveBeenCalledTimes(1);
    expect(leaving()).toBe(true);
  });

  it('asks one question for two parts, and then about neither again', () => {
    const go = vi.fn();
    const first = part();
    const second = part();
    askBeforeLeaving(go);
    expect(second.held.ask).not.toHaveBeenCalled();
    first.press();
    expect([first.held.givenUp, second.held.givenUp]).toEqual([true, true]);
    askBeforeLeaving(go);
    expect(go).toHaveBeenCalledTimes(2);
    expect(first.held.ask).toHaveBeenCalledTimes(1);
    expect(second.held.ask).not.toHaveBeenCalled();
  });

  it('asks about the other part when only one gave its changes up', () => {
    const go = vi.fn();
    const first = part();
    const second = part();
    first.held.givenUp = true;
    askBeforeLeaving(go);
    expect(second.held.ask).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
  });

  it('asks again when the step says the person stayed on the page', () => {
    const { held, press } = part();
    let stayed: () => void = () => undefined;
    askBeforeLeaving((stay) => {
      stayed = stay;
    });
    press();
    expect(held.givenUp).toBe(true);
    stayed();
    expect(held.givenUp).toBe(false);
    askBeforeLeaving(vi.fn());
    expect(held.ask).toHaveBeenCalledTimes(2);
  });
});
