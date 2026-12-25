import { EntityGstinSchema } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';
import { testPhone } from './phone';
import { testGstin, testPhoneEnding } from './unique-numbers';

const fresh = async () => {
  vi.resetModules();
  return import('./unique-numbers');
};

describe('testPhoneEnding', () => {
  it('gives a mobile number ending in the digits asked for', () => {
    for (const ending of ['0', '3210', '0061', '45678', '999999']) {
      expect(testPhoneEnding(ending)).toMatch(
        new RegExp(`^[6-9]\\d{${String(9 - ending.length)}}${ending}$`),
      );
    }
    for (const wrong of ['', '1234567', '32a0'])
      expect(() => testPhoneEnding(wrong)).toThrow(RangeError);
  });

  it('never gives one number twice in a file, over many draws', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50_000; i += 1) seen.add(testPhoneEnding('3210'));
    expect(seen.size).toBe(50_000);
  });

  it('gives every number of a short space once, then says it has none left', async () => {
    const { testPhoneEnding: drawn } = await fresh();
    const now = Date.now();
    const seen = new Set<string>();
    // 4,000 numbers end in six given digits; those near testPhone()'s present ones are passed over.
    expect(() => {
      for (;;) seen.add(drawn('123456', now));
    }).toThrow(RangeError);
    expect(seen.size).toBeGreaterThan(3_900);
    expect(seen.size).toBeLessThan(4_000);
  });

  it('keeps clear of the numbers testPhone() gives around the present', () => {
    const now = Date.now();
    const phones = new Set<string>();
    // Every number ending 3210 that testPhone() gives within two hours either way of the present.
    const from = 6_000_000_000 + ((now - 7_200_000) % 4_000_000_000);
    for (let n = from - (from % 10_000) + 3_210; n <= from + 14_400_000; n += 10_000)
      phones.add(String(n));
    expect(phones.size).toBeGreaterThan(1_000);
    for (let i = 0; i < 50_000; i += 1)
      expect(phones.has(testPhoneEnding('3210', now))).toBe(false);
    expect(phones.has(testPhone(now - 1_000).replace(/\d{4}$/, '3210'))).toBe(true);
  });

  it('starts each file at its own place', async () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 20; i += 1) firsts.add((await fresh()).testPhoneEnding('3'));
    expect(firsts.size).toBe(20);
    // Twenty times the module itself is loaded anew.
  }, 30_000);
});

describe('testGstin', () => {
  it('gives a GSTIN of the state asked for that holds its PAN, in the shape a vendor takes', () => {
    for (const state of ['08', '27', '24']) {
      const { gstin, pan } = testGstin(state);
      expect(EntityGstinSchema.safeParse(gstin).success, gstin).toBe(true);
      expect(gstin.slice(0, 2)).toBe(state);
      expect(gstin.slice(2, 12)).toBe(pan);
    }
    expect(() => testGstin('8')).toThrow(RangeError);
  });

  it('never gives one GSTIN twice in a file, over many draws, and another file has its own', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50_000; i += 1) seen.add(testGstin().gstin);
    expect(seen.size).toBe(50_000);
    const other = (await fresh()).testGstin().pan;
    expect(other.slice(0, 5)).not.toBe(testGstin().pan.slice(0, 5));
  });
});
