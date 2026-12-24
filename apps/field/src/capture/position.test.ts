import { act, renderHook } from '@testing-library/react-native';
import type { Fix } from './device';
import { FRESH_MS, usePosition } from './position';

// The place a check-in or a photo is given (`usePosition`): that of its own moment, judged by when
// the phone made each fix, or none.

const A = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
const B = { lat: 26.6, lng: 74.9, accuracyM: 9 };
const MINUTE = 60_000;

/** The phone, with a clock and fixes the test sets; each reading waits for `answer`. */
async function phone(officeOffset = 0) {
  const state = { now: 1_796_000_000_000 };
  const asked: ((fix: Fix | undefined) => void)[] = [];
  const capture = {
    Camera: () => null,
    position: () => new Promise<Fix | undefined>((resolve) => asked.push(resolve)),
    now: () => new Date(state.now),
  };
  const engine = { officeTime: (at: number) => Promise.resolve(at + officeOffset) };
  const hook = await renderHook(() => usePosition(engine, capture));
  const answer = (fix: Fix | undefined) =>
    act(() => {
      asked.shift()?.(fix);
    });
  /** Asks for the place of now, and what it was given once the phone has answered. */
  const ask = async () => {
    const given: { place?: unknown } = {};
    await act(() => {
      void hook.result.current.here().then((place) => (given.place = place ?? 'none'));
    });
    return given;
  };
  return { state, asked, hook, answer, ask };
}

describe('the place of a check-in or a photo', () => {
  it('is the reading of that moment, and stands for the next half minute', async () => {
    const { state, asked, hook, answer, ask } = await phone();
    expect(hook.result.current.position).toBe('pending');
    await answer({ position: A, at: state.now });
    expect(hook.result.current.position).toEqual(A);
    state.now += FRESH_MS - 1;
    expect(await ask()).toEqual({ place: A });
    expect(asked).toHaveLength(0);
  });

  it('is never a fix the phone made before it slept, answered after', async () => {
    const { state, answer, ask } = await phone();
    // The reading begun as the screen opened is still out when the phone wakes twenty minutes on.
    const before = state.now;
    state.now += 20 * MINUTE;
    const given = await ask();
    await answer({ position: A, at: before });
    expect(given).toEqual({});
    await answer({ position: B, at: state.now });
    expect(given).toEqual({ place: B });
  });

  it('is never where the phone went after the photo, while the app slept', async () => {
    const { state, answer, ask } = await phone();
    await answer(undefined);
    const given = await ask();
    state.now += 20 * MINUTE;
    await answer({ position: B, at: state.now });
    await answer({ position: B, at: state.now });
    expect(given).toEqual({ place: 'none' });
  });

  it('is none when the phone hands back an old fix again', async () => {
    const { state, hook, answer, ask } = await phone();
    const old = { position: A, at: state.now - 5 * MINUTE };
    await answer(old);
    await answer(old);
    expect(hook.result.current.position).toBeUndefined();
    const given = await ask();
    await answer(old);
    await answer(old);
    expect(given).toEqual({ place: 'none' });
  });

  it('is found on a phone whose own clock is off, by the office’s', async () => {
    const { state, hook, answer, ask } = await phone(-12 * MINUTE);
    await answer({ position: A, at: state.now - 12 * MINUTE });
    expect(hook.result.current.position).toEqual(A);
    expect(await ask()).toEqual({ place: A });
  });
});
