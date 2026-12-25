import { describe, expect, it } from 'vitest';
import type { ActionResult } from '../../actions/result';
import {
  createHold,
  HOLD_MS,
  LEAVE_WAIT_MS,
  type HeldAction,
  type HoldClock,
  type HoldOptions,
  type HoldPage,
} from './held-action';

interface Outcome {
  leadId: string;
  outcome: string;
}

const NO_ANSWER: Outcome = { leadId: 'lead-a', outcome: 'no_answer' };
const BUSY: Outcome = { leadId: 'lead-b', outcome: 'busy' };
const START = Date.UTC(2026, 11, 23, 6, 0, 0);

/** A clock that moves when told to, as the browser's does: a timer runs once its time has come. */
function testClock() {
  let now = START;
  let timers: { at: number; then: () => void }[] = [];
  const clock: HoldClock = {
    now: () => now,
    after: (ms, then) => {
      const timer = { at: now + ms, then };
      timers.push(timer);
      return () => {
        timers = timers.filter((t) => t !== timer);
      };
    },
  };
  return {
    clock,
    waiting: () => timers.length,
    /** The device's own time is put right; a timer that runs keeps its length. */
    set: (to: number) => {
      timers = timers.map((t) => ({ ...t, at: t.at - now + to }));
      now = to;
    },
    pass: (ms: number) => {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const timer of due) timer.then();
    },
  };
}

/** A page that hides, comes back and closes when told to. */
function testPage() {
  let isHidden = false;
  let told: Parameters<HoldPage['watch']>[0] | undefined;
  const visited: string[] = [];
  const page: HoldPage = {
    hidden: () => isHidden,
    watch: (next) => {
      if (told !== undefined) throw new Error('the page is watched twice');
      told = next;
      return () => {
        told = undefined;
      };
    },
    pathname: () => '/calling',
    goTo: (address) => {
      visited.push(address);
    },
  };
  return {
    page,
    visited,
    watched: () => told !== undefined,
    hide: () => {
      isHidden = true;
      told?.hidden();
    },
    /** Closes the page; true when the browser asks its own question first. */
    close: () => told?.closing() ?? false,
    /** The person signs out or changes the company; `then` is that step. */
    signOut: (then: () => void) => {
      if (told === undefined) then();
      else told.leaving(then);
    },
  };
}

/** A hold with what was sent, and each answer given when the test says so. */
function setUp() {
  const time = testClock();
  const tab = testPage();
  const sent: (HeldAction<Outcome> & { answer: (result: ActionResult<string>) => void })[] = [];
  const lost: (() => void)[] = [];
  const saved: { action: HeldAction<Outcome>; data: string }[] = [];
  const refused: {
    action: HeldAction<Outcome>;
    error: string;
    field: string | undefined;
    attempt: number;
    gone: boolean;
  }[] = [];
  const asked: { keys: string[]; leave: () => void }[] = [];
  const options: HoldOptions<Outcome, string> = {
    send: (press) =>
      new Promise((resolve, reject) => {
        sent.push({ ...press, answer: resolve });
        lost.push(() => {
          reject(new Error('the connection dropped'));
        });
      }),
    onSent: (action, data) => {
      saved.push({ action, data });
    },
    onRefused: (action, failure, { gone }) => {
      const { error, field, attempt } = failure;
      refused.push({ action, error, field, attempt, gone });
    },
    onLeaving: (unsent, leave) => {
      asked.push({ keys: unsent.map((a) => a.key), leave });
    },
  };
  let keys = 0;
  const hold = createHold(options, time.clock, tab.page, () => {
    keys += 1;
    return `key-${String(keys)}`;
  });
  hold.enter();
  return {
    hold,
    options,
    time,
    tab,
    sent,
    saved,
    refused,
    asked,
    keysSent: () => sent.map((s) => s.key),
    async answer(index: number, result: ActionResult<string>) {
      const call = sent[index];
      if (call === undefined) throw new Error(`nothing was sent as number ${String(index)}`);
      call.answer(result);
      await settled();
    },
    async loseAnswer(index: number) {
      lost[index]?.();
      await settled();
    },
  };
}

