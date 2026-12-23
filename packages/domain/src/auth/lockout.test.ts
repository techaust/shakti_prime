import { describe, expect, it } from 'vitest';
import { memoryKeyValue, type KeyValue } from '../ports/key-value';
import {
  createLockout,
  createSignInGuard,
  lockoutDelaySeconds,
  PLACE_SECONDS,
  SIGN_IN_ACCOUNT_CAP,
  SIGN_IN_NOTICE_EVERY,
} from './lockout';

describe('lockoutDelaySeconds', () => {
  it('waits nothing for the first five failures, then doubles from a minute to an hour', () => {
    expect([0, 1, 2, 3, 4].map(lockoutDelaySeconds)).toEqual([0, 0, 0, 0, 0]);
    expect(lockoutDelaySeconds(5)).toBe(60);
    expect(lockoutDelaySeconds(6)).toBe(120);
    expect(lockoutDelaySeconds(8)).toBe(480);
    expect(lockoutDelaySeconds(10)).toBe(1920);
    expect(lockoutDelaySeconds(11)).toBe(3600);
    expect(lockoutDelaySeconds(40)).toBe(3600);
  });
});

/**
 * Every call yields before it reaches the store, so tries interleave as they would across
 * serverless instances: a read, change and write of a count would let too many through.
 */
function slowly(memory: KeyValue): KeyValue {
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return {
    get: (key) => tick().then(() => memory.get(key)),
    set: (key, value, ttl) => tick().then(() => memory.set(key, value, ttl)),
    del: (key) => tick().then(() => memory.del(key)),
    incr: (key, ttl) => tick().then(() => memory.incr(key, ttl)),
    incrBy: (key, amount, ttl) => tick().then(() => memory.incrBy(key, amount, ttl)),
    setIfAbsent: (key, value, ttl) => tick().then(() => memory.setIfAbsent(key, value, ttl)),
    raiseTo: (key, value, ttl) => tick().then(() => memory.raiseTo(key, value, ttl)),
    delIfValue: (key, value) => tick().then(() => memory.delIfValue(key, value)),
  };
}

/** What many tries made at the same moment came to: the places given, and the refusals. */
async function together<P>(count: number, take: (i: number) => Promise<P>) {
  const results = await Promise.allSettled(Array.from({ length: count }, (_, i) => take(i)));
  const places = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const refusals = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
  return { places, refusals };
}

describe('createLockout', () => {
  const asha = 'asha@shakti.test|10.0.0.1';
  function lockoutAt(start = 1_000_000, wrap: (kv: KeyValue) => KeyValue = (kv) => kv) {
    const clock = { now: start };
    const store = memoryKeyValue(() => clock.now);
    return { clock, store, lockout: createLockout(wrap(store), () => clock.now) };
  }
  const refusedFor = (seconds: number) => ({
    code: 'rate_limited',
    details: { reason: 'account_locked', retryAfterSeconds: seconds },
  });

  it('locks the key after five failures, doubles the wait, and clears on success', async () => {
    const { clock, lockout } = lockoutAt();
    for (let i = 0; i < 5; i += 1) await (await lockout.take(asha)).failed();
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(60));
    await expect(lockout.take('ravi@shakti.test|10.0.0.1')).resolves.toBeDefined();

    clock.now += 59_000;
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(1));
    clock.now += 1_000;
    await (await lockout.take(asha)).failed();
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(120));

    await lockout.reset(asha);
    const afresh = await together(6, () => lockout.take(asha));
    expect(afresh.places).toHaveLength(5);
  });

  it('ignores a corrupt stored value', async () => {
    const { store, lockout } = lockoutAt();
    await store.set(`lockout:${asha}`, 'not a window', 60);
    await store.set(`lockout:${asha}:not a window:count`, 'not a number', 60);
    await store.set(`lockout:${asha}:not a window:last`, 'not a time', 60);
    await expect(lockout.take(asha)).resolves.toBeDefined();
  });

  it('lets five of many tries that arrive together through, and one after each wait', async () => {
    const { clock, lockout } = lockoutAt(1_000_000, slowly);
    const burst = () => together(40, () => lockout.take(asha));

    const first = await burst();
    expect(first.places).toHaveLength(5);
    expect(first.refusals).toHaveLength(35);
    for (const refusal of first.refusals) expect(refusal).toMatchObject(refusedFor(60));
    // While those five are still being checked, nobody else gets in either.
    expect((await burst()).places).toHaveLength(0);
    await Promise.all(first.places.map((p) => p.failed()));
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(60));

    for (const wait of [60, 120, 240]) {
      clock.now += wait * 1000;
      const next = await burst();
      expect(next.places).toHaveLength(1);
      await next.places[0]?.failed();
      await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(wait * 2));
    }
  });

  it('gives a place back whole: the tries that follow are as free as before', async () => {
    const { clock, lockout } = lockoutAt();
    for (let i = 0; i < 4; i += 1) await (await lockout.take(asha)).failed();
    for (let i = 0; i < 3; i += 1) await (await lockout.take(asha)).giveBack();
    await (await lockout.take(asha)).failed();
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(60));
    // The one place after the wait, given back, is open again at once and still the only one.
    clock.now += 60_000;
    await (await lockout.take(asha)).giveBack();
    expect((await together(5, () => lockout.take(asha))).places).toHaveLength(1);
  });

  it('frees the places of tries that never ended, and a late give-back takes nobody else’s', async () => {
    const { clock, lockout } = lockoutAt();
    const lost = await together(5, () => lockout.take(asha));
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(60));
    clock.now += PLACE_SECONDS * 1000;
    expect((await together(5, () => lockout.take(asha))).places).toHaveLength(5);
    for (const place of lost.places) await place.giveBack();
    await expect(lockout.take(asha)).rejects.toMatchObject(refusedFor(60));
  });

  it('starts again a day after its first try', async () => {
    const { clock, lockout } = lockoutAt();
    for (let i = 0; i < 4; i += 1) {
      await (await lockout.take(asha)).failed();
      clock.now += 60 * 60_000;
    }
    clock.now += 20 * 60 * 60_000;
    expect((await together(6, () => lockout.take(asha))).places).toHaveLength(5);
  });
});

