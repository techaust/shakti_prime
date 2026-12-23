import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECK_GIVE_UP_AFTER_MS, CHECK_SLOW_AFTER_MS, robotCheckAnswer } from './robot-check-wait';

describe('robotCheckAnswer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A form sent now, whose check answers after `ms` (never, when undefined). */
  function sent(ms: number | undefined) {
    let answer: string | undefined = '';
    const result = { settled: false, value: undefined as string | undefined };
    const slow = vi.fn();
    if (ms !== undefined) {
      setTimeout(() => {
        answer = 'from the check';
      }, ms);
    }
    if (ms === 0) answer = 'from the check';
    void robotCheckAnswer(() => answer, slow).then((value) => {
      result.settled = true;
      result.value = value;
    });
    return { result, slow };
  }

  it('goes at once with an answer that is there', async () => {
    const { result, slow } = sent(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toEqual({ settled: true, value: 'from the check' });
    expect(slow).not.toHaveBeenCalled();
  });

  it('waits for an answer that comes a little later, without a word', async () => {
    const { result, slow } = sent(1_000);
    await vi.advanceTimersByTimeAsync(900);
    expect(result.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(result).toEqual({ settled: true, value: 'from the check' });
    expect(slow).not.toHaveBeenCalled();
  });

  it('says once that the check may need an answer, and still waits for it', async () => {
    const { result, slow } = sent(CHECK_SLOW_AFTER_MS + 2_000);
    await vi.advanceTimersByTimeAsync(CHECK_SLOW_AFTER_MS + 500);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(result.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(result).toEqual({ settled: true, value: 'from the check' });
    expect(slow).toHaveBeenCalledTimes(1);
  });

  it('looks no more once the person has left, and says nothing of the check', async () => {
    const leaving = new AbortController();
    const read = vi.fn(() => '');
    const slow = vi.fn();
    const answer = robotCheckAnswer(read, slow, leaving.signal);
    await vi.advanceTimersByTimeAsync(500);
    leaving.abort();
    const looks = read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(CHECK_GIVE_UP_AFTER_MS);
    await expect(answer).resolves.toBeUndefined();
    expect(read).toHaveBeenCalledTimes(looks);
    expect(slow).not.toHaveBeenCalled();
  });

  it('gives up without an answer, so that the server decides', async () => {
    const { result } = sent(undefined);
    await vi.advanceTimersByTimeAsync(CHECK_GIVE_UP_AFTER_MS - 200);
    expect(result.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(result).toEqual({ settled: true, value: undefined });
  });
});
