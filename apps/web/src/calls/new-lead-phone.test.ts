import { afterEach, describe, expect, it, vi } from 'vitest';
import { dialledPhone, handOverPhone, takeHandedPhone, typedPhone } from './new-lead-phone';

/** The tab's session storage, as the browser keeps it. */
function fakeWindow() {
  const kept = new Map<string, string>();
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    },
  });
  return { kept };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the number from the screen-pop to the New lead form', () => {
  it('is taken once, within two minutes', () => {
    fakeWindow();
    handOverPhone('+919812345678', 1_000);
    expect(takeHandedPhone(2_000)).toBe('+919812345678');
    expect(takeHandedPhone(2_000)).toBeUndefined();
    handOverPhone('+919812345678', 1_000);
    expect(takeHandedPhone(1_000 + 120_001)).toBeUndefined();
  });

  it('takes nothing that is not a number', () => {
    const w = fakeWindow();
    w.kept.set('bos.screen-pop.new-lead-phone', JSON.stringify({ phone: '98123', at: 1 }));
    expect(takeHandedPhone(2)).toBeUndefined();
    w.kept.set('bos.screen-pop.new-lead-phone', 'not kept as JSON');
    expect(takeHandedPhone(2)).toBeUndefined();
  });

  it('reads a whole number typed in the search box however it is written, and no piece of one (P1)', () => {
    for (const typed of [
      '9876540099',
      '98765 40099',
      '98765-40099',
      '98765.40099',
      '098765 40099',
      '+91 98765 40099',
      '91 98765 40099',
      '0091 98765 40099',
      '091-98765-40099',
    ]) {
      expect(dialledPhone(typed), typed).toBe('+919876540099');
    }
    expect(dialledPhone('9198765432')).toBe('+919198765432');
    for (const typed of ['98765', '987654009', '98765400991', '+1 415 555 0123', 'hemraj']) {
      expect(dialledPhone(typed), typed).toBeUndefined();
    }
  });

  it('writes an Indian mobile as a caller types it', () => {
    expect(typedPhone('+919812345678')).toBe('98123 45678');
    expect(typedPhone('+14155550123')).toBe('+14155550123');
  });
});