/** Lets every answer reach the hold. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

const saved: ActionResult<string> = { ok: true, data: 'call-1' };
const refusal: ActionResult<string> = { ok: false, error: 'forbidden', field: 'outcome' };

describe('a held press', () => {
  it('is on the page with its key, its time and its end, and nothing is sent', () => {
    const { hold, sent, tab } = setUp();
    hold.hold(NO_ANSWER);
    expect(hold.view()).toEqual({
      held: { input: NO_ANSWER, key: 'key-1', pressedAt: new Date(START) },
      sending: [],
      endsAt: START + HOLD_MS,
      leaving: false,
    });
    expect(tab.watched()).toBe(true);
    expect(sent).toEqual([]);
  });

  it('goes once when its ten seconds end, with the key of the press', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    const action = t.hold.view().held;
    t.time.pass(HOLD_MS - 1);
    expect(t.sent).toEqual([]);
    t.time.pass(1);
    expect(t.sent).toMatchObject([{ input: NO_ANSWER, key: 'key-1' }]);
    expect(t.hold.view()).toEqual({ held: null, sending: [action], endsAt: null, leaving: false });
    await t.answer(0, saved);
    expect(t.saved).toEqual([{ action, data: 'call-1' }]);
    expect(t.hold.view()).toEqual({ held: null, sending: [], endsAt: null, leaving: false });
    t.time.pass(HOLD_MS * 10);
    expect(t.sent).toHaveLength(1);
    expect(t.refused).toEqual([]);
  });

  it('is told to the page at each change, and not in between', async () => {
    const t = setUp();
    let changes = 0;
    const stop = t.hold.subscribe(() => {
      changes += 1;
    });
    t.hold.hold(NO_ANSWER);
    expect(changes).toBe(1);
    t.time.pass(HOLD_MS - 1);
    expect(changes).toBe(1);
    t.time.pass(1);
    expect(changes).toBe(2);
    await t.answer(0, saved);
    expect(changes).toBe(3);
    stop();
    t.hold.hold(NO_ANSWER);
    expect(changes).toBe(3);
  });

  it('goes with the callbacks the screen has when it goes', async () => {
    const t = setUp();
    const later: string[] = [];
    t.hold.hold(NO_ANSWER);
    t.hold.follow({
      ...t.options,
      onSent: (_action, data) => {
        later.push(data);
      },
    });
    t.time.pass(HOLD_MS);
    await t.answer(0, saved);
    expect(later).toEqual(['call-1']);
    expect(t.saved).toEqual([]);
  });
});

describe('Undo', () => {
  it('sends nothing, then or later, and gives the press back', () => {
    const { hold, sent, time, tab } = setUp();
    hold.hold(NO_ANSWER);
    expect(hold.undo()).toMatchObject({ input: NO_ANSWER, key: 'key-1' });
    expect(hold.view()).toEqual({ held: null, sending: [], endsAt: null, leaving: false });
    expect(time.waiting()).toBe(0);
    expect(tab.watched()).toBe(false);
    time.pass(HOLD_MS * 2);
    tab.hide();
    expect(tab.close()).toBe(false);
    hold.leave();
    expect(sent).toEqual([]);
  });

  it('answers null once the sending has begun, and takes nothing back', async () => {
    const t = setUp();
    expect(t.hold.undo()).toBeNull();
    t.hold.hold(NO_ANSWER);
    t.time.pass(HOLD_MS);
    expect(t.hold.undo()).toBeNull();
    expect(t.hold.view().sending).toHaveLength(1);
    await t.answer(0, saved);
    expect(t.hold.undo()).toBeNull();
    expect(t.saved).toHaveLength(1);
  });

  it('works while the clock stands still, and the next press has a clock that runs', () => {
    const { hold, sent, time } = setUp();
    hold.hold(NO_ANSWER);
    hold.pause('pointer');
    hold.pause('keyboard');
    expect(hold.undo()).toMatchObject({ key: 'key-1' });
    // The notice has gone from under the pointer, so nothing tells of its leaving.
    hold.hold(BUSY);
    expect(hold.view().endsAt).toBe(START + HOLD_MS);
    time.pass(HOLD_MS);
    expect(sent).toMatchObject([{ input: BUSY, key: 'key-2' }]);
  });
});

describe('each way out sends a held press once', () => {
  type SetUp = ReturnType<typeof setUp>;
  const ways: Record<string, (t: SetUp) => void> = {
    'the ten seconds end': (t) => {
      t.time.pass(HOLD_MS);
    },
    'the page is left by a link': (t) => {
      t.hold.leave();
    },
    'the tab is hidden': (t) => {
      t.tab.hide();
    },
    'the tab closes': (t) => {
      t.tab.close();
    },
  };
  const names = Object.keys(ways);

  it.each(names)('%s', (name) => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    ways[name]?.(t);
    expect(t.keysSent()).toEqual(['key-1']);
  });

  it.each(names.flatMap((a) => names.filter((b) => b !== a).map((b) => [a, b] as const)))(
    '%s, and at the same moment %s',
    (a, b) => {
      const t = setUp();
      t.hold.hold(NO_ANSWER);
      ways[a]?.(t);
      ways[b]?.(t);
      expect(t.keysSent()).toEqual(['key-1']);
      expect(t.hold.view().sending).toHaveLength(1);
    },
  );

  it.each(names.filter((name) => name !== 'the ten seconds end'))(
    'also while the clock stands still: %s',
    (name) => {
      const t = setUp();
      t.hold.hold(NO_ANSWER);
      t.hold.pause('pointer');
      ways[name]?.(t);
      expect(t.keysSent()).toEqual(['key-1']);
      // The pointer goes from the notice, which has gone itself.
      t.hold.resume('pointer');
      t.time.pass(HOLD_MS * 2);
      expect(t.keysSent()).toEqual(['key-1']);
    },
  );

  it('at once when it is pressed on a page nobody sees', () => {
    const hidden = setUp();
    hidden.tab.hide();
    hidden.hold.hold(NO_ANSWER);
    expect(hidden.keysSent()).toEqual(['key-1']);
    const left = setUp();
    left.hold.leave();
    left.hold.hold(NO_ANSWER);
    expect(left.keysSent()).toEqual(['key-1']);
  });
});

describe('the browser’s own question before the page closes', () => {
  it('comes while a press is held or on its way, and not after its answer', async () => {
    const t = setUp();
    expect(t.tab.watched()).toBe(false);
    t.hold.hold(NO_ANSWER);
    expect(t.tab.close()).toBe(true);
    expect(t.tab.close()).toBe(true);
    expect(t.keysSent()).toEqual(['key-1']);
    await t.answer(0, saved);
    expect(t.tab.watched()).toBe(false);
  });
});

describe('the clock of the notice', () => {
  it('stands still while the pointer is on it, and goes on with what was left', () => {
    const { hold, time, sent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(4_000);
    hold.pause('pointer');
    expect(hold.view().endsAt).toBeNull();
    time.pass(60_000);
    expect(sent).toEqual([]);
    hold.resume('pointer');
    expect(hold.view().endsAt).toBe(START + 64_000 + 6_000);
    time.pass(5_999);
    expect(sent).toEqual([]);
    time.pass(1);
    expect(sent).toHaveLength(1);
  });

  it('waits until both the pointer and the keyboard have gone', () => {
    const { hold, time, sent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(1_000);
    hold.pause('pointer');
    time.pass(1_000);
    hold.pause('keyboard');
    hold.resume('pointer');
    expect(hold.view().endsAt).toBeNull();
    time.pass(HOLD_MS);
    expect(sent).toEqual([]);
    hold.resume('keyboard');
    time.pass(8_999);
    expect(sent).toEqual([]);
    time.pass(1);
    expect(sent).toHaveLength(1);
  });

  it('never waits longer than was left, whatever happens to the device’s own time', () => {
    const { hold, time, sent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(4_000);
    // The phone takes the time from the network and goes back an hour.
    time.set(START - 3_600_000);
    hold.pause('pointer');
    hold.resume('pointer');
    expect(hold.view().endsAt).toBe(START - 3_600_000 + HOLD_MS);
    time.pass(HOLD_MS);
    expect(sent).toHaveLength(1);
  });

  it('counts each stop once, however often it is told', () => {
    const { hold, time } = setUp();
    hold.hold(NO_ANSWER);
    hold.resume('pointer');
    expect(time.waiting()).toBe(1);
    time.pass(3_000);
    hold.pause('pointer');
    hold.pause('pointer');
    time.pass(3_000);
    hold.pause('pointer');
    hold.resume('pointer');
    expect(hold.view().endsAt).toBe(START + 6_000 + 7_000);
    expect(time.waiting()).toBe(1);
  });

  it('does nothing with no press held', () => {
    const { hold } = setUp();
    hold.pause('keyboard');
    expect(hold.view()).toEqual({ held: null, sending: [], endsAt: null, leaving: false });
    hold.hold(NO_ANSWER);
    expect(hold.view().endsAt).toBe(START + HOLD_MS);
  });
});

describe('a second press', () => {
  it('sends the first at once and waits its own ten seconds', () => {
    const { hold, time, sent, keysSent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(7_000);
    hold.hold(BUSY);
    expect(sent).toMatchObject([{ input: NO_ANSWER, key: 'key-1' }]);
    expect(hold.view()).toMatchObject({
      held: { input: BUSY, key: 'key-2' },
      sending: [{ key: 'key-1' }],
      endsAt: START + 7_000 + HOLD_MS,
    });
    time.pass(HOLD_MS - 1);
    expect(keysSent()).toEqual(['key-1']);
    time.pass(1);
    expect(keysSent()).toEqual(['key-1', 'key-2']);
  });

  it('has its own ten seconds when the first stood still', () => {
    const { hold, time, keysSent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(9_000);
    hold.pause('pointer');
    hold.resume('pointer');
    hold.hold(BUSY);
    expect(keysSent()).toEqual(['key-1']);
    expect(hold.view().endsAt).toBe(START + 9_000 + HOLD_MS);
  });

  it.each(['pointer', 'keyboard'] as const)(
    'stands still too while the %s rests on the notice, until it goes',
    (by) => {
      const { hold, time, keysSent } = setUp();
      hold.hold(NO_ANSWER);
      time.pass(9_000);
      hold.pause(by);
      // The next lead's answer, by a number key: the browser tells of no new entry.
      hold.hold(BUSY);
      expect(hold.view()).toMatchObject({ held: { key: 'key-2' }, endsAt: null });
      time.pass(60_000);
      expect(keysSent()).toEqual(['key-1']);
      hold.resume(by);
      expect(hold.view().endsAt).toBe(START + 69_000 + HOLD_MS);
      time.pass(HOLD_MS);
      expect(keysSent()).toEqual(['key-1', 'key-2']);
    },
  );

  it('does not stand still for a pointer that was on a notice taken away', () => {
    const { hold, time, keysSent } = setUp();
    hold.hold(NO_ANSWER);
    hold.pause('pointer');
    hold.leave();
    hold.enter();
    hold.hold(BUSY);
    time.pass(HOLD_MS);
    expect(keysSent()).toEqual(['key-1', 'key-2']);
  });

  it('is the first one again for the same details, whatever the order they are written in', () => {
    const { hold, time, keysSent } = setUp();
    hold.hold(NO_ANSWER);
    time.pass(4_000);
    hold.hold({ ...NO_ANSWER });
    hold.hold({ outcome: 'no_answer', leadId: 'lead-a' });
    expect(keysSent()).toEqual([]);
    expect(hold.view()).toMatchObject({ held: { key: 'key-1' }, endsAt: START + HOLD_MS });
    time.pass(HOLD_MS);
    expect(keysSent()).toEqual(['key-1']);
    // The press of before has gone: this is a new one.
    hold.hold(NO_ANSWER);
    hold.leave();
    expect(keysSent()).toEqual(['key-1', 'key-2']);
  });

  it('is one of its own after Undo', () => {
    const { hold } = setUp();
    hold.hold(NO_ANSWER);
    hold.undo();
    hold.hold(NO_ANSWER);
    expect(hold.view().held?.key).toBe('key-2');
  });

  it('keeps each answer with its own press, whichever comes first', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.hold.hold(BUSY);
    t.hold.leave();
    await t.answer(1, saved);
    expect(t.saved).toMatchObject([{ action: { input: BUSY } }]);
    expect(t.hold.view().sending).toMatchObject([{ input: NO_ANSWER }]);
    await t.answer(0, refusal);
    expect(t.refused).toMatchObject([{ action: { input: NO_ANSWER } }]);
    expect(t.hold.view().sending).toEqual([]);
  });
});

describe('a refusal', () => {
  it('gives the press back with its input, its key and the reason', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.time.pass(HOLD_MS);
    await t.answer(0, refusal);
    expect(t.refused).toEqual([
      {
        action: { input: NO_ANSWER, key: 'key-1', pressedAt: new Date(START) },
        error: 'forbidden',
        field: 'outcome',
        attempt: 1,
        gone: false,
      },
    ]);
    expect(t.saved).toEqual([]);
    expect(t.tab.visited).toEqual([]);
  });

  it('is told also when the page is gone before the answer', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.hold.leave();
    await t.answer(0, refusal);
    expect(t.refused).toMatchObject([{ action: { input: NO_ANSWER, key: 'key-1' }, gone: true }]);
    expect(t.tab.watched()).toBe(false);
  });

  it('counts the refusals, so the sentence is read out again', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.time.pass(HOLD_MS);
    await t.answer(0, refusal);
    t.hold.hold(NO_ANSWER, t.refused[0]?.action);
    t.time.pass(HOLD_MS);
    await t.answer(1, refusal);
    expect(t.refused.map((r) => r.attempt)).toEqual([1, 2]);
  });
});

describe('an answer that never came', () => {
  async function loseOne() {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.time.pass(HOLD_MS);
    await t.loseAnswer(0);
    const [lost] = t.refused;
    if (lost === undefined) throw new Error('nothing was given back');
    return { ...t, lost: lost.action };
  }

  it('is a refusal like any other, and the same input goes again with the same key', async () => {
    const t = await loseOne();
    expect(t.refused).toMatchObject([{ error: 'internal' }]);
    t.time.pass(5_000);
    t.hold.hold({ ...NO_ANSWER }, t.lost);
    // The press is the one of before: it happened when the person first pressed.
    expect(t.hold.view().held).toEqual(t.lost);
    t.time.pass(HOLD_MS);
    expect(t.keysSent()).toEqual(['key-1', 'key-1']);
    expect(t.sent.map((press) => press.pressedAt)).toEqual([new Date(START), new Date(START)]);
  });

  it('is the same input when its fields come in another order, at any depth', () => {
    const { hold } = setUp();
    const at = { place: { lat: 1, lng: 2 }, tags: ['a', 'b'] };
    const first = { ...NO_ANSWER, ...at };
    hold.hold(first);
    const undone = hold.undo();
    if (undone === null) throw new Error('nothing was held');
    const again = { tags: ['a', 'b'], place: { lng: 2, lat: 1 }, ...NO_ANSWER };
    hold.hold(again, undone);
    expect(hold.view().held?.key).toBe('key-1');
    hold.undo();
    const other = { ...again, tags: ['b', 'a'] };
    hold.hold(other, undone);
    expect(hold.view().held?.key).toBe('key-2');
  });

  it('gives a changed input a key and a time of its own', async () => {
    const t = await loseOne();
    t.hold.hold({ ...NO_ANSWER, outcome: 'busy' }, t.lost);
    expect(t.hold.view().held).toMatchObject({
      key: 'key-2',
      pressedAt: new Date(START + HOLD_MS),
    });
  });

  it('is sent again once for a double press on Send again', async () => {
    const t = await loseOne();
    t.hold.hold(NO_ANSWER, t.lost);
    t.time.pass(1_000);
    t.hold.hold(NO_ANSWER, t.lost);
    expect(t.keysSent()).toEqual(['key-1']);
    expect(t.hold.view().endsAt).toBe(START + HOLD_MS + HOLD_MS);
    t.time.pass(HOLD_MS);
    t.hold.hold(NO_ANSWER, t.lost);
    expect(t.keysSent()).toEqual(['key-1', 'key-1']);
    expect(t.hold.view().held).toBeNull();
  });

  it('sends details that cannot be compared as a press of their own', () => {
    const { page } = testPage();
    const keys = ['one', 'two'];
    const hold = createHold<{ count: bigint }, string>(
      {
        send: () => new Promise(() => undefined),
        onSent: () => undefined,
        onRefused: () => undefined,
        onLeaving: () => undefined,
      },
      testClock().clock,
      page,
      () => keys.shift() ?? 'none',
    );
    hold.hold({ count: 1n });
    const before = hold.undo();
    if (before === null) throw new Error('nothing was held');
    hold.hold({ count: 1n }, before);
    expect(hold.view().held?.key).toBe('two');
  });
});

describe('a sign-in that has ended', () => {
  const ended: ActionResult<string> = { ok: false, error: 'unauthorized' };

  it('goes to sign-in after the screen was told, and back to this screen', async () => {
    const t = setUp();
    let toldFirst = false;
    t.hold.follow({
      ...t.options,
      onRefused: () => {
        toldFirst = t.tab.visited.length === 0;
      },
    });
    t.hold.hold(NO_ANSWER);
    t.time.pass(HOLD_MS);
    await t.answer(0, ended);
    expect(toldFirst).toBe(true);
    expect(t.tab.visited).toEqual(['/sign-in?reason=session_ended&returnTo=%2Fcalling']);
  });

  it('waits until a press held meanwhile has been given back too', async () => {
    const t = setUp();
    t.hold.hold(NO_ANSWER);
    t.hold.hold(BUSY);
    await t.answer(0, ended);
    expect(t.keysSent()).toEqual(['key-1', 'key-2']);
    expect(t.tab.visited).toEqual([]);
    await t.answer(1, ended);
    expect(t.refused.map((r) => r.action.input)).toEqual([NO_ANSWER, BUSY]);
    expect(t.tab.visited).toHaveLength(1);
    // Nothing is held or on its way, so the browser asks nothing as the page goes.
    expect(t.tab.watched()).toBe(false);
  });
});

describe('React’s double mount in development', () => {
  it('sends nothing, and the page counts as there', async () => {
    const t = setUp();
    t.hold.leave();
    t.hold.enter();
    expect(t.sent).toEqual([]);
    t.hold.hold(NO_ANSWER);
    expect(t.hold.view().held).not.toBeNull();
    t.time.pass(HOLD_MS);
    await t.answer(0, refusal);
    expect(t.refused).toMatchObject([{ gone: false }]);
  });
});

describe('a sign-out or a change of company', () => {
  /** What happened, in its order. */
  function leaveWith(t: ReturnType<typeof setUp>) {
    const steps: string[] = [];
    t.hold.follow({
      ...t.options,
      onSent: (action) => {
        steps.push(`saved ${action.key}`);
      },
    });
    const go = (step: string) => {
      t.tab.signOut(() => {
        steps.push(step);
      });
    };
    return { steps, go };
  }

  it('sends what is held at once, and goes on only when its answer is here', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('out');
    expect(t.keysSent()).toEqual(['key-1']);
    expect(t.hold.view()).toMatchObject({ held: null, leaving: true });
    expect(steps).toEqual([]);
    await t.answer(0, saved);
    expect(steps).toEqual(['saved key-1', 'out']);
    expect(t.hold.view().leaving).toBe(false);
    expect(t.asked).toEqual([]);
    t.time.pass(LEAVE_WAIT_MS * 3);
    expect(t.sent).toHaveLength(1);
    expect(steps).toHaveLength(2);
  });

  it('waits for one that is on its way already, and sends it no second time', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    t.hold.hold(BUSY);
    go('out');
    expect(t.keysSent()).toEqual(['key-1', 'key-2']);
    await t.answer(1, saved);
    expect(steps).toEqual(['saved key-2']);
    await t.answer(0, saved);
    expect(steps).toEqual(['saved key-2', 'saved key-1', 'out']);
    expect(t.sent).toHaveLength(2);
  });

  it('leaves once, by the last way asked for, however often it is pressed', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('company');
    go('out');
    await t.answer(0, saved);
    expect(steps).toEqual(['saved key-1', 'out']);
  });

  it('sends an answer given meanwhile at once, and waits for it too', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('out');
    t.hold.hold(BUSY);
    expect(t.keysSent()).toEqual(['key-1', 'key-2']);
    await t.answer(0, saved);
    expect(steps).toEqual(['saved key-1']);
    await t.answer(1, saved);
    expect(steps).toEqual(['saved key-1', 'saved key-2', 'out']);
  });

  it('asks the person when it was refused or lost, and goes only on their word', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('out');
    await t.loseAnswer(0);
    expect(t.refused).toMatchObject([{ gone: false }]);
    expect(steps).toEqual([]);
    expect(t.asked.map((a) => a.keys)).toEqual([['key-1']]);
    t.asked[0]?.leave();
    expect(steps).toEqual(['out']);
    expect(t.sent).toHaveLength(1);
  });

  it('asks when no answer comes in time, so no way out is closed for good', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('out');
    t.time.pass(LEAVE_WAIT_MS - 1);
    expect(t.asked).toEqual([]);
    t.time.pass(1);
    expect(t.asked.map((a) => a.keys)).toEqual([['key-1']]);
    expect(t.hold.view().leaving).toBe(false);
    // The person stays, and the answer comes after all: it is said, and the page stays.
    await t.answer(0, saved);
    expect(steps).toEqual(['saved key-1']);
    expect(t.sent).toHaveLength(1);
  });

  it('goes to sign in alone when the sign-in had ended', async () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    go('company');
    await t.answer(0, { ok: false, error: 'unauthorized' });
    expect(t.tab.visited).toHaveLength(1);
    t.time.pass(LEAVE_WAIT_MS);
    expect(steps).toEqual([]);
    expect(t.asked).toEqual([]);
  });

  it('goes at once with nothing held, and after Undo', () => {
    const t = setUp();
    const { steps, go } = leaveWith(t);
    t.hold.hold(NO_ANSWER);
    t.hold.undo();
    go('out');
    expect(steps).toEqual(['out']);
    expect(t.sent).toEqual([]);
  });
});