describe('createSignInGuard (AUDIT M6)', () => {
  const email = 'Asha@Shakti.test';
  const office = '10.0.0.1';

  it('locks one account from one address, not the account elsewhere or the address for others', async () => {
    const clock = { now: 1_000_000 };
    const guard = createSignInGuard(
      memoryKeyValue(() => clock.now),
      () => clock.now,
    );
    for (let i = 0; i < 5; i += 1) await (await guard.take(email, office)).failed();
    await expect(guard.take(email, office)).rejects.toMatchObject({
      details: { reason: 'account_locked', retryAfterSeconds: 60, scope: 'pair' },
    });
    await expect(guard.take('asha@shakti.test', office)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    await expect(guard.take(email, '10.0.0.2')).resolves.toBeDefined();
    await expect(guard.take('ravi@shakti.test', office)).resolves.toBeDefined();

    await guard.succeeded(email, '10.0.0.2');
    await expect(guard.take(email, office)).rejects.toMatchObject({ code: 'rate_limited' });
    clock.now += 60_000;
    await expect(guard.take(email, office)).resolves.toBeDefined();
  });

  it('tells the owner at every tenth failure from any address', async () => {
    const guard = createSignInGuard(memoryKeyValue());
    const notices: boolean[] = [];
    for (let i = 0; i < SIGN_IN_NOTICE_EVERY * 2; i += 1) {
      const place = await guard.take(email, `10.0.1.${String(i)}`);
      notices.push((await place.failed()).notify);
    }
    expect(notices.filter(Boolean)).toHaveLength(2);
    expect(notices[SIGN_IN_NOTICE_EVERY - 1]).toBe(true);
  });

  it('tells the owner once when ten failures arrive together', async () => {
    const guard = createSignInGuard(slowly(memoryKeyValue()));
    const { places } = await together(SIGN_IN_NOTICE_EVERY, (i) =>
      guard.take(email, `10.0.1.${String(i)}`),
    );
    const results = await Promise.all(places.map((p) => p.failed()));
    expect(results).toHaveLength(SIGN_IN_NOTICE_EVERY);
    expect(results.filter((r) => r.notify)).toHaveLength(1);
  });

  it('an administrator clears every lock on the account at once', async () => {
    const guard = createSignInGuard(memoryKeyValue());
    for (const address of ['10.0.2.1', '10.0.2.2']) {
      for (let i = 0; i < 5; i += 1) await (await guard.take(email, address)).failed();
      await expect(guard.take(email, address)).rejects.toMatchObject({ code: 'rate_limited' });
    }
    await guard.clear(email);
    await expect(guard.take(email, '10.0.2.1')).resolves.toBeDefined();
    await expect(guard.take(email, '10.0.2.2')).resolves.toBeDefined();
  });
});

describe('the account-wide cap of 50 failures an hour (SR1-M3)', () => {
  const email = 'Ravi@Shakti.test';
  const address = (i: number) => `10.1.${String(Math.floor(i / 250))}.${String((i % 250) + 1)}`;
  const HOUR = SIGN_IN_ACCOUNT_CAP.windowSeconds * 1000;

  function guarded(wrap: (kv: KeyValue) => KeyValue = (kv) => kv) {
    const clock = { now: 5_000_000 };
    const memory = memoryKeyValue(() => clock.now);
    const guard = createSignInGuard(wrap(memory), () => clock.now);
    const fail = async (from: string) => (await guard.take(email, from)).failed();
    /** Whether a sign-in from the address would be let through, leaving nothing behind. */
    const look = async (from: string) => {
      await (await guard.take(email, from)).giveBack();
    };
    return { clock, guard, fail, look };
  }

  it('is 50 an hour, the owner’s decision', () => {
    expect(SIGN_IN_ACCOUNT_CAP).toEqual({ max: 50, windowSeconds: 3600 });
  });

  it('after 50 failures from 50 addresses refuses every address until the hour from the first ends', async () => {
    const { clock, guard, fail, look } = guarded();
    for (let i = 0; i < 49; i += 1) {
      await fail(address(i));
      clock.now += 60_000;
    }
    // 49 failures over 49 minutes: a new address still gets in.
    await expect(look('10.9.9.9')).resolves.toBeUndefined();
    await fail(address(49));
    await expect(look('10.9.9.9')).rejects.toMatchObject({
      code: 'rate_limited',
      details: { reason: 'account_locked', scope: 'account', retryAfterSeconds: 11 * 60 },
    });
    await expect(guard.take(email.toLowerCase(), address(0))).rejects.toMatchObject({
      details: { scope: 'account' },
    });
    // Another account is not touched.
    await expect(guard.take('meena@shakti.test', '10.9.9.9')).resolves.toBeDefined();

    clock.now += 11 * 60_000 - 1_000;
    await expect(look('10.9.9.9')).rejects.toMatchObject({ details: { retryAfterSeconds: 1 } });
    clock.now += 1_000;
    await expect(look('10.9.9.9')).resolves.toBeUndefined();
  });

  it('is not reset by a sign-in that succeeds within the hour', async () => {
    const { guard, fail, look } = guarded();
    for (let i = 0; i < 49; i += 1) await fail(address(i));
    await look('10.9.9.8');
    await guard.succeeded(email, '10.9.9.8');
    await expect(look('10.9.9.8')).resolves.toBeUndefined();
    await fail(address(60));
    await expect(look('10.9.9.8')).rejects.toMatchObject({
      details: { scope: 'account', retryAfterSeconds: 3600 },
    });
  });

  it('is lifted at once by an administrator, with the pair locks', async () => {
    const { guard, fail, look } = guarded();
    for (let i = 0; i < 50; i += 1) await fail(i < 5 ? '10.2.0.1' : address(i));
    await expect(look('10.2.0.1')).rejects.toMatchObject({ code: 'rate_limited' });
    await guard.clear(email);
    await expect(look('10.2.0.1')).resolves.toBeUndefined();
    await expect(look('10.9.9.9')).resolves.toBeUndefined();
  });

  it('gives the longer wait, named as the pair lock’s while the cap is not reached', async () => {
    const { clock, fail, look } = guarded();
    // Ten failures from one address: five free, then after 1, 2, 4, 8 and 16 minutes.
    for (let i = 1; i <= 10; i += 1) {
      await fail('10.3.0.1');
      if (i < 10) clock.now += lockoutDelaySeconds(i) * 1000;
    }
    await expect(look('10.3.0.1')).rejects.toMatchObject({
      details: { scope: 'pair', retryAfterSeconds: 32 * 60 },
    });
    for (let i = 0; i < 40; i += 1) await fail(address(i));
    // The 50th: capped with 29 minutes left of its hour, while this address's own lock is longer.
    await expect(look('10.3.0.1')).rejects.toMatchObject({
      details: { scope: 'account', retryAfterSeconds: 32 * 60 },
    });
    await expect(look('10.9.9.9')).rejects.toMatchObject({
      details: { scope: 'account', retryAfterSeconds: 29 * 60 },
    });
  });

  it('still tells the owner at every tenth failure, the 50th among them', async () => {
    const { fail } = guarded();
    const notices: number[] = [];
    for (let i = 1; i <= 50; i += 1) if ((await fail(address(i))).notify) notices.push(i);
    expect(notices).toEqual([10, 20, 30, 40, 50]);
  });

  it('lets 50 of 150 tries that arrive together from 150 addresses through', async () => {
    const { guard, look } = guarded(slowly);
    const { places, refusals } = await together(150, (i) => guard.take(email, address(i)));
    expect(places).toHaveLength(SIGN_IN_ACCOUNT_CAP.max);
    for (const refusal of refusals) {
      expect(refusal).toMatchObject({ details: { scope: 'account', retryAfterSeconds: 3600 } });
    }
    await Promise.all(places.map((p) => p.failed()));
    await expect(look('10.9.9.9')).rejects.toMatchObject({ details: { scope: 'account' } });
  });

  it('a burst from one address takes five of the hour’s places, not the owner’s', async () => {
    const { guard, look } = guarded(slowly);
    const { places } = await together(80, () => guard.take(email, '10.3.0.2'));
    expect(places).toHaveLength(5);
    await Promise.all(places.map((p) => p.failed()));
    await expect(look('10.9.9.9')).resolves.toBeUndefined();
    const others = await together(80, (i) => guard.take(email, address(i)));
    expect(others.places).toHaveLength(45);
  });

  it('leaves nothing of a refused try on either count', async () => {
    const { guard } = guarded(slowly);
    const { places } = await together(50, (i) => guard.take(email, address(i)));
    for (let i = 0; i < 3; i += 1) {
      const refused = await together(20, () => guard.take(email, '10.3.0.3'));
      expect(refused.places).toHaveLength(0);
    }
    // Ten of the 50 end for another reason: ten more get in, five of them from the refused address.
    await Promise.all(places.slice(0, 10).map((p) => p.giveBack()));
    expect((await together(20, () => guard.take(email, '10.3.0.3'))).places).toHaveLength(5);
    expect(
      (await together(20, (i) => guard.take(email, `10.4.0.${String(i)}`))).places,
    ).toHaveLength(5);
  });

  it('a place given back after its hour has ended opens nothing in the next one', async () => {
    const { clock, guard } = guarded();
    const late = await together(50, (i) => guard.take(email, address(i)));
    clock.now += HOUR;
    await Promise.all(late.places.map((p) => p.giveBack()));
    const next = await together(80, (i) => guard.take(email, address(100 + i)));
    expect(next.places).toHaveLength(SIGN_IN_ACCOUNT_CAP.max);
    await Promise.all(late.places.map((p) => p.giveBack()));
    await expect(guard.take(email, '10.9.9.9')).rejects.toMatchObject({
      details: { scope: 'account' },
    });
    // Nothing it wrote is read in a later hour: the account is open again after this one.
    clock.now += HOUR;
    await expect(guard.take(email, '10.9.9.9')).resolves.toBeDefined();
  });

  it('lets no try through the old hour when it ends between the reading and the counting', async () => {
    let hold = false;
    let release: () => void = () => undefined;
    const ended = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    // Holds each try after it has read the hour, before it counts in it.
    const { clock, guard, fail } = guarded((memory) => ({
      ...memory,
      incr: async (key, ttl) => {
        if (hold && key.startsWith('signin-hour:')) {
          held += 1;
          await ended;
        }
        return memory.incr(key, ttl);
      },
    }));
    for (let i = 0; i < SIGN_IN_ACCOUNT_CAP.max; i += 1) await fail(address(i));
    clock.now += HOUR - 1;
    hold = true;
    const crossing = together(80, (i) => guard.take(email, address(100 + i)));
    while (held < 80) await new Promise((resolve) => setTimeout(resolve, 0));
    clock.now += 1;
    hold = false;
    release();
    expect((await crossing).places).toHaveLength(0);
    // The new hour has its own 50, and no more.
    const next = await together(80, (i) => guard.take(email, address(200 + i)));
    expect(next.places).toHaveLength(SIGN_IN_ACCOUNT_CAP.max);
  });
});
