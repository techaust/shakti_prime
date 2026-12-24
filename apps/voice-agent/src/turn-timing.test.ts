import { describe, expect, it } from 'vitest';
import { measureTurnTiming } from './turn-timing';

// The G2 voice measure (turn-timing.ts) on the fake room with the real clock: every turn is
// counted, and each step is at least the stand-in's delay for it, the first audio at least their
// sum. Upper bounds are left to the measure itself: a busy test machine may add any delay.

describe('voice turn timing on the fake room', () => {
  it('counts every turn and times each step from its own events', async () => {
    const { turnStats: stats, toPlayback } = await measureTurnTiming({
      turns: 3,
      delays: { finalMs: 20, firstSentenceMs: 40, firstAudioMs: 30 },
    });
    expect(stats.turns).toBe(3);
    expect(stats.steps.final_transcript?.p50Ms).toBeGreaterThanOrEqual(19);
    expect(stats.steps.first_sentence?.p50Ms).toBeGreaterThanOrEqual(39);
    expect(stats.steps.first_speech?.p50Ms).toBeGreaterThanOrEqual(29);
    expect(stats.steps.first_audio?.p50Ms).toBeGreaterThanOrEqual(88);
    // Timed from outside the session, to the room's play: every turn, at least the delays' sum.
    expect(toPlayback.n).toBe(3);
    expect(toPlayback.min).toBeGreaterThanOrEqual(88);
  });

  it('times the first audio as the turn’s three steps end to end, never less than them', async () => {
    // One turn a run, so each figure is that turn's own: the median of several turns' totals may be
    // less than the sum of their steps' medians, each of which may come from another turn.
    for (let run = 0; run < 3; run += 1) {
      const { steps } = (
        await measureTurnTiming({
          turns: 1,
          delays: { finalMs: 20, firstSentenceMs: 40, firstAudioMs: 30 },
        })
      ).turnStats;
      const parts = [steps.final_transcript, steps.first_sentence, steps.first_speech].map(
        (step) => step?.p50Ms ?? Number.NaN,
      );
      const sum = parts.reduce((a, b) => a + b, 0);
      expect(steps.first_audio?.p50Ms).toBeGreaterThanOrEqual(sum - 3);
    }
  });
});
